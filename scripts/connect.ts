// Shared MongoDB connection for the CLI scripts (reads .env.local, then .env).
import { config } from "dotenv";
import { MongoClient } from "mongodb";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

export async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI in .env.local first (see .env.example).");
  if (uri.includes("YOUR-CLUSTER") || uri.includes("USER:PASSWORD")) {
    throw new Error("MONGODB_URI in .env.local is still the placeholder from .env.example. Paste your real connection string.");
  }
  const name = process.env.MONGODB_DB || "wedding";
  try {
    const client = await new MongoClient(uri, { appName: "wedding-application-cli", ignoreUndefined: true, serverSelectionTimeoutMS: 15_000 }).connect();
    return { client, database: client.db(name), name };
  } catch (error) {
    throw new Error(explainConnectionError(error));
  }
}

function explainConnectionError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/alert number 80|tlsv1 alert internal error/i.test(message)) {
    return `MongoDB Atlas refused the connection from this machine (${describeUri()}). In Atlas, open Security → Network Access and add your current IP address, then try again.`;
  }
  if (/bad auth|authentication failed/i.test(message)) return "MongoDB rejected the username or password in MONGODB_URI.";
  if (/ENOTFOUND|querySrv/i.test(message)) return `Can't find the MongoDB host ${describeUri()}. Check MONGODB_URI in .env.local.`;
  if (/ECONNREFUSED/i.test(message)) return `Nothing is listening at ${describeUri()}. Is your MongoDB running?`;
  return `Could not connect to MongoDB at ${describeUri()}: ${message}`;
}

/** Runs node:util parseArgs, turning its errors into one readable line. */
export function parseCli<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    const message = error instanceof Error ? error.message.split(". ")[0] : String(error);
    console.error(`\n✗ ${message}`);
    process.exit(1);
  }
}

/** Host part of the connection string without credentials, for log lines. */
export function describeUri() {
  try {
    const url = new URL(process.env.MONGODB_URI ?? "");
    return url.host;
  } catch {
    return "(invalid MONGODB_URI)";
  }
}
