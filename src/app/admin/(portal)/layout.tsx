import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { getSettings, requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: { default: "Wedding desk", template: "%s · Wedding desk" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { admin } = await requireAdmin();
  const [settings, cookieStore] = await Promise.all([getSettings(), cookies()]);
  return (
    <AdminShell couple={{ groom: settings.groom_name, bride: settings.bride_name }} adminName={admin.full_name}
      initialCollapsed={cookieStore.get("admin-sidebar")?.value === "collapsed"}
    >
      {children}
    </AdminShell>
  );
}
