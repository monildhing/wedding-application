import "server-only";
import { randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, sessionCookieOptions } from "@/lib/session-cookie";
import { hashToken, isWellFormedToken } from "@/lib/tokens";

export interface SessionUser {
  id: string;
  email: string | null;
  phone: string | null;
}

const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Signs the browser in as `userId`. Only a SHA-256 hash of the random cookie
 * value is stored. Call from a Server Action or Route Handler.
 */
export async function startSession(userId: string) {
  const [store, d] = await Promise.all([cookies(), db()]);
  const previous = store.get(SESSION_COOKIE)?.value;
  if (previous) await d.sessions.deleteOne({ _id: hashToken(previous) });

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await d.sessions.insertOne({
    _id: hashToken(token),
    user_id: userId,
    created_at: now,
    refreshed_at: now,
    expires_at: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000),
  });
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

/** Signs the browser out. Call from a Server Action or Route Handler. */
export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await (await db()).sessions.deleteOne({ _id: hashToken(token) });
  store.delete(SESSION_COOKIE);
}

/** Signs a user out everywhere, optionally keeping the current browser signed in. */
export async function endUserSessions(userId: string, options: { keepCurrent?: boolean } = {}) {
  const token = options.keepCurrent ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  await (await db()).sessions.deleteMany({ user_id: userId, ...(token ? { _id: { $ne: hashToken(token) } } : {}) });
}

/** The signed-in user for this request, verified against the sessions collection. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !isWellFormedToken(token)) return null;

  const d = await db();
  const now = new Date();
  const session = await d.sessions.findOne({ _id: hashToken(token), expires_at: { $gt: now } });
  if (!session) return null;
  const user = await d.users.findOne({ _id: session.user_id }, { projection: { password_hash: 0 } });
  if (!user) return null;

  if (now.getTime() - session.refreshed_at.getTime() > REFRESH_AFTER_MS) {
    // The proxy renews the cookie on each visit; keep the stored session alive to match.
    await d.sessions.updateOne(
      { _id: session._id },
      { $set: { refreshed_at: now, expires_at: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000) } },
    );
  }
  return { id: user._id, email: user.email, phone: user.phone };
});
