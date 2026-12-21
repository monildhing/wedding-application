import type { Metadata } from "next";
import Link from "next/link";
import { GuestBottomNav, GuestTopNav } from "@/components/guest/guest-nav";
import { Monogram } from "@/components/brand/ornaments";
import { getGuestPortal } from "@/lib/guest-data";

export const metadata: Metadata = { title: "Your invitation" };

export default async function InviteLayout({ children }: LayoutProps<"/invite">) {
  const { settings, family } = await getGuestPortal();

  return (
    <div className="paper min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-gold/20 bg-ivory/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 md:h-20">
          <Link href="/invite" className="flex min-w-0 items-center gap-3">
            <Monogram a={settings.groom_name} b={settings.bride_name} className="size-11 [&_span]:text-base" />
            <div className="min-w-0 leading-tight">
              <p className="truncate font-serif text-xl font-semibold text-maroon">
                {settings.groom_name} <span className="text-gold-dark italic">&amp;</span> {settings.bride_name}
              </p>
              <p className="truncate text-xs font-medium text-muted">Welcome, {family.name}</p>
            </div>
          </Link>
          <GuestTopNav />
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pt-5 pb-28 md:pt-10 md:pb-16">{children}</main>
      <GuestBottomNav />
    </div>
  );
}
