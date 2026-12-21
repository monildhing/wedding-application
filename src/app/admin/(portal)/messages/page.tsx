import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, CalendarClock, Car, Mail, MessageCircle, Send } from "lucide-react";
import { MessagesTabs, WhatsAppStatus } from "@/components/admin/messages-tabs";
import { CampaignStatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { describeAudience } from "@/lib/audience";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime, relativeTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Invitations & Messages" };

const PRESETS = [
  { icon: <Mail />, title: "Send invitations", text: "To families who haven't been invited yet", href: "/admin/messages/new?purpose=invitation&audience=not_invited" },
  { icon: <CalendarClock />, title: "RSVP reminder", text: "To families who haven't replied", href: "/admin/messages/new?purpose=rsvp_reminder&audience=rsvp_pending" },
  { icon: <Car />, title: "Ask for travel details", text: "To families who are attending", href: "/admin/messages/new?purpose=travel_request&audience=attending" },
  { icon: <BedDouble />, title: "Share room details", text: "To guests at a hotel", href: "/admin/messages/new?purpose=room_details&audience=hotel" },
];

export default async function MessagesPage() {
  await requireAdmin();
  const d = await db();
  const names = { projection: { _id: 0, id: 1, name: 1 } } as const;
  const [campaigns, templates, hotels, events] = await Promise.all([
    d.campaigns.find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(50).toArray(),
    d.templates.find({}, names).toArray(),
    d.hotels.find({}, names).toArray(),
    d.events.find({}, names).toArray(),
  ]);
  const templateName = new Map(templates.map((t) => [t.id, t.name]));
  const hotelMap = new Map(hotels.map((h) => [h.id, h.name]));
  const eventMap = new Map(events.map((e) => [e.id, e.name]));

  return (
    <>
      <PageHeader
        title="Invitations & Messages"
        description="Send invitations, reminders and stay details on WhatsApp."
        actions={
          <ButtonLink href="/admin/messages/new" icon={<Send />}>
            New message
          </ButtonLink>
        }
      />
      <MessagesTabs active="campaigns" />
      <WhatsAppStatus configured={env.whatsapp.configured} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {PRESETS.map((p) => (
          <Link key={p.title} href={p.href} className="card group flex flex-col gap-2 p-4 transition-shadow hover:shadow-[var(--shadow-lift)]">
            <span className="grid size-10 place-items-center rounded-xl bg-maroon-50 text-maroon [&_svg]:size-5">{p.icon}</span>
            <span className="font-semibold group-hover:text-maroon">{p.title}</span>
            <span className="text-sm text-muted">{p.text}</span>
          </Link>
        ))}
      </div>

      {campaigns.length === 0 ? (
        <Card>
          <EmptyState icon={<MessageCircle />} title="No messages sent yet" description="Start with the invitation — each family receives their own secure link." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead className="bg-ivory/70">
                <tr>
                  <th>Campaign</th>
                  <th>Audience</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/admin/messages/campaigns/${c.id}`} className="font-semibold hover:text-maroon">
                        {c.name}
                      </Link>
                      <span className="block text-xs text-muted">
                        {templateName.get(c.template_id)} · {c.delivery === "api" ? "Automatic" : "From phone"}
                      </span>
                    </td>
                    <td className="text-sm">{describeAudience(c.audience, hotelMap, eventMap)}</td>
                    <td>
                      <CampaignStatusBadge status={c.status} />
                    </td>
                    <td className="text-sm whitespace-nowrap tabular-nums">
                      {c.total_count ? (
                        <>
                          <b>{c.sent_count}</b>/{c.total_count} sent
                          {c.failed_count > 0 && <span className="text-danger"> · {c.failed_count} failed</span>}
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="text-sm whitespace-nowrap text-muted">
                      {c.status === "scheduled" && c.scheduled_at ? formatDateTime(c.scheduled_at) : relativeTime(c.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
