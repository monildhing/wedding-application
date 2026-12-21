import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/brand/auth-shell";
import { getPublicWeddingInfo } from "@/lib/public-settings";
import { requestTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { hashToken, isWellFormedToken } from "@/lib/tokens";
import { AutoContinue } from "./auto-continue";

export async function generateMetadata(): Promise<Metadata> {
  const info = await getPublicWeddingInfo();
  const names = info ? `${info.groom_name} & ${info.bride_name}` : "our wedding";
  return {
    title: `You're invited · ${names}`,
    description: "Your personal invitation, with the schedule, your stay and RSVP.",
    openGraph: {
      title: `You're invited to the wedding of ${names}`,
      description: "Tap to open your personal invitation, see the schedule and RSVP.",
      type: "website",
    },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function InvitationLinkPage({ params }: PageProps<"/i/[token]">) {
  const { token } = await params;
  const info = await getPublicWeddingInfo();

  let state: "valid" | "expired" | "invalid" = "invalid";
  if (isWellFormedToken(token)) {
    const data = await (await db()).accessTokens.findOne(
      { token_hash: hashToken(token) },
      { projection: { _id: 0, expires_at: 1, revoked_at: 1 } },
    );
    if (data) state = data.revoked_at || new Date(data.expires_at).getTime() < requestTime() ? "expired" : "valid";
  }

  return (
    <AuthShell info={info}>
      {state === "valid" ? (
        <div className="text-center">
          <p className="mb-6 font-serif text-xl text-charcoal italic">Your personal invitation awaits.</p>
          <AutoContinue token={token} />
        </div>
      ) : (
        <div className="text-center">
          <h2 className="font-serif text-2xl font-semibold text-maroon">{state === "expired" ? "This link has expired" : "This link isn't valid"}</h2>
          <p className="mt-2 text-[15px] text-muted">
            For your security, invitation links expire. You can still open your invitation with your mobile number.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-13 w-full items-center justify-center rounded-xl bg-maroon px-6 font-semibold text-cream hover:bg-maroon-dark"
          >
            Sign in with mobile number
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
