import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bot, ClipboardCheck, History, MessageSquareText } from "lucide-react";
import { CallHeadcountAndTravel } from "@/components/admin/call-extras";
import { CallOutcomeBadge, CallStatusBadge, RsvpBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DefinitionList, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { ACTIVE_STATUSES } from "@/lib/calls/service";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { CALL_LANGUAGE_LABELS, DIETARY_LABELS } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import { cn, fullName } from "@/lib/utils";
import { AutoRefresh, CallAgainButton, CancelCallButton } from "../calls-client";

export const metadata: Metadata = { title: "Call" };

export default async function CallPage({ params }: PageProps<"/admin/calls/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const d = await db();
  const call = await d.calls.findOne({ _id: id }, { projection: { agent: 0, last_reply: 0 } });
  if (!call) notFound();
  const [settings, family, guest, events] = await Promise.all([
    getSettings(),
    d.families.findOne({ _id: call.family_id }, { projection: { _id: 0, id: 1, name: 1 } }),
    d.guests.findOne({ _id: call.guest_id }, { projection: { _id: 0, first_name: 1, last_name: 1 } }),
    d.events.find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
  ]);
  const tz = settings.timezone;
  const eventName = new Map(events.map((e) => [e.id, e.name]));
  const live = ACTIVE_STATUSES.includes(call.status);
  const test = call.dry_run || call.channel === "simulator";

  return (
    <>
      <AutoRefresh active={live} seconds={3} />
      <PageHeader
        back={{ href: "/admin/calls", label: "AI RSVP Calls" }}
        eyebrow={[test ? "Test call · nothing saved" : "AI call", CALL_LANGUAGE_LABELS[call.language]].join(" · ")}
        title={family?.name ?? "Removed family"}
        description={`${guest ? `${fullName(guest)} · ` : ""}${formatPhone(call.to_phone)}`}
        actions={
          <>
            {family && (
              <ButtonLink href={`/admin/guests/${family.id}`} variant="secondary">
                Open family
              </ButtonLink>
            )}
            {call.status === "queued" && <CancelCallButton id={call.id} />}
            {!live && call.status !== "queued" && !test && family && <CallAgainButton id={call.id} />}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Conversation" description={live ? "Live: updates every few seconds" : undefined} icon={<MessageSquareText />} />
          <CardBody>
            {call.transcript.length === 0 ? (
              <p className="text-sm text-muted">{call.status === "queued" ? "This call hasn't started yet." : "Nobody spoke on this call."}</p>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {call.transcript.map((t, i) =>
                  t.role === "event" ? (
                    <li key={i} className="text-center text-xs text-subtle">
                      {t.text}
                    </li>
                  ) : (
                    <li key={i} className={cn("flex", t.role === "guest" && "justify-end")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed",
                          t.role === "agent" ? "rounded-tl-sm bg-maroon-50 text-charcoal" : "rounded-tr-sm border border-line bg-white",
                        )}
                      >
                        <span className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold tracking-wide text-subtle uppercase">
                          {t.role === "agent" ? (
                            <>
                              <Bot className="size-3" /> Agent
                            </>
                          ) : (
                            guest?.first_name ?? "Guest"
                          )}
                        </span>
                        {t.text}
                      </div>
                    </li>
                  ),
                )}
              </ol>
            )}
          </CardBody>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Result" icon={<ClipboardCheck />} />
            <CardBody className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <CallStatusBadge status={call.status} />
                {call.outcome && <CallOutcomeBadge outcome={call.outcome} />}
              </div>
              {call.summary && <p className="text-[15px] leading-relaxed">{call.summary}</p>}
              {call.responses.length > 0 && (
                <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
                  {call.responses.map((r) => (
                    <li key={r.guest_id} className="flex flex-col gap-1 px-3 py-2.5 text-sm">
                      <span className="flex items-center justify-between gap-2 font-semibold">
                        {r.name} <RsvpBadge status={r.status} />
                      </span>
                      {r.status !== "declined" && (
                        <span className="text-muted">{r.event_ids ? r.event_ids.map((e) => eventName.get(e) ?? "a function").join(", ") || "No functions" : "All their functions"}</span>
                      )}
                      {(r.dietary_preference || r.dietary_notes || r.accessibility_needs) && (
                        <span className="text-muted">
                          {[r.dietary_preference && DIETARY_LABELS[r.dietary_preference], r.dietary_notes, r.accessibility_needs].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <CallHeadcountAndTravel partySize={call.party_size} extraGuests={call.extra_guests} travel={call.travel} tz={tz} />
              {call.callback_at && (
                <p className="text-sm">
                  Call back booked for <b>{formatDateTime(call.callback_at, tz)}</b>
                  {call.follow_up_call_id && (
                    <>
                      {" "}
                      ·{" "}
                      <Link href={`/admin/calls/${call.follow_up_call_id}`} className="font-semibold text-maroon hover:underline">
                        view
                      </Link>
                    </>
                  )}
                </p>
              )}
              {call.error && <p className="rounded-xl bg-danger-light px-3 py-2 text-sm text-danger">{call.error}</p>}
              {test && <p className="text-xs text-muted">Test call: these answers and travel details were not saved.</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Details" icon={<History />} />
            <CardBody className="flex flex-col gap-4">
              <DefinitionList
                className="sm:grid-cols-1"
                items={[
                  {
                    label: call.status === "queued" ? "Scheduled" : "Started",
                    value: formatDateTime(call.status === "queued" ? call.scheduled_for : (call.started_at ?? call.created_at), tz),
                  },
                  { label: "Duration", value: call.duration_seconds != null ? `${Math.floor(call.duration_seconds / 60)} min ${call.duration_seconds % 60} s` : "" },
                  { label: "Attempts", value: `${call.attempts} of ${call.max_attempts}` },
                  { label: "Notes for the agent", value: call.agent_notes ? <span className="whitespace-pre-line">{call.agent_notes}</span> : "" },
                ]}
              />
              {call.attempt_log.length > 0 && (
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  {call.attempt_log.map((a, i) => (
                    <li key={i}>
                      {formatDateTime(a.at, tz)}: {a.result.replace("-", " ")}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
