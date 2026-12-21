"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { readAudience } from "@/lib/audience";
import { getSettings, requireAdmin } from "@/lib/auth";
import { fromDateTimeLocal } from "@/lib/dates";
import { db, newId, nowIso, transaction } from "@/lib/db";
import { templateDoc } from "@/lib/db/defaults";
import { env } from "@/lib/env";
import {
  buildVariables,
  dispatchDueMessages,
  displayBody,
  filterAudience,
  hotelNameMap,
  loadFamiliesForMessaging,
  pickRecipients,
  prepareManualSend,
  queueMessages,
  refreshCampaignCounts,
  renderTemplate,
} from "@/lib/messaging";
import { nullIfEmpty } from "@/lib/utils";

const PURPOSES = ["invitation", "rsvp_reminder", "travel_request", "room_details", "event_reminder", "thank_you", "custom"] as const;

const templateSchema = z.object({
  name: z.string().trim().min(1, "Template name is required").max(80),
  purpose: z.enum(PURPOSES),
  body: z.string().trim().min(1, "Message text is required").max(4000),
  wa_template_name: z
    .string()
    .regex(/^[a-z0-9_]+$/, "Meta template names use lowercase letters, numbers and underscores")
    .nullable(),
  wa_language: z.string().min(2).max(10),
  wa_param_order: z.array(z.string().regex(/^[a-z_]+$/)).max(10),
  is_active: z.boolean(),
});

