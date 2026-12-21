// Shared by the proxy and server code, so it must not import database or server-only modules.

export const SESSION_COOKIE = "wedding_session";

/** Sessions slide: each visit keeps them alive for another 30 days. */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
