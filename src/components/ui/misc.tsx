import Link from "next/link";
import type { ReactNode } from "react";
import { cn, initials } from "@/lib/utils";
import { Mandala } from "@/components/brand/ornaments";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-maroon">
            ← {back.label}
          </Link>
        )}
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="font-serif text-3xl leading-tight font-semibold text-maroon sm:text-4xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[15px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Avatar({ name, className, tone = "maroon" }: { name: string; className?: string; tone?: "maroon" | "gold" | "sage" }) {
  return (
    <span
      className={cn(
        "inline-grid size-9 shrink-0 place-items-center rounded-full font-serif text-[15px] font-semibold",
        tone === "maroon" && "bg-maroon-50 text-maroon ring-1 ring-rose",
        tone === "gold" && "bg-gold-50 text-gold-dark ring-1 ring-gold-light",
        tone === "sage" && "bg-sage-light text-sage-dark ring-1 ring-sage/30",
        className,
      )}
      aria-hidden
    >
      {initials(name) || "•"}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex flex-col items-center overflow-hidden px-6 py-14 text-center", className)}>
      <Mandala className="absolute -top-16 size-64 opacity-[0.18]" />
      <div className="relative grid size-14 place-items-center rounded-full border border-gold/40 bg-cream text-gold-dark shadow-[var(--shadow-card)] [&_svg]:size-6">
        {icon ?? <span className="font-serif text-2xl">✦</span>}
      </div>
      <h3 className="relative mt-5 font-serif text-2xl font-semibold text-maroon">{title}</h3>
      {description && <p className="relative mt-1.5 max-w-sm text-[15px] text-muted">{description}</p>}
      {action && <div className="relative mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-line/70", className)} />;
}

export function ProgressBar({
  value,
  max,
  tone = "maroon",
  className,
}: {
  value: number;
  max: number;
  tone?: "maroon" | "sage" | "gold";
  className?: string;
}) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-ivory ring-1 ring-line", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          tone === "maroon" && "bg-maroon",
          tone === "sage" && "bg-sage",
          tone === "gold" && "bg-gold",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Multi-segment bar, e.g. RSVP breakdown. */
export function StackedBar({ segments, className }: { segments: { value: number; className: string; label: string }[]; className?: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div className={cn("flex h-2.5 w-full overflow-hidden rounded-full bg-ivory ring-1 ring-line", className)} aria-hidden>
      {total > 0 &&
        segments.map((s) =>
          s.value > 0 ? <div key={s.label} className={cn("h-full", s.className)} style={{ width: `${(s.value / total) * 100}%` }} title={`${s.label}: ${s.value}`} /> : null,
        )}
    </div>
  );
}

export function TabLinks({ tabs, active }: { tabs: { href: string; label: string; count?: number; key: string }[]; active: string }) {
  return (
    <nav className="scrollbar-none -mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={cn(
            "relative -mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors",
            active === t.key ? "border-maroon text-maroon" : "border-transparent text-muted hover:text-charcoal",
          )}
        >
          {t.label}
          {t.count !== undefined && (
            <span className={cn("rounded-full px-1.5 py-px text-[11px]", active === t.key ? "bg-maroon text-cream" : "bg-ivory text-muted")}>{t.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function DefinitionList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs font-semibold tracking-wide text-subtle uppercase">{i.label}</dt>
          <dd className="mt-0.5 text-[15px] break-words text-charcoal">{i.value || <span className="text-subtle">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
