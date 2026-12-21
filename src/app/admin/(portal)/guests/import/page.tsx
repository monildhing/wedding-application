import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { ImportClient } from "./import-client";

export const metadata: Metadata = { title: "Import guests" };

export default async function ImportPage() {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader back={{ href: "/admin/guests", label: "Guests & Families" }} title="Import guest list" description="Bring in your whole list from a spreadsheet in one go." />
      <ImportClient />
    </div>
  );
}
