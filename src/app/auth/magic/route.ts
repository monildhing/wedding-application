import { NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity";
import { db, nowIso } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { startSession } from "@/lib/session";
import { hashToken, isWellFormedToken } from "@/lib/tokens";
import { ensureGuestUser } from "@/lib/users";

/**
 * Exchanges a personal invitation token for a session.
 * POST-only so link previews and crawlers (which only GET /i/[token])
 * never sign anyone in.
 */
export async function POST(request: NextRequest) {
  const fail = (reason: "link_expired" | "link_invalid") =>
    NextResponse.redirect(new URL(`/login?error=${reason}`, request.url), { status: 303 });

  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  if (!isWellFormedToken(token)) return fail("link_invalid");

  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim();
  if (!(await rateLimit(`magic:${ip}`, 30, 15 * 60))) return fail("link_invalid");

  const d = await db();
  const row = await d.accessTokens.findOne({ token_hash: hashToken(token) });
  const guest = row
    ? await d.guests.findOne(
        { _id: row.guest_id },
        { projection: { _id: 0, id: 1, auth_user_id: 1, phone: 1, first_name: 1, family_id: 1 } },
      )
    : null;
  if (!row || !guest) return fail("link_invalid");
  if (row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) return fail("link_expired");

  try {
    const userId = await ensureGuestUser(guest);
    await startSession(userId);
    await d.accessTokens.updateOne({ _id: row._id }, { $set: { last_used_at: nowIso() }, $inc: { use_count: 1 } });
    if (row.use_count === 0) {
      await logActivity({
        actorUserId: userId,
        actorType: "guest",
        familyId: guest.family_id,
        guestId: guest.id,
        action: "invitation.opened",
        summary: `${guest.first_name} opened their invitation`,
      });
    }
  } catch (e) {
    console.error("[magic-link]", e);
    return fail("link_invalid");
  }

  return NextResponse.redirect(new URL("/invite", request.url), { status: 303 });
}
