import "server-only";
import { randomUUID } from "node:crypto";
import { MongoClient, type ClientSession } from "mongodb";
import { env } from "@/lib/env";
import { collections } from "./schema";

export { SETTINGS_ID, eventGuestId, type Collections } from "./schema";

const globalForMongo = globalThis as typeof globalThis & { __weddingMongo?: Promise<MongoClient> };

/** One pooled client per server process (also survives dev hot reloads). */
function client() {
  globalForMongo.__weddingMongo ??= new MongoClient(env.mongoUri, {
    appName: "wedding-application",
    // Optional fields left `undefined` in a patch are skipped instead of being written as null.
    ignoreUndefined: true,
    maxPoolSize: 10,
    // Fail a request after 10 s instead of 30 s when the database is unreachable.
    serverSelectionTimeoutMS: 10_000,
  })
    .connect()
    .catch((error) => {
      globalForMongo.__weddingMongo = undefined;
      if (/alert number 80|tlsv1 alert internal error/i.test(String(error?.message))) {
        console.error(
          "[db] MongoDB Atlas refused the connection: this server's IP address is not on the cluster's Network Access list. " +
            "Add it (or 0.0.0.0/0) under Security → Network Access in Atlas.",
        );
      }
      throw error;
    });
  return globalForMongo.__weddingMongo;
}

/** Typed collections of the app database. */
export async function db() {
  return collections((await client()).db(env.mongoDb));
}

/**
 * Runs `fn` in a multi-document transaction (requires a replica set, which
 * every MongoDB Atlas cluster is). `fn` may be retried on transient errors,
 * so it must only touch the database.
 */
export async function transaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const c = await client();
  return c.withSession((session) => session.withTransaction(fn));
}

/** Projection that returns documents as plain rows (without `_id`). */
export const noId = { projection: { _id: 0 } } as const;

export const newId = () => randomUUID();

export const nowIso = () => new Date().toISOString();
