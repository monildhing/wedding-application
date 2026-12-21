import "server-only";
import { db } from "@/lib/db";
import { isDuplicateKey } from "@/lib/actions";

/**
 * Fixed-window counter shared by every server instance. Returns true when the
 * request is allowed. Fails open if the database is unreachable.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = new Date();
  const windowMs = windowSeconds * 1000;
  const expired = { $lt: [{ $ifNull: ["$window_start", new Date(0)] }, new Date(now.getTime() - windowMs)] };
  const hit = async () =>
    (await db()).rateLimits.findOneAndUpdate(
      { _id: key },
      [
        {
          $set: {
            hits: { $cond: [expired, 1, { $add: [{ $ifNull: ["$hits", 0] }, 1] }] },
            window_start: { $cond: [expired, now, "$window_start"] },
          },
        },
        { $set: { expires_at: { $add: ["$window_start", windowMs] } } },
      ],
      { upsert: true, returnDocument: "after" },
    );
  try {
    // Two first hits at the same moment can race on the upsert; the retry then updates.
    const doc = await hit().catch((e) => (isDuplicateKey(e) ? hit() : Promise.reject(e)));
    return (doc?.hits ?? 0) <= limit;
  } catch (e) {
    console.warn("[rate-limit]", e instanceof Error ? e.message : e);
    return true;
  }
}
