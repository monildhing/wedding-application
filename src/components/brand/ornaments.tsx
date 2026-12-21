import { cn } from "@/lib/utils";

/** Thin gold rule with a small lotus-diamond centrepiece. */
export function OrnamentDivider({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-3 text-gold", className)} aria-hidden>
      <span className="h-px w-12 bg-gradient-to-r from-transparent to-gold/70 sm:w-20" />
      <svg width="34" height="14" viewBox="0 0 34 14" fill="none">
        <path d="M17 1 L21 7 L17 13 L13 7 Z" stroke="currentColor" strokeWidth="1" />
        <circle cx="17" cy="7" r="1.4" fill="currentColor" />
        <path d="M2 7 Q 7 3 11 7 Q 7 11 2 7Z" stroke="currentColor" strokeWidth="0.8" />
        <path d="M32 7 Q 27 3 23 7 Q 27 11 32 7Z" stroke="currentColor" strokeWidth="0.8" />
      </svg>
      <span className="h-px w-12 bg-gradient-to-l from-transparent to-gold/70 sm:w-20" />
    </div>
  );
}

/** Delicate floral corner (place absolutely; rotate for other corners). */
export function CornerOrnament({ className }: { className?: string }) {
  return (
    <svg className={cn("pointer-events-none text-gold", className)} width="96" height="96" viewBox="0 0 96 96" fill="none" aria-hidden>
      <path d="M4 92 V30 Q4 4 30 4 H92" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
      <path d="M10 92 V34 Q10 10 34 10 H92" stroke="currentColor" strokeWidth="0.6" opacity="0.45" />
      <g stroke="currentColor" strokeWidth="0.9" opacity="0.85">
        <path d="M20 20 Q 30 12 38 20 Q 30 28 20 20Z" />
        <path d="M20 20 Q 12 30 20 38 Q 28 30 20 20Z" />
        <circle cx="20" cy="20" r="2.2" fill="currentColor" />
        <path d="M38 20 Q 50 22 58 16" />
        <path d="M20 38 Q 22 50 16 58" />
        <path d="M50 19 q4 -5 9 -3" />
        <path d="M19 50 q-5 4 -3 9" />
      </g>
    </svg>
  );
}

/** Minimal mandala used as a watermark/medallion. */
export function Mandala({ className, petals = 16 }: { className?: string; petals?: number }) {
  const items = Array.from({ length: petals });
  return (
    <svg className={cn("pointer-events-none text-gold", className)} viewBox="0 0 200 200" fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="0.7">
        <circle cx="100" cy="100" r="96" opacity="0.35" />
        <circle cx="100" cy="100" r="78" opacity="0.5" />
        <circle cx="100" cy="100" r="30" opacity="0.6" />
        <circle cx="100" cy="100" r="12" opacity="0.7" />
        {items.map((_, i) => (
          <g key={i} transform={`rotate(${(360 / petals) * i} 100 100)`}>
            <path d="M100 30 Q 108 52 100 70 Q 92 52 100 30Z" opacity="0.7" />
            <path d="M100 4 Q 106 16 100 24 Q 94 16 100 4Z" opacity="0.45" />
            <circle cx="100" cy="78" r="1.6" fill="currentColor" opacity="0.6" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** A small hanging floral sprig (toran-inspired) for headers. */
export function FloralSprig({ className }: { className?: string }) {
  return (
    <svg className={cn("pointer-events-none text-gold", className)} width="120" height="28" viewBox="0 0 120 28" fill="none" aria-hidden>
      <path d="M2 4 Q 60 18 118 4" stroke="currentColor" strokeWidth="0.8" opacity="0.7" />
      {[14, 32, 50, 70, 88, 106].map((x, i) => {
        const y = 4 + 14 * (1 - Math.pow((x - 60) / 58, 2)) * 0.5 + 2;
        return (
          <g key={i} stroke="currentColor" strokeWidth="0.8">
            <line x1={x} y1={y} x2={x} y2={y + 6} opacity="0.6" />
            <path d={`M${x} ${y + 6} q3 3 0 7 q-3 -4 0 -7Z`} fill="currentColor" fillOpacity="0.25" />
          </g>
        );
      })}
    </svg>
  );
}

/** Wedding monogram: initials inside a fine double ring. */
export function Monogram({ a, b, className }: { a: string; b: string; className?: string }) {
  return (
    <div className={cn("relative grid size-16 place-items-center", className)} aria-hidden>
      <svg className="absolute inset-0 text-gold" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="32" r="30.5" stroke="currentColor" strokeWidth="0.8" />
        <circle cx="32" cy="32" r="27" stroke="currentColor" strokeWidth="0.5" opacity="0.6" />
        <path d="M32 1.5 l2 3 l-2 3 l-2 -3Z M32 56.5 l2 3 l-2 3 l-2 -3Z" fill="currentColor" />
      </svg>
      <span className="font-serif text-xl font-medium tracking-wide text-maroon">
        {a.charAt(0)}
        <span className="mx-0.5 text-sm text-gold-dark">&amp;</span>
        {b.charAt(0)}
      </span>
    </div>
  );
}
