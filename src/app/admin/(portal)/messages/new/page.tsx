import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ComposeForm } from "./compose-form";

export const metadata: Metadata = { title: "New message" };

export default async function NewMessagePage({ searchParams }: PageProps<"/admin/messages/new">) {
  const sp = await searchParams;
  await requireAdmin();
  const d = await db();
  const names = { projection: { _id: 0, id: 1, name: 1 } } as const;
  const [list, hotels, events, families] = await Promise.all([
    d.templates.find({ is_active: true }, { projection: { _id: 0 } }).sort({ created_at: 1 }).toArray(),
    d.hotels.find({}, names).sort({ sort_order: 1, name: 1 }).toArray(),
    d.events.find({}, names).sort({ starts_at: 1 }).toArray(),
    d.families.find({}, names).sort({ name: 1 }).collation({ locale: "en" }).toArray(),
  ]);
  const purpose = typeof sp.purpose === "string" ? sp.purpose : undefined;
  const templateId = (typeof sp.template === "string" ? sp.template : undefined) ?? list.find((t) => t.purpose === purpose)?.id;

  return (
    <>
      <PageHeader back={{ href: "/admin/messages", label: "Invitations & Messages" }} title="New message" description="Every recipient gets a personal, secure invitation link." />
      {list.length === 0 ? (
        <Card>
          <EmptyState title="Create a template first" action={<ButtonLink href="/admin/messages/templates">Templates</ButtonLink>} />
        </Card>
      ) : (
        <ComposeForm
          templates={list}
          hotels={hotels}
          events={events}
          families={families}
          apiConfigured={env.whatsapp.configured}
          initial={{
            templateId,
            audience: typeof sp.audience === "string" ? sp.audience : undefined,
            familyId: typeof sp.family === "string" ? sp.family : undefined,
          }}
        />
      )}
    </>
  );
}
