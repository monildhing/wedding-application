import type { ReactNode } from "react";
import { CornerOrnament, Monogram, OrnamentDivider } from "@/components/brand/ornaments";
import { formatDateRange } from "@/lib/dates";

export function AuthShell({
  info,
  children,
  footer,
}: {
  info: { groom_name: string; bride_name: string; start_date: string | null; end_date: string | null; city: string | null } | null;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const groom = info?.groom_name ?? "";
  const bride = info?.bride_name ?? "";
  return (
    <main className="paper relative flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="relative w-full max-w-md animate-fade-up">
        <div className="invitation-frame relative overflow-hidden rounded-[28px] bg-cream px-6 pt-10 pb-8 shadow-[var(--shadow-lift)] sm:px-10">
          <CornerOrnament className="absolute top-2 left-2 size-20 opacity-80" />
          <CornerOrnament className="absolute top-2 right-2 size-20 rotate-90 opacity-80" />
          <div className="relative flex flex-col items-center text-center">
            {groom && bride && <Monogram a={groom} b={bride} />}
            <p className="eyebrow mt-5">The wedding of</p>
            <h1 className="display-names mt-2 text-[2.6rem] sm:text-5xl">
              {groom || "Our"} <span className="font-normal text-gold-dark italic">&amp;</span> {bride || "Wedding"}
            </h1>
            {info?.start_date && (
              <p className="mt-3 text-sm font-medium tracking-wide text-muted">
                {formatDateRange(info.start_date, info.end_date)}
                {info.city ? ` · ${info.city}` : ""}
              </p>
            )}
            <OrnamentDivider className="my-6" />
          </div>
          <div className="relative">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </div>
    </main>
  );
}
