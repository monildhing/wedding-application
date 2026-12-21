import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { Legend, SegmentedBar } from "@/components/admin/charts";
import { CampaignStatusBadge, MessageStatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DefinitionList, EmptyState, PageHeader } from "@/components/ui/misc";
import { describeAudience } from "@/lib/audience";
import { getSettings, requireAdmin } from "@/lib/auth";
import { formatDateTime, relativeTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { displayBody } from "@/lib/messaging";
import { formatPhone } from "@/lib/phone";
import { CampaignActions, ManualSendButton, MessageStatusButton } from "./campaign-client";

export const metadata: Metadata = { title: "Campaign" };


export default async function CampaignPage({ params }: PageProps<"/admin/messages/campaigns/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const d = await db();
  const campaign = await d.campaigns.findOne({ _id: id }, { projection: { _id: 0 } });
  if (!campaign) notFound();

  const names = { projection: { _id: 0, id: 1, name: 1 } } as const;
  const [template, msgs, hotels, events, settings] = await Promise.all([
    d.templates.findOne({ _id: campaign.template_id }, { projection: { _id: 0 } }),
    d.messages.find({ campaign_id: id }, { projection: { _id: 0, claim_id: 0, created_by: 0, updated_at: 0 } }).sort({ created_at: 1 }).toArray(),
    d.hotels.find({}, names).toArray(),
    d.events.find({}, names).toArray(),
    getSettings(),
  ]);
  const familyIds = [...new Set(msgs.flatMap((m) => (m.family_id ? [m.family_id] : [])))];
  const guestIds = [...new Set(msgs.flatMap((m) => (m.guest_id ? [m.guest_id] : [])))];
  const [families, guests] = await Promise.all([
    d.families.find({ _id: { $in: familyIds } }, { projection: { name: 1 } }).toArray(),
    d.guests.find({ _id: { $in: guestIds } }, { projection: { first_name: 1, last_name: 1 } }).toArray(),
  ]);
  const familyById = new Map(families.map((f) => [f._id, { name: f.name }]));
  const guestById = new Map(guests.map((g) => [g._id, { first_name: g.first_name, last_name: g.last_name }]));
  const tz = settings.timezone;
  const messages = msgs.map((m) => ({
    ...m,
    families: (m.family_id && familyById.get(m.family_id)) || null,
    guests: (m.guest_id && guestById.get(m.guest_id)) || null,
  }));
  const count = (...s: string[]) => messages.filter((m) => s.includes(m.status)).length;
  const parts = [
    { key: "sent", label: "Sent", value: count("sent", "delivered", "read"), className: "bg-chart-yes" },
    { key: "failed", label: "Failed", value: count("failed"), className: "bg-chart-no" },
    { key: "skipped", label: "Skipped", value: count("skipped"), className: "bg-chart-maybe" },
  ];
  const manual = campaign.delivery === "manual";
  // Messages store the rendered text (only the personal link is added at send time).
  const example = messages.find((m) => m.body);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/messages", label: "Invitations & Messages" }}
        title={campaign.name}
        description={describeAudience(campaign.audience, new Map((hotels ?? []).map((h) => [h.id, h.name])), new Map((events ?? []).map((e) => [e.id, e.name])))}
        actions={<CampaignActions id={campaign.id} status={campaign.status} failed={count("failed")} queuedApi={manual ? 0 : count("queued")} />}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {campaign.status === "scheduled" ? (
            <Card>
              <EmptyState
                icon={<CalendarClock />}
                title={`Scheduled for ${formatDateTime(campaign.scheduled_at, tz)}`}
                description="Recipients are chosen at send time, so families who reply before then won't get a reminder they don't need."
              />
            </Card>
          ) : (
            <Card>
              <CardHeader
                title={manual ? "Send from your phone" : "Recipients"}
                description={
                  manual
                    ? "Tap “Open WhatsApp” for each family — the message and their personal link are pre-filled. Then press send in WhatsApp."
                    : `${messages.length} messages`
                }
              />
              <CardBody className="flex flex-col gap-4">
                <SegmentedBar parts={parts} total={messages.length} height="h-2.5" />
                <Legend parts={parts} extra={{ label: manual ? "To send" : "Queued", value: count("queued", "sending") }} />
                {messages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">No recipients matched this audience.</p>
                ) : (
                  <ul className="-mx-5 divide-y divide-line border-t border-line sm:-mx-6">
                    {messages.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {m.family_id ? (
                              <Link href={`/admin/guests/${m.family_id}`} className="hover:text-maroon">
                                {m.families?.name}
                              </Link>
                            ) : (
                              "—"
                            )}
                            <span className="font-normal text-muted">
                              {" "}
                              · {m.guests?.first_name} · {formatPhone(m.to_phone)}
                            </span>
                          </p>
                          {m.error && <p className="text-xs text-danger">{m.error}</p>}
                          {m.sent_at && <p className="text-xs text-muted">Sent {relativeTime(m.sent_at)}</p>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MessageStatusBadge status={m.status} manual={manual} />
                          {manual && m.status !== "skipped" && <ManualSendButton messageId={m.id} sent={m.status !== "queued"} />}
                          {manual && m.status === "queued" && <MessageStatusButton messageId={m.id} to="skipped" />}
                          {!manual && m.status === "failed" && <MessageStatusButton messageId={m.id} to="queued" />}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Summary" action={<CampaignStatusBadge status={campaign.status} />} />
            <CardBody>
              <DefinitionList
                className="sm:grid-cols-1"
                items={[
                  { label: "Template", value: template?.name },
                  { label: "Delivery", value: manual ? "From your phone (click to send)" : "Automatic (WhatsApp Cloud API)" },
                  { label: "Recipients", value: campaign.recipients === "primary" ? "Primary contact of each family" : "Every member with a number" },
                  { label: "Created", value: formatDateTime(campaign.created_at, tz) },
                  ...(campaign.completed_at ? [{ label: "Completed", value: formatDateTime(campaign.completed_at, tz) }] : []),
                  ...(campaign.last_error ? [{ label: "Error", value: campaign.last_error }] : []),
                ]}
              />
            </CardBody>
          </Card>
          {(example?.body || template) && (
            <Card>
              <CardHeader
                title="Message"
                description={example?.body ? `As ${example.families?.name ?? "the first family"} will see it` : "Filled in for each family when sent"}
              />
              <CardBody>
                <div className="rounded-xl bg-[#d9fdd3] px-3 py-2 text-sm whitespace-pre-line text-[#111b21]">
                  {displayBody(example?.body || template!.body)}
                </div>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
