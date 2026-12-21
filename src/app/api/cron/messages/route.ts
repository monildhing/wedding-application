import { NextResponse, type NextRequest } from "next/server";
import { SETTINGS_ID, db, noId, nowIso } from "@/lib/db";
import { env } from "@/lib/env";
import { closeStaleCalls, dispatchDueCalls } from "@/lib/calls/service";
import { dispatchDueMessages, queueMessages, refreshCampaignCounts } from "@/lib/messaging";
import { safeEqual } from "@/lib/tokens";
import type { WeddingSettings } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled job (e.g. every 5–10 minutes): starts due campaigns — choosing
 * recipients at send time — sends queued WhatsApp messages, and dials queued
 * AI RSVP calls (during calling hours). Protected by `Authorization: Bearer $CRON_SECRET`.
 */
async function handle(request: NextRequest) {
  const secret = env.cronSecret;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const d = await db();
  const now = nowIso();
  const started: string[] = [];

  const due = await d.campaigns.find({ status: "scheduled", scheduled_at: { $lte: now } }, noId).limit(10).toArray();
  for (const c of due) {
    // Claim atomically so overlapping runs never start a campaign twice.
    const claimed = await d.campaigns.updateOne(
      { _id: c.id, status: "scheduled" },
      { $set: { status: "processing", started_at: now, updated_at: now } },
    );
    if (!claimed.modifiedCount) continue;
    try {
      const [template, settings] = await Promise.all([
        d.templates.findOne({ _id: c.template_id }, noId),
        d.settings.findOne<WeddingSettings>({ _id: SETTINGS_ID }, noId),
      ]);
      if (!template || !settings) throw new Error(template ? "Wedding settings are missing" : "Template not found");
      await queueMessages(settings, {
        template,
        audience: c.audience,
        recipients: c.recipients,
        delivery: c.delivery,
        campaignId: c.id,
        createdBy: c.created_by,
      });
      await refreshCampaignCounts(c.id);
      started.push(c.id);
    } catch (e) {
      await d.campaigns.updateOne(
        { _id: c.id },
        { $set: { status: "failed", last_error: e instanceof Error ? e.message : "Unknown error", updated_at: nowIso() } },
      );
    }
  }

  // Messages stuck in "sending" for 15+ minutes (crashed run) go back to the queue.
  await d.messages.updateMany(
    { status: "sending", updated_at: { $lt: new Date(Date.now() - 15 * 60 * 1000).toISOString() } },
    { $set: { status: "queued", updated_at: nowIso() } },
  );

  const result = env.whatsapp.configured ? await dispatchDueMessages({ limit: 200 }) : { sent: 0, failed: 0 };

  let calls: { dialled: number; paused?: string; stale?: number } = { dialled: 0, paused: "Calling is not configured" };
  if (env.calls.configured) {
    try {
      const stale = await closeStaleCalls();
      calls = { ...(await dispatchDueCalls()), stale };
    } catch (e) {
      console.error("[cron] calls failed", e);
      calls = { dialled: 0, paused: e instanceof Error ? e.message : "Unknown error" };
    }
  }
  return NextResponse.json({ ok: true, campaignsStarted: started.length, ...result, calls });
}

export const GET = handle;
export const POST = handle;
