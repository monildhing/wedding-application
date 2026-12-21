import type { Metadata } from "next";
import Link from "next/link";
import { Bot, CheckCircle2, Clock, PhoneCall, PhoneMissed, PhoneOutgoing, Sparkles } from "lucide-react";
import { StatTile } from "@/components/admin/charts";
import { CallingSetupBanner, CallsTabs } from "@/components/admin/calls-ui";
import { CallOutcomeBadge, CallStatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { ACTIVE_STATUSES } from "@/lib/calls/service";
import { formatDateTime, relativeTime, requestTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";
import type { CallStatus } from "@/lib/types";
import { AutoRefresh, CancelCallButton, CancelQueuedButton, DialNowButton } from "./calls-client";

export const metadata: Metadata = { title: "AI RSVP Calls" };

const UNREACHED: CallStatus[] = ["no_answer", "busy", "failed"];

export default async function CallsPage({ searchParams }: PageProps<"/admin/calls">) {
  const sp = await searchParams;
  await requireAdmin();
  const settings = await getSettings();
  const d = await db();
  const batch = typeof sp.batch === "string" ? sp.batch : undefined;
  const view = sp.view === "queued" || sp.view === "follow_up" ? sp.view : "all";

  const base = { channel: "twilio" as const, dry_run: false, ...(batch ? { batch_id: batch } : {}) };
  const followUp = {
    $or: [{ status: { $in: UNREACHED } }, { outcome: { $in: ["no_decision", "no_response", "error"] } }],
  };
  const filter = view === "queued" ? { ...base, status: "queued" as const } : view === "follow_up" ? { ...base, ...followUp } : base;
  const now = requestTime();

  const [calls, counts, families, tests, dueNow] = await Promise.all([
    d.calls
      .find(filter, { projection: { agent: 0, transcript: 0, last_reply: 0 } })
      .sort({ created_at: -1 })
      .limit(200)
      .toArray(),
    d.calls
      .aggregate<{ _id: { status: CallStatus; outcome: string | null; saved: boolean }; n: number }>([
        { $match: base },
        {
          $group: {
            _id: { status: "$status", outcome: "$outcome", saved: { $gt: [{ $size: { $ifNull: ["$responses", []] } }, 0] } },
            n: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    d.families.find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
    d.calls.countDocuments({ $or: [{ channel: "simulator" }, { dry_run: true }] }, { limit: 1 }),
    d.calls.countDocuments({ ...base, status: "queued", scheduled_for: { $lte: new Date(now).toISOString() } }),
  ]);
  const familyName = new Map(families.map((f) => [f.id, f.name]));
  const guestIds = [...new Set(calls.map((c) => c.guest_id))];
  const guests = new Map(
    (await d.guests.find({ _id: { $in: guestIds } }, { projection: { _id: 0, id: 1, first_name: 1, last_name: 1 } }).toArray()).map((g) => [g.id, g]),
  );

  const count = (pred: (s: CallStatus, o: string | null, saved: boolean) => boolean) =>
    counts.filter((c) => pred(c._id.status, c._id.outcome, c._id.saved)).reduce((s, c) => s + c.n, 0);
  const queued = count((s) => s === "queued");
  const live = count((s) => ACTIVE_STATUSES.includes(s));
  // Calls that saved at least one answer, including those that also asked for a callback.
  const recorded = count((_, __, saved) => saved);
  const answered = count((s) => s === "completed");
  const unreached = count((s) => UNREACHED.includes(s));
  const followUps = count((s, o) => UNREACHED.includes(s) || o === "no_decision" || o === "no_response" || o === "error");
  const total = counts.reduce((s, c) => s + c.n, 0);
  const queuedNote = live ? `${live} on a call right now` : dueNow ? `${dueNow} waiting for a free line` : queued ? "Scheduled for later" : "Nothing waiting";
  const qs = (v: string) => `/admin/calls?${new URLSearchParams({ ...(batch ? { batch } : {}), ...(v !== "all" ? { view: v } : {}) })}`;

  return (
    <>
      <AutoRefresh active={live > 0} />
      <PageHeader
        title="AI RSVP Calls"
        description="An AI assistant phones families, asks who is coming and saves their answers as RSVPs."
        actions={
          <>
            <ButtonLink href="/admin/calls/test" variant="secondary" icon={<Sparkles />}>
              Try the agent
            </ButtonLink>
            <ButtonLink href="/admin/calls/new" icon={<PhoneOutgoing />}>
              Start calls
            </ButtonLink>
          </>
        }
      />
      <CallsTabs active="calls" />
      <CallingSetupBanner rsvpOpen={settings.rsvp_open} />

      {batch && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm">
          <span>Showing the calls you just started.</span>
          <Link href="/admin/calls" className="font-semibold text-maroon hover:underline">
            Show all calls
          </Link>
        </div>
      )}

      {total === 0 ? (
        <Card>
          <EmptyState
            icon={<Bot />}
            title="No calls yet"
            description={
              tests
                ? "Ready when you are: start with the families who haven't replied."
                : "Try the agent in your browser first: it plays a real family's invitation, and nothing is saved."
            }
            action={
              <ButtonLink href={tests ? "/admin/calls/new?audience=rsvp_pending" : "/admin/calls/test"} icon={tests ? <PhoneOutgoing /> : <Sparkles />}>
                {tests ? "Call families awaiting RSVP" : "Try the agent"}
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatTile accent label="RSVPs recorded" value={recorded} sub={`from ${answered} answered ${answered === 1 ? "call" : "calls"}`} icon={<CheckCircle2 />} />
            <StatTile label="Queued" value={queued} sub={queuedNote} icon={<Clock />} href={qs("queued")} />
            <StatTile label="Need a follow-up" value={followUps} sub="No answer, undecided or failed" icon={<PhoneCall />} href={qs("follow_up")} />
            <StatTile label="Not reached" value={unreached} sub="After every retry" icon={<PhoneMissed />} />
          </div>

          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <TabLinks
              active={view}
              tabs={[
                { key: "all", label: "All", href: qs("all"), count: total },
                { key: "queued", label: "Queued", href: qs("queued"), count: queued },
                { key: "follow_up", label: "Need a follow-up", href: qs("follow_up"), count: followUps },
              ]}
            />
            {queued > 0 && env.calls.configured && (
              <div className="mb-5 flex gap-2">
                <DialNowButton />
                <CancelQueuedButton batchId={batch} count={queued} />
              </div>
            )}
          </div>

          <Card className="overflow-hidden">
            {calls.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-muted">Nothing here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead className="bg-ivory/70">
                    <tr>
                      <th>Family</th>
                      <th>Status</th>
                      <th>Result</th>
                      <th>When</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {calls.map((c) => {
                      const g = guests.get(c.guest_id);
                      return (
                        <tr key={c.id}>
                          <td>
                            <Link href={`/admin/calls/${c.id}`} className="font-semibold hover:text-maroon">
                              {familyName.get(c.family_id) ?? "Removed family"}
                            </Link>
                            <span className="block text-xs text-muted">
                              {g ? `${g.first_name}${g.last_name ? ` ${g.last_name}` : ""} · ` : ""}
                              {formatPhone(c.to_phone)}
                            </span>
                          </td>
                          <td>
                            <CallStatusBadge status={c.status} />
                            {c.attempts > 1 && <span className="mt-1 block text-xs text-muted">Attempt {c.attempts} of {c.max_attempts}</span>}
                          </td>
                          <td className="text-sm">
                            {c.outcome ? <CallOutcomeBadge outcome={c.outcome} /> : <span className="text-muted">—</span>}
                            {c.responses.length > 0 && (
                              <span className="mt-1 block text-xs text-muted">
                                {c.responses.filter((r) => r.status === "attending").length} attending · {c.responses.filter((r) => r.status !== "attending").length}{" "}
                                not / unsure
                              </span>
                            )}
                            {(c.party_size != null || c.extra_guests || (c.travel?.length ?? 0) > 0) && (
                              <span className="mt-0.5 block text-xs text-muted">
                                {[
                                  c.party_size != null && `${c.party_size} coming in all`,
                                  c.extra_guests && <b key="extra" className="font-semibold text-burgundy">others not on the list</b>,
                                  (c.travel?.length ?? 0) > 0 && "travel details saved",
                                ]
                                  .filter(Boolean)
                                  .flatMap((part, i) => (i ? [" · ", part] : [part]))}
                              </span>
                            )}
                            {c.error && !c.outcome && <span className="mt-1 block max-w-xs truncate text-xs text-danger">{c.error}</span>}
                          </td>
                          <td className="text-sm whitespace-nowrap text-muted">
                            {c.status === "queued"
                              ? new Date(c.scheduled_for).getTime() > now + 60_000
                                ? formatDateTime(c.scheduled_for, settings.timezone)
                                : "Next free line"
                              : relativeTime(c.ended_at ?? c.started_at ?? c.created_at)}
                          </td>
                          <td className="text-right">{c.status === "queued" && <CancelCallButton id={c.id} />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
