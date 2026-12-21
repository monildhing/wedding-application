"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BarChart3,
  BedDouble,
  Building2,
  CalendarHeart,
  ChevronsLeft,
  ChevronsRight,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  PhoneCall,
  PhoneOutgoing,
  Settings,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Monogram } from "@/components/brand/ornaments";

const NAV = [
  { href: "/admin", label: "Dashboard", short: "Home", icon: LayoutDashboard, primary: true },
  { href: "/admin/guests", label: "Guests & Families", short: "Guests", icon: Users, primary: true },
  { href: "/admin/messages", label: "Invitations & Messages", short: "Messages", icon: MessageCircle, primary: true },
  { href: "/admin/calls", label: "AI RSVP Calls", short: "Calls", icon: PhoneOutgoing },
  { href: "/admin/hotels", label: "Hotels", short: "Hotels", icon: Building2 },
  { href: "/admin/rooms", label: "Room Management", short: "Rooms", icon: BedDouble, primary: true },
  { href: "/admin/events", label: "Events & Schedule", short: "Events", icon: CalendarHeart },
  { href: "/admin/contacts", label: "Important Contacts", short: "Contacts", icon: PhoneCall },
  { href: "/admin/reports", label: "Reports & Exports", short: "Reports", icon: BarChart3 },
  { href: "/admin/settings", label: "Wedding Settings", short: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

export function AdminShell({
  children,
  couple,
  adminName,
  initialCollapsed = false,
}: {
  children: ReactNode;
  couple: { groom: string; bride: string };
  adminName: string;
  initialCollapsed?: boolean;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // The drawer closes by itself after navigation because it remembers the page it was opened on.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawer = drawerPath === pathname;
  const setDrawer = (open: boolean) => setDrawerPath(open ? pathname : null);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `admin-sidebar=${next ? "collapsed" : "open"}; path=/admin; max-age=31536000; samesite=lax`;
  };

  const navList = (compact: boolean) => (
    <ul className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <li key={href}>
            <Link
              href={href}
              title={compact ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-11 items-center gap-3 rounded-xl text-[14.5px] font-semibold transition-colors",
                compact ? "justify-center px-0" : "px-3",
                active ? "bg-cream/12 text-cream" : "text-cream/70 hover:bg-cream/8 hover:text-cream",
              )}
            >
              {active && <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-full bg-gold" />}
              <Icon className={cn("size-[19px] shrink-0", active ? "text-gold" : "text-cream/60 group-hover:text-cream")} />
              {!compact && <span className="truncate">{label}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  const signOut = (compact: boolean) => (
    <form action="/auth/signout?to=admin" method="post">
      <button
        type="submit"
        title="Sign out"
        className={cn(
          "flex h-10 w-full items-center gap-3 rounded-xl text-sm font-semibold text-cream/70 hover:bg-cream/8 hover:text-cream",
          compact ? "justify-center" : "px-3",
        )}
      >
        <LogOut className="size-[18px]" />
        {!compact && "Sign out"}
      </button>
    </form>
  );

  return (
    <div className="min-h-dvh bg-ivory lg:flex">
      {/* Desktop sidebar ------------------------------------------------------- */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col bg-maroon text-cream transition-[width] duration-200 lg:flex",
          collapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <div className={cn("flex items-center gap-3 border-b border-cream/10 py-5", collapsed ? "justify-center px-2" : "px-5")}>
          <Monogram a={couple.groom} b={couple.bride} className="size-11 shrink-0 [&_span]:text-base [&_span]:text-cream [&_svg]:text-gold" />
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-serif text-xl leading-tight font-semibold">
                {couple.groom} <span className="text-gold italic">&amp;</span> {couple.bride}
              </p>
              <p className="text-[11px] font-semibold tracking-[0.2em] text-gold/90 uppercase">Wedding desk</p>
            </div>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Admin">
          {navList(collapsed)}
        </nav>
        <div className="border-t border-cream/10 px-3 py-3">
          {!collapsed && <p className="truncate px-3 pb-2 text-xs text-cream/60">Signed in as {adminName}</p>}
          {signOut(collapsed)}
          <button
            type="button"
            onClick={toggle}
            className={cn("mt-1 flex h-10 w-full items-center gap-3 rounded-xl text-sm font-semibold text-cream/60 hover:bg-cream/8 hover:text-cream", collapsed ? "justify-center" : "px-3")}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronsRight className="size-[18px]" /> : <ChevronsLeft className="size-[18px]" />}
            {!collapsed && "Collapse"}
          </button>
        </div>
      </aside>

      {/* Mobile top bar --------------------------------------------------------- */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-cream/95 px-4 backdrop-blur lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <Monogram a={couple.groom} b={couple.bride} className="size-9 [&_span]:text-sm" />
          <span className="font-serif text-lg font-semibold text-maroon">Wedding desk</span>
        </Link>
        <button type="button" onClick={() => setDrawer(true)} className="rounded-lg p-2 text-charcoal hover:bg-ivory" aria-label="Open menu">
          <Menu className="size-6" />
        </button>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 animate-fade-in bg-charcoal/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[82%] max-w-xs animate-fade-in flex-col bg-maroon text-cream shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4">
              <p className="font-serif text-xl font-semibold">
                {couple.groom} <span className="text-gold italic">&amp;</span> {couple.bride}
              </p>
              <button type="button" onClick={() => setDrawer(false)} className="rounded-lg p-2 hover:bg-cream/10" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3">{navList(false)}</nav>
            <div className="border-t border-cream/10 p-3">
              <p className="px-3 pb-2 text-xs text-cream/60">Signed in as {adminName}</p>
              {signOut(false)}
            </div>
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-9 lg:pb-12">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>

      {/* Mobile bottom nav ---------------------------------------------------- */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-cream/95 backdrop-blur lg:hidden" aria-label="Primary">
        <ul className="grid grid-cols-5">
          {NAV.filter((n) => n.primary).map(({ href, short, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold", active ? "text-maroon" : "text-muted")}
                >
                  <Icon className="size-[21px]" />
                  {short}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setDrawer(true)} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
              <Menu className="size-[21px]" />
              More
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
