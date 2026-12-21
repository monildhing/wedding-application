import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { NewFamilyForm } from "./new-family-form";

export const metadata: Metadata = { title: "Add family" };

export default async function NewFamilyPage() {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back={{ href: "/admin/guests", label: "Guests & Families" }} title="Add a family" description="Create the invitation party and its members." />
      <NewFamilyForm />
    </div>
  );
}
