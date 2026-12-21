import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/brand/auth-shell";
import { getPublicWeddingInfo } from "@/lib/public-settings";
import { AdminLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Organiser sign-in" };

export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const params = await searchParams;
  const info = await getPublicWeddingInfo();
  const next = typeof params.next === "string" ? params.next : undefined;
  return (
    <AuthShell
      info={info}
      footer={
        <p>
          Organisers with a registered mobile number can also{" "}
          <Link href="/login?next=/admin" className="font-semibold text-maroon">
            sign in with a code
          </Link>
          .
        </p>
      }
    >
      <div className="mb-5 text-center">
        <h2 className="font-serif text-2xl font-semibold text-maroon">Organiser sign-in</h2>
        <p className="mt-1 text-[15px] text-muted">For the families managing the celebration.</p>
      </div>
      {params.error === "not_admin" && (
        <p className="mb-4 rounded-xl border border-gold/40 bg-gold-50 px-4 py-3 text-sm">This account does not have organiser access.</p>
      )}
      <AdminLoginForm next={next} />
    </AuthShell>
  );
}
