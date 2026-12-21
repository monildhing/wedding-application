import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/brand/auth-shell";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";
import { getPublicWeddingInfo } from "@/lib/public-settings";
import { PhoneLogin } from "./phone-login";

export const metadata: Metadata = { title: "Open your invitation" };

const ERRORS: Record<string, string> = {
  link_expired: "This invitation link has expired or was replaced. Please sign in with your mobile number, or ask the family for a new link.",
  link_invalid: "This invitation link is not valid. Please sign in with your mobile number.",
  no_invitation: "We couldn't find an invitation linked to this account.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const info = await getPublicWeddingInfo();
  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;
  const next = typeof params.next === "string" ? params.next : undefined;

  return (
    <AuthShell
      info={info}
      footer={
        <>
          {info?.support_phone && (
            <p>
              Need help? Call {info.support_name ?? "us"} on{" "}
              <a className="font-semibold text-maroon" href={`tel:${info.support_phone}`}>
                {formatPhone(info.support_phone)}
              </a>
            </p>
          )}
          <p className="mt-3">
            <Link href="/admin/login" className="text-subtle hover:text-maroon">
              Family &amp; organiser sign-in
            </Link>
          </p>
        </>
      }
    >
      {error && <p className="mb-5 rounded-xl border border-gold/40 bg-gold-50 px-4 py-3 text-sm text-charcoal">{error}</p>}
      <PhoneLogin next={next} channel={env.otpChannel} />
    </AuthShell>
  );
}
