"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarHeart, Home, Hotel, Phone, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/invite", label: "Home", icon: Home },
  { href: "/invite/stay", label: "My Stay", icon: Hotel },
  { href: "/invite/schedule", label: "Schedule", icon: CalendarHeart },
  { href: "/invite/contacts", label: "Contacts", icon: Phone },
  { href: "/invite/details", label: "My Details", icon: UserRound },
];

function isActive(pathname: string, href: string) {
  if (href === "/invite") return pathname === "/invite" || pathname === "/invite/rsvp";
  if (href === "/invite/stay") return pathname.startsWith("/invite/stay") || pathname.startsWith("/invite/travel");
  return pathname.startsWith(href);
}

export function GuestBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Invitation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-gold/30 bg-cream/95 backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11.5px] font-semibold transition-colors",
                  active ? "text-maroon" : "text-muted active:text-maroon",
                )}
              >
                {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-gold" />}
                <Icon className={cn("size-[23px]", active ? "stroke-[2.1]" : "stroke-[1.7]")} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function GuestTopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Invitation" className="hidden md:block">
      <ul className="flex items-center gap-1 rounded-full border border-line bg-cream/80 p-1 shadow-[var(--shadow-card)]">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                  active ? "bg-maroon text-cream" : "text-muted hover:bg-ivory hover:text-maroon",
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
