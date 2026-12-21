import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function StatTile({
  label,
  value,
  sub,
  icon,
  href,
  accent,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  href?: string;
  accent?: boolean;
}) {
  const body = (
    <div
      className={cn(
        "card relative h-full overflow-hidden p-5 transition-shadow",
        href && "hover:shadow-[var(--shadow-lift)]",
        accent && "border-maroon bg-maroon text-cream",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cn("text-sm font-semibold", accent ? "text-cream/80" : "text-muted")}>{label}</p>
        {icon && (
          <span className={cn("grid size-9 place-items-center rounded-xl [&_svg]:size-[18px]", accent ? "bg-cream/10 text-gold" : "bg-gold-50 text-gold-dark")}>
            {icon}
          </span>
        )}
      </div>
      <p className={cn("mt-2 font-sans text-[2rem] leading-none font-semibold tabular-nums", accent ? "text-cream" : "text-charcoal")}>{value}</p>
      {sub && <p className={cn("mt-2 text-[13px]", accent ? "text-cream/75" : "text-muted")}>{sub}</p>}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

export interface Part {
  key: string;
  label: string;
  value: number;
  className: string; // background colour class
}

/**
 * Thin segmented bar: one whole split into parts. The remainder (e.g. no reply
 * yet) is the unfilled track. Parts are separated by a 2px surface gap and each
 * has a hover tooltip; identity is never colour-alone (legend + counts).
 */
export function SegmentedBar({ parts, total, className, height = "h-2" }: { parts: Part[]; total: number; className?: string; height?: string }) {
  const visible = parts.filter((p) => p.value > 0);
  return (
    <div className={cn("flex w-full gap-[2px] overflow-visible rounded-full bg-chart-track", height, className)} role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}>
      {total > 0 &&
        visible.map((p) => (
          <span
            key={p.key}
            className={cn("group relative h-full rounded-full first:rounded-l-full last:rounded-r-full", p.className)}
            style={{ width: `${(p.value / total) * 100}%`, minWidth: 6 }}
          >
            <Tip>
              {p.label}: <b>{p.value}</b> ({Math.round((p.value / total) * 100)}%)
            </Tip>
          </span>
        ))}
    </div>
  );
}

export function Legend({ parts, extra }: { parts: Part[]; extra?: { label: string; value: number } }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
      {parts.map((p) => (
        <li key={p.key} className="flex items-center gap-1.5 text-muted">
          <span className={cn("size-2.5 rounded-full", p.className)} />
          {p.label}
          <span className="font-semibold text-charcoal tabular-nums">{p.value}</span>
        </li>
      ))}
      {extra && (
        <li className="flex items-center gap-1.5 text-muted">
          <span className="size-2.5 rounded-full bg-chart-track ring-1 ring-line-strong" />
          {extra.label}
          <span className="font-semibold text-charcoal tabular-nums">{extra.value}</span>
        </li>
      )}
    </ul>
  );
}

/** Single-value meter in one hue: maroon fill on a lighter maroon track. */
export function Meter({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={cn("group relative h-2 w-full rounded-full bg-maroon-50 ring-1 ring-rose/60", className)} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className="h-full rounded-full bg-maroon transition-[width] duration-500" style={{ width: `${pct}%` }} />
      <Tip>
        <b>{value}</b> of {max} ({Math.round(pct)}%)
      </Tip>
    </div>
  );
}

/** Vertical bars for a short daily series (single hue). The peak is direct-labelled; every bar has a tooltip. */
export function DayBars({ data, unit = "guests" }: { data: { label: string; sublabel?: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  return (
    <div className="flex h-40 items-end gap-3 border-b border-line-strong pt-6">
      {data.map((d, i) => (
        <div key={d.label} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          {(data.length <= 7 || i === peak) && d.value > 0 && <span className="mb-1 text-xs font-semibold text-charcoal tabular-nums">{d.value}</span>}
          <div className="w-full max-w-12 rounded-t-[4px] bg-maroon transition-colors group-hover:bg-burgundy" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 4 : 0 }} />
          <Tip>
            {d.sublabel ?? d.label}: <b>{d.value}</b> {unit}
          </Tip>
          <span className="absolute -bottom-6 text-[11px] font-semibold whitespace-nowrap text-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 rounded-lg bg-charcoal px-2.5 py-1.5 text-xs whitespace-nowrap text-cream shadow-lg group-hover:block">
      {children}
    </span>
  );
}
