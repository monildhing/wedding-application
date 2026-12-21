import type { Metadata } from "next";
import { EyeOff, MessageCircle, Phone, PhoneCall, Siren } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { CONTACT_CATEGORY_LABELS } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import { ContactFormButton, DeleteContactButton } from "./contact-form";

export const metadata: Metadata = { title: "Important Contacts" };

export default async function ContactsAdminPage() {
  await requireAdmin();
  const d = await db();
  const [contacts, hotels, events] = await Promise.all([
    d.contacts.find({}, { projection: { _id: 0 } }).sort({ is_emergency: -1, sort_order: 1, name: 1 }).toArray(),
    d.hotels.find({}, { projection: { _id: 0, id: 1, name: 1 } }).sort({ sort_order: 1, name: 1 }).toArray(),
    d.events.find({}, { projection: { _id: 0, id: 1, name: 1 } }).sort({ starts_at: 1 }).toArray(),
  ]);
  const hotelName = new Map(hotels.map((h) => [h.id, h.name]));
  const eventName = new Map(events.map((e) => [e.id, e.name]));

  return (
    <>
      <PageHeader
        title="Important Contacts"
        description="Coordinators, transport, hotel desks and emergency numbers shown to guests."
        actions={<ContactFormButton hotels={hotels} events={events} />}
      />
      {contacts.length === 0 ? (
        <Card>
          <EmptyState icon={<PhoneCall />} title="No contacts yet" description="Add the people guests should call for help." action={<ContactFormButton hotels={hotels} events={events} />} />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {contacts.map((c) => (
            <Card key={c.id} className={c.is_emergency ? "border-rose bg-rose-light/40" : undefined}>
              <div className="flex items-start gap-3 p-4">
                <Avatar name={c.name} tone={c.is_emergency ? "maroon" : "gold"} className="size-11" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-semibold">
                    {c.is_emergency && <Siren className="size-4 text-burgundy" />}
                    {c.name}
                  </p>
                  {c.role && <p className="text-sm text-muted">{c.role}</p>}
                  {c.phone && (
                    <p className="mt-1 flex items-center gap-1.5 text-sm">
                      <Phone className="size-3.5 text-gold-dark" /> {formatPhone(c.phone) || c.phone}
                      {c.has_whatsapp && <MessageCircle className="size-3.5 text-[#1f7a4d]" aria-label="On WhatsApp" />}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Badge tone="gold">{CONTACT_CATEGORY_LABELS[c.category]}</Badge>
                    {!c.visible_to_guests && (
                      <Badge>
                        <EyeOff className="size-3" /> Internal
                      </Badge>
                    )}
                    {c.hotel_id && <Badge tone="info">{hotelName.get(c.hotel_id)} guests</Badge>}
                    {c.event_id && <Badge tone="info">{eventName.get(c.event_id)} guests</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <ContactFormButton contact={c} hotels={hotels} events={events} />
                  <DeleteContactButton contact={c} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
