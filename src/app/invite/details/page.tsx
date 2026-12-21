import type { Metadata } from "next";
import { LogOut, ShieldCheck } from "lucide-react";
import { GuestCard, GuestPageTitle } from "@/components/guest/ui";
import { Button } from "@/components/ui/button";
import { getGuestPortal } from "@/lib/guest-data";
import { formatPhone } from "@/lib/phone";
import { MemberEditor } from "./member-editor";

export const metadata: Metadata = { title: "My details" };

export default async function DetailsPage() {
  const { members, me, family } = await getGuestPortal();
  return (
    <>
      <GuestPageTitle eyebrow={family.name} title="My details" description="Keep your family's details up to date so we can look after you well." />
      <div className="flex flex-col gap-4">
        {members.map((m) => (
          <MemberEditor key={m.id} member={m} isMe={m.id === me.id} phoneDisplay={formatPhone(m.phone)} />
        ))}

        <GuestCard tone="gold" className="mt-2">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold-dark" />
            <p className="text-[15px] text-charcoal">
              Your invitation link is personal. Please don&apos;t forward it — anyone with the link can see your family&apos;s details.
            </p>
          </div>
        </GuestCard>

        <form action="/auth/signout" method="post" className="mt-2 flex justify-center">
          <Button type="submit" variant="ghost" icon={<LogOut />}>
            Sign out
          </Button>
        </form>
      </div>
    </>
  );
}
