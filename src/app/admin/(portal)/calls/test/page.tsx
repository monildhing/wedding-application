import type { Metadata } from "next";
import { CallingSetupBanner, CallsTabs } from "@/components/admin/calls-ui";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";
import { TryAgent } from "./test-client";

export const metadata: Metadata = { title: "Try the calling agent" };

export default async function TryAgentPage() {
  const { admin } = await requireAdmin();
  const d = await db();
  const names = { projection: { _id: 0, id: 1, name: 1 } } as const;
  const [settings, families, events] = await Promise.all([
    getSettings(),
    d.families.find({}, names).sort({ name: 1 }).collation({ locale: "en" }).toArray(),
    d.events.find({}, names).toArray(),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/calls", label: "AI RSVP Calls" }}
        title="Try the agent"
        description="Have a practice conversation as one of your families. Use it to check the greeting, the tone and your notes before calling guests."
      />
      <CallsTabs active="test" />
      <CallingSetupBanner rsvpOpen={settings.rsvp_open} />
      {families.length === 0 ? (
        <Card>
          <EmptyState title="Add a family first" description="The agent needs a family's members and functions to talk about." />
        </Card>
      ) : (
        <TryAgent families={families} events={events} defaultPhone={formatPhone(admin.phone)} phoneReady={env.calls.configured} />
      )}
    </>
  );
}
