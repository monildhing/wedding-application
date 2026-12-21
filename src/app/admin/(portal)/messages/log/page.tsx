import type { Metadata } from "next";
import Link from "next/link";
import { MessagesTabs } from "@/components/admin/messages-tabs";
import { MessageStatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { MESSAGE_STATUS_LABELS, options } from "@/lib/labels";
import { displayBody } from "@/lib/messaging";
import { formatPhone } from "@/lib/phone";
import type { MessageStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Message log" };

const PAGE = 50;

export default async function LogPage({ searchParams }: PageProps<"/admin/messages/log">) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const page = Math.max(1, Number(sp.page) || 1);
  await requireAdmin();

  const d = await db();
  const filter = status ? { status: status as MessageStatus } : {};
  const [msgs, count] = await Promise.all([
    d.messages
      .find(filter, { projection: { _id: 0, claim_id: 0, created_by: 0, updated_at: 0 } })
      .sort({ created_at: -1, id: 1 })
      .skip((page - 1) * PAGE)
      .limit(PAGE)
      .toArray(),
    d.messages.countDocuments(filter),
  ]);
  const familyIds = [...new Set(msgs.flatMap((m) => (m.family_id ? [m.family_id] : [])))];
  const families = await d.families.find({ _id: { $in: familyIds } }, { projection: { name: 1 } }).toArray();
  const familyById = new Map(families.map((f) => [f._id, { name: f.name }]));
  const rows = msgs.map((m) => ({ ...m, families: (m.family_id && familyById.get(m.family_id)) || null }));
  const pages = Math.max(1, Math.ceil(count / PAGE));

  return (
    <>
      <PageHeader title="Invitations & Messages" description={`${count ?? 0} messages`} />
      <MessagesTabs active="log" />
      <div className="mb-4 flex flex-wrap gap-2">
        {[{ value: "", label: "All" }, ...options(MESSAGE_STATUS_LABELS)].map((o) => (
          <Link
            key={o.value}
            href={o.value ? `?status=${o.value}` : "?"}
            className={`rounded-full border px-3 py-1 text-sm font-semibold ${status === o.value ? "border-maroon bg-maroon text-cream" : "border-line-strong bg-white hover:border-gold"}`}
          >
            {o.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <Card>
          <EmptyState title="No messages" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead className="bg-ivory/70">
                <tr>
                  <th>When</th>
                  <th>Family</th>
                  <th>To</th>
                  <th>Message</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const fam = m.families;
                  return (
                    <tr key={m.id}>
                      <td className="text-sm whitespace-nowrap text-muted">{formatDateTime(m.created_at)}</td>
                      <td className="text-sm">
                        {m.family_id ? (
                          <Link href={`/admin/guests/${m.family_id}`} className="font-semibold hover:text-maroon">
                            {fam?.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="text-sm whitespace-nowrap">{formatPhone(m.to_phone)}</td>
                      <td className="max-w-md">
                        <p className="line-clamp-2 text-sm text-muted">{displayBody(m.body)}</p>
                        {m.error && <p className="text-xs text-danger">{m.error}</p>}
                      </td>
                      <td>
                        <MessageStatusBadge status={m.status} manual={m.delivery === "manual"} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
              <span className="text-muted">
                Page {page} of {pages}
              </span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={`?status=${status}&page=${page - 1}`} className="font-semibold text-maroon">
                    ← Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={`?status=${status}&page=${page + 1}`} className="font-semibold text-maroon">
                    Next →
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