export async function saveTemplate(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = nullIfEmpty(formData.get("id"));
  const parsed = templateSchema.safeParse({
    name: formData.get("name"),
    purpose: formData.get("purpose"),
    body: formData.get("body"),
    wa_template_name: nullIfEmpty(formData.get("wa_template_name")),
    wa_language: formData.get("wa_language") || "en",
    wa_param_order: String(formData.get("wa_param_order") ?? "")
      .split(/[,\s]+/)
      .map((s) => s.replace(/[{}]/g, "").trim())
      .filter(Boolean),
    is_active: formData.get("is_active") === "on",
  });
  if (!parsed.success) return fromZod(parsed.error);
  const d = await db();
  try {
    if (id) {
      const updated = await d.templates.updateOne({ _id: id }, { $set: { ...parsed.data, updated_at: nowIso() } });
      if (!updated.matchedCount) return fail("Template not found");
    } else {
      await d.templates.insertOne(templateDoc(parsed.data));
    }
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin/messages", "layout");
  return ok(id ? "Template saved" : "Template created");
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  try {
    if (await d.campaigns.countDocuments({ template_id: id }, { limit: 1 })) {
      await d.templates.updateOne({ _id: id }, { $set: { is_active: false, updated_at: nowIso() } });
      revalidatePath("/admin/messages", "layout");
      return ok("Template is used by past campaigns, so it was archived instead");
    }
    await transaction(async (session) => {
      await d.messages.updateMany({ template_id: id }, { $set: { template_id: null } }, { session });
      await d.templates.deleteOne({ _id: id }, { session });
    });
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin/messages", "layout");
  return ok("Template deleted");
}

export interface AudiencePreview {
  families: number;
  recipients: number;
  withoutPhone: string[];
  sample: string | null;
  sampleTo: string | null;
}

/** Live preview for the compose screen: who will receive it and how it reads. */
export async function previewAudience(formData: FormData): Promise<ActionResult<AudiencePreview>> {
  await requireAdmin();
  const audience = readAudience(formData);
  if (!audience) return fail("Choose who should receive this message.");
  const recipients = formData.get("recipients") === "all_with_phone" ? "all_with_phone" : "primary";
  const templateId = String(formData.get("template_id") ?? "");

  const [families, hotelNames, settings, template] = await Promise.all([
    loadFamiliesForMessaging(),
    hotelNameMap(),
    getSettings(),
    templateId ? (await db()).templates.findOne({ _id: templateId }, { projection: { _id: 0 } }) : null,
  ]);
  const targets = filterAudience(families, audience, hotelNames);
  const people = targets.flatMap((f) => pickRecipients(f, recipients).map((g) => ({ f, g })));
  const first = people[0];
  return ok(undefined, {
    families: targets.length,
    recipients: people.length,
    withoutPhone: targets.filter((f) => pickRecipients(f, recipients).length === 0).map((f) => f.name),
    sample: template && first ? displayBody(renderTemplate(template.body, buildVariables(settings, first.f, first.g))) : null,
    sampleTo: first ? `${first.g.first_name} (${first.f.name})` : null,
  });
}

export async function createCampaign(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const audience = readAudience(formData);
  if (!audience) return fail("Choose who should receive this message.");
  if (audience.type === "families" && !audience.family_ids?.length) return fail("Select at least one family.");
  if (audience.type === "hotel" && !audience.hotel_id) return fail("Choose a hotel.");
  if (audience.type === "event" && !audience.event_id) return fail("Choose an event.");

  const templateId = String(formData.get("template_id") ?? "");
  const d = await db();
  const [template, settings] = await Promise.all([
    templateId ? d.templates.findOne({ _id: templateId }, { projection: { _id: 0 } }) : null,
    getSettings(),
  ]);
  if (!template) return fail("Choose a message template.", { template_id: "Choose a template" });

  const delivery = formData.get("delivery") === "api" ? "api" : "manual";
  if (delivery === "api" && !env.whatsapp.configured) return fail("WhatsApp Cloud API is not configured. Use “Send from my phone” instead.");
  const recipients = formData.get("recipients") === "all_with_phone" ? "all_with_phone" : "primary";
  const when = formData.get("when") === "later" ? "later" : "now";
  const scheduledAt = when === "later" ? fromDateTimeLocal(nullIfEmpty(formData.get("scheduled_at")), settings.timezone) : null;
  if (when === "later" && (!scheduledAt || new Date(scheduledAt).getTime() < Date.now() + 60_000)) {
    return fail("Choose a time in the future.", { scheduled_at: "Choose a future time" });
  }
  const name = nullIfEmpty(formData.get("name")) ?? `${template.name} · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;

  const campaign = { id: newId() };
  const now = nowIso();
  try {
    await d.campaigns.insertOne({
      _id: campaign.id,
      id: campaign.id,
      name: name.slice(0, 120),
      template_id: template.id,
      audience,
      recipients,
      delivery,
      status: when === "later" ? "scheduled" : "processing",
      scheduled_at: scheduledAt,
      started_at: when === "now" ? now : null,
      completed_at: null,
      total_count: 0,
      sent_count: 0,
      failed_count: 0,
      last_error: null,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    });
  } catch (e) {
    return dbError(e);
  }

  if (when === "now") {
    try {
      const { queued } = await queueMessages(settings, {
        template,
        audience,
        recipients,
        delivery,
        campaignId: campaign.id,
        createdBy: user.id,
      });
      if (queued === 0) {
        await d.campaigns.updateOne({ _id: campaign.id }, { $set: { status: "completed", completed_at: nowIso(), updated_at: nowIso() } });
      } else if (delivery === "api") {
        await dispatchDueMessages({ campaignId: campaign.id, limit: 120 });
      } else {
        await refreshCampaignCounts(campaign.id);
      }
    } catch (e) {
      await d.campaigns.updateOne(
        { _id: campaign.id },
        { $set: { status: "failed", last_error: e instanceof Error ? e.message : "Unknown error", updated_at: nowIso() } },
      );
      return fail("Could not prepare the messages. Please try again.");
    }
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: when === "later" ? "campaign.scheduled" : "campaign.started",
    summary: `${when === "later" ? "Scheduled" : "Started"} “${name}”`,
  });
  revalidatePath("/admin", "layout");
  redirect(`/admin/messages/campaigns/${campaign.id}`);
}

/** Manual delivery: returns a wa.me link (with a fresh personal invitation link) and marks the message as sent. */
export async function openManualMessage(messageId: string): Promise<ActionResult<{ url: string }>> {
  const { user } = await requireAdmin();
  const d = await db();
  const message = await d.messages.findOne(
    { _id: messageId },
    { projection: { _id: 0, id: 1, guest_id: 1, family_id: 1, to_phone: 1, body: 1, campaign_id: 1, template_id: 1 } },
  );
  if (!message) return fail("Message not found");
  const [settings, template] = await Promise.all([
    getSettings(),
    message.template_id ? d.templates.findOne({ _id: message.template_id }, { projection: { purpose: 1 } }) : null,
  ]);
  try {
    const url = await prepareManualSend(message, settings.magic_link_ttl_days ?? 60, user.id);
    const now = nowIso();
    await d.messages.updateOne({ _id: messageId }, { $set: { status: "sent", sent_at: now, attempts: 1, updated_at: now } });
    if (template?.purpose === "invitation" && message.family_id) {
      await d.families.updateOne({ _id: message.family_id, invited_at: null }, { $set: { invited_at: now, updated_at: now } });
    }
    if (message.campaign_id) await refreshCampaignCounts(message.campaign_id);
    revalidatePath("/admin/messages", "layout");
    return ok(undefined, { url });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not prepare the message");
  }
}

export async function setMessageStatus(messageId: string, status: "skipped" | "queued"): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const now = nowIso();
  const message = await d.messages.findOneAndUpdate(
    { _id: messageId },
    { $set: { status, error: null, updated_at: now, ...(status === "queued" ? { scheduled_for: now, claim_id: null } : {}) } },
    { projection: { campaign_id: 1, delivery: 1 }, returnDocument: "after" },
  );
  if (!message) return fail("Message not found");
  if (message.campaign_id) {
    if (status === "queued") {
      await d.campaigns.updateOne({ _id: message.campaign_id }, { $set: { status: "processing", completed_at: null, updated_at: now } });
    }
    await refreshCampaignCounts(message.campaign_id);
  }
  if (status === "queued" && message.delivery === "api") await dispatchDueMessages({ campaignId: message.campaign_id ?? undefined, limit: 10 });
  revalidatePath("/admin/messages", "layout");
  return ok(status === "skipped" ? "Skipped" : "Queued for retry");
}

export async function retryFailed(campaignId: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const now = nowIso();
  try {
    await d.messages.updateMany(
      { campaign_id: campaignId, status: "failed" },
      { $set: { status: "queued", error: null, scheduled_for: now, claim_id: null, updated_at: now } },
    );
    await d.campaigns.updateOne({ _id: campaignId }, { $set: { status: "processing", completed_at: null, updated_at: now } });
  } catch (e) {
    return dbError(e);
  }
  await dispatchDueMessages({ campaignId, limit: 120 });
  revalidatePath("/admin/messages", "layout");
  return ok("Retrying failed messages");
}

export async function cancelCampaign(campaignId: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const now = nowIso();
  try {
    await d.messages.updateMany({ campaign_id: campaignId, status: "queued" }, { $set: { status: "skipped", updated_at: now } });
    const updated = await d.campaigns.updateOne({ _id: campaignId }, { $set: { status: "cancelled", completed_at: now, updated_at: now } });
    if (!updated.matchedCount) return fail("Campaign not found");
  } catch (e) {
    return dbError(e);
  }
  await refreshCampaignCounts(campaignId);
  revalidatePath("/admin/messages", "layout");
  return ok("Campaign cancelled");
}

export async function sendQueuedNow(campaignId: string): Promise<ActionResult> {
  await requireAdmin();
  const r = await dispatchDueMessages({ campaignId, limit: 120 });
  revalidatePath("/admin/messages", "layout");
  return ok(`Sent ${r.sent}${r.failed ? `, ${r.failed} failed` : ""}`);
}
