import type { ReactNode } from "react";
import { MapPin, MessageCircle, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { telLink, whatsappLink } from "@/lib/phone";
import { isSafeHttpUrl } from "@/lib/utils";

export function GuestPageTitle({ eyebrow, title, description }: { eyebrow?: string; title: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-6 animate-fade-up text-center">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="mt-1.5 font-serif text-[2.4rem] leading-tight font-semibold text-maroon">{title}</h1>
      {description && <p className="mx-auto mt-2 max-w-md text-[16px] leading-relaxed text-muted">{description}</p>}
    </div>
  );
}

export function GuestCard({ className, children, tone = "default" }: { className?: string; children: ReactNode; tone?: "default" | "maroon" | "sage" | "gold" | "rose" }) {
  return (
    <section
      className={cn(
        "animate-fade-up rounded-3xl border p-5 sm:p-6",
        tone === "default" && "border-line bg-cream shadow-[var(--shadow-card)]",
        tone === "maroon" && "border-maroon bg-maroon text-cream shadow-[var(--shadow-lift)]",
        tone === "sage" && "border-sage/30 bg-sage-light/70",
        tone === "gold" && "border-gold/40 bg-gold-50",
        tone === "rose" && "border-rose bg-rose-light",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3.5">
      <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-gold-50 text-gold-dark ring-1 ring-gold-light [&_svg]:size-[18px]">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold tracking-wider text-subtle uppercase">{label}</p>
        <div className="mt-0.5 text-[16px] leading-snug text-charcoal">{children}</div>
      </div>
    </div>
  );
}

const pill =
  "inline-flex h-12 grow basis-36 items-center justify-center gap-2 rounded-2xl px-4 whitespace-nowrap text-[15px] font-semibold transition-colors active:scale-[0.98] [&_svg]:size-[18px]";

export function MapButton({ url, label = "Directions" }: { url: string | null; label?: string }) {
  if (!isSafeHttpUrl(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={cn(pill, "border border-line-strong bg-white text-charcoal hover:border-gold")}>
      <MapPin /> {label}
    </a>
  );
}

export function CallButton({ phone, label = "Call" }: { phone: string | null; label?: string }) {
  if (!phone) return null;
  return (
    <a href={telLink(phone)} className={cn(pill, "bg-maroon text-cream hover:bg-maroon-dark")}>
      <Phone /> {label}
    </a>
  );
}

export function WhatsAppButton({ phone, label = "WhatsApp", text }: { phone: string | null; label?: string; text?: string }) {
  if (!phone || !phone.startsWith("+")) return null;
  return (
    <a href={whatsappLink(phone, text)} target="_blank" rel="noopener noreferrer" className={cn(pill, "bg-[#e7f3ec] text-[#1f6b45] hover:bg-[#d9ede1]")}>
      <MessageCircle /> {label}
    </a>
  );
}
