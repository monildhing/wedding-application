import type { Metadata } from "next";
import { CallingSetupBanner, CallsTabs } from "@/components/admin/calls-ui";
import { PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { StartCallsForm } from "./start-form";

export const metadata: Metadata = { title: "Start AI calls" };

export default async function StartCallsPage({ searchParams }: PageProps<"/admin/calls/new">) {
  const sp = await searchParams;
  await requireAdmin();
  const d = await db();
  const names = { projection: { _id: 0, id: 1, name: 1 } } as const;
  const [settings, events, families] = await Promise.all([
    getSettings(),
    d.events.find({}, names).sort({ starts_at: 1 }).toArray(),
    d.families.find({}, names).sort({ name: 1 }).collation({ locale: "en" }).toArray(),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/calls", label: "AI RSVP Calls" }}
        title="Start calls"
        description="The agent greets the family, asks who will attend which functions, reads the answers back and saves them."
      />
      <CallsTabs active="new" />
      <CallingSetupBanner rsvpOpen={settings.rsvp_open} />
      <StartCallsForm
        events={events}
        families={families}
        ready={env.calls.configured && settings.rsvp_open}
        initial={{
          audience: typeof sp.audience === "string" ? sp.audience : undefined,
          familyId: typeof sp.family === "string" ? sp.family : undefined,
        }}
      />
    </>
  );
}
