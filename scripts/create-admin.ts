/**
 * Creates (or promotes) an organiser account.
 *
 *   npm run admin:create -- --email you@example.com --name "Your Name" [--password "…"] [--phone +919876543210] [--role owner|admin]
 *
 * Without --password, the password is read from ADMIN_PASSWORD or asked for
 * interactively (prefer that outside local development: --password ends up
 * in your shell history).
 * Connects with MONGODB_URI from .env.local, so run it only on a trusted machine.
 */
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { collections, ensureIndexes } from "@/lib/db/schema";
import { hashPassword } from "@/lib/passwords";
import { connect, parseCli } from "./connect";

const { values } = parseCli(() =>
  parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      phone: { type: "string" },
      password: { type: "string" },
      role: { type: "string", default: "owner" },
    },
  }),
);

async function ask(question: string, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Mask typed characters.
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    out._writeToOutput = (s: string) => out.output.write(s.includes(question) ? s : "*");
  }
  const answer = await rl.question(question);
  rl.close();
  if (hidden) process.stdout.write("\n");
  return answer.trim();
}

async function main() {
  const email = (values.email ?? (await ask("Email: "))).toLowerCase();
  const name = values.name ?? (await ask("Full name: "));
  const role = values.role === "admin" ? "admin" : "owner";
  const phone = values.phone ? parsePhoneNumberFromString(values.phone, "IN") : undefined;
  if (values.phone && !phone?.isValid()) throw new Error(`Invalid phone number: ${values.phone}`);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid email address.");
  if (!name) throw new Error("Enter a name.");

  const password = values.password ?? process.env.ADMIN_PASSWORD ?? (await ask("Password (min 10 characters): ", true));
  if (password.length < 10) throw new Error(`The password must be at least 10 characters (yours has ${password.length}).`);

  const { client, database } = await connect();
  try {
    await ensureIndexes(database);
    const d = collections(database);
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    const phoneNumber = phone?.number ?? null;

    const byEmail = await d.users.findOne({ email });
    const byPhone = phoneNumber ? await d.users.findOne({ phone: phoneNumber }) : null;
    if (byEmail && byPhone && byEmail._id !== byPhone._id) {
      throw new Error("That email and mobile number belong to two different accounts.");
    }
    const existing = byEmail ?? byPhone;

    let userId: string;
    if (existing) {
      userId = existing._id;
      await d.users.updateOne(
        { _id: userId },
        { $set: { email, password_hash: passwordHash, updated_at: now, ...(phoneNumber ? { phone: phoneNumber } : {}) } },
      );
      // A new password signs the account out everywhere.
      await d.sessions.deleteMany({ user_id: userId });
      console.log("An account with this email or mobile already existed — its password was updated.");
    } else {
      userId = randomUUID();
      await d.users.insertOne({ _id: userId, email, phone: phoneNumber, password_hash: passwordHash, created_at: now, updated_at: now });
    }

    await d.admins.updateOne(
      { _id: userId },
      {
        $set: { full_name: name, email, phone: phoneNumber, role },
        $setOnInsert: { user_id: userId, created_by: null, created_at: now },
      },
      { upsert: true },
    );

    console.log(`\n✓ ${name} <${email}> is now an ${role}. Sign in at ${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/admin/login`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
