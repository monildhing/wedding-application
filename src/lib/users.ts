import "server-only";
import { AppError, isDuplicateKey } from "@/lib/actions";
import { db, newId, nowIso } from "@/lib/db";
import { hashPassword } from "@/lib/passwords";

/**
 * Login accounts. Organisers sign in with email + password or a phone code;
 * guests sign in with their listed phone number (no code) or a personal invitation link. A guest
 * row points to its account through `guests.auth_user_id`, an organiser is
 * an `admins` document whose `_id` is the account id. One person can be both.
 */

interface GuestIdentity {
  id: string;
  auth_user_id: string | null;
  phone: string | null;
}

/** Creates an account. Throws AppError when the email or phone already belongs to another account. */
export async function createUser(input: { email?: string | null; phone?: string | null; password?: string | null }) {
  const d = await db();
  const now = nowIso();
  const id = newId();
  try {
    await d.users.insertOne({
      _id: id,
      email: input.email?.toLowerCase() ?? null,
      phone: input.phone ?? null,
      password_hash: input.password ? await hashPassword(input.password) : null,
      created_at: now,
      updated_at: now,
    });
  } catch (e) {
    if (isDuplicateKey(e)) throw new AppError("That email or mobile number is already used by another account.");
    throw e;
  }
  return id;
}

/** Updates an account's email, phone or password. Throws AppError on a duplicate email/phone. */
export async function updateUser(userId: string, changes: { email?: string; phone?: string; password?: string }) {
  const set: Record<string, unknown> = { updated_at: nowIso() };
  if (changes.email) set.email = changes.email.toLowerCase();
  if (changes.phone) set.phone = changes.phone;
  if (changes.password) set.password_hash = await hashPassword(changes.password);
  try {
    await (await db()).users.updateOne({ _id: userId }, { $set: set });
  } catch (e) {
    if (isDuplicateKey(e)) throw new AppError("That email or mobile number is already used by another account.");
    throw e;
  }
}

/**
 * Returns the account of a guest, creating it on first sign-in. An existing
 * account that owns the guest's phone (for example an organiser who is also
 * a guest) is reused when it isn't linked to another guest yet.
 */
export async function ensureGuestUser(guest: GuestIdentity): Promise<string> {
  const d = await db();

  if (guest.auth_user_id && (await d.users.countDocuments({ _id: guest.auth_user_id }, { limit: 1 }))) {
    return guest.auth_user_id;
  }

  let userId: string | null = null;
  let created = false;
  if (guest.phone) {
    const owner = await d.users.findOne({ phone: guest.phone }, { projection: { _id: 1 } });
    if (owner && !(await d.guests.countDocuments({ auth_user_id: owner._id }, { limit: 1 }))) userId = owner._id;
  }
  if (!userId) {
    // A shared family phone can only belong to one account; later members get an account without it.
    const phoneTaken = guest.phone ? await d.users.countDocuments({ phone: guest.phone }, { limit: 1 }) : 1;
    userId = await createUser({ phone: phoneTaken ? null : guest.phone }).catch(() => createUser({}));
    created = true;
  }

  const linked = await d.guests.updateOne(
    { _id: guest.id, auth_user_id: guest.auth_user_id ?? null },
    { $set: { auth_user_id: userId, updated_at: nowIso() } },
  );
  if (linked.matchedCount === 0) {
    // Linked by a parallel sign-in in the meantime: use that account instead.
    if (created) await d.users.deleteOne({ _id: userId });
    const current = await d.guests.findOne({ _id: guest.id }, { projection: { auth_user_id: 1 } });
    if (!current?.auth_user_id) throw new Error("Could not link the guest account");
    return current.auth_user_id;
  }
  return userId;
}

/** Deletes accounts (and their sessions) that no longer belong to an organiser or a guest. */
export async function deleteUnusedUsers(userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter(Boolean) as string[])];
  if (!ids.length) return;
  const d = await db();
  const [admins, guests] = await Promise.all([
    d.admins.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray(),
    d.guests.find({ auth_user_id: { $in: ids } }, { projection: { auth_user_id: 1 } }).toArray(),
  ]);
  const keep = new Set([...admins.map((a) => a._id), ...guests.map((g) => g.auth_user_id)]);
  const unused = ids.filter((id) => !keep.has(id));
  if (!unused.length) return;
  await Promise.all([d.users.deleteMany({ _id: { $in: unused } }), d.sessions.deleteMany({ user_id: { $in: unused } })]);
}
