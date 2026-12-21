import type { Metadata } from "next";
import { Clock, Siren } from "lucide-react";
import { CallButton, GuestCard, GuestPageTitle, WhatsAppButton } from "@/components/guest/ui";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { getGuestContacts, getGuestPortal } from "@/lib/guest-data";
import { CONTACT_CATEGORY_LABELS } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import type { Contact } from "@/lib/types";

export const metadata: Metadata = { title: "Contacts" };

function ContactCard({ c, emergency }: { c: Contact; emergency?: boolean }) {
  return (
    <GuestCard tone={emergency ? "rose" : "default"} className="p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <Avatar name={c.name} tone={emergency ? "maroon" : "gold"} className="size-12 text-lg" />
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-xl leading-tight font-semibold text-maroon">{c.name}</h3>
          {c.role && <p className="text-[15px] text-muted">{c.role}</p>}
          {c.phone && <p className="mt-0.5 text-[15px] font-medium text-charcoal">{formatPhone(c.phone) || c.phone}</p>}
          {c.available_hours && (
            <p className="mt-1 flex items-center gap-1 text-[13px] text-muted">
              <Clock className="size-3.5" /> {c.available_hours}
            </p>
          )}
        </div>
      </div>
      {c.phone && (
        <div className="mt-4 flex flex-wrap gap-2">
          <CallButton phone={c.phone} />
          {c.has_whatsapp && <WhatsAppButton phone={c.phone} />}
        </div>
      )}
    </GuestCard>
  );
}

export default async function ContactsPage() {
  const contacts = await getGuestContacts(await getGuestPortal());
  const emergency = contacts.filter((c) => c.is_emergency);
  const others = contacts.filter((c) => !c.is_emergency);

  const groups = new Map<string, Contact[]>();
  for (const c of others) groups.set(c.category, [...(groups.get(c.category) ?? []), c]);

  return (
    <>
      <GuestPageTitle eyebrow="We're here for you" title="Contacts" description="Tap to call or message — someone from the family is always a call away." />
      {contacts.length === 0 && (
        <GuestCard>
          <EmptyState title="Contacts coming soon" description="Our hospitality team's numbers will appear here." />
        </GuestCard>
      )}

      {emergency.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 font-serif text-2xl font-semibold text-burgundy">
            <Siren className="size-5" /> Emergency
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {emergency.map((c) => (
              <ContactCard key={c.id} c={c} emergency />
            ))}
          </div>
        </section>
      )}

      {[...groups.entries()].map(([category, list]) => (
        <section key={category} className="mb-8">
          <h2 className="mb-3 font-serif text-2xl font-semibold text-maroon">{CONTACT_CATEGORY_LABELS[category as Contact["category"]]}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((c) => (
              <ContactCard key={c.id} c={c} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
