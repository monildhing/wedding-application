import { TabLinks } from "@/components/ui/misc";

export function MessagesTabs({ active }: { active: "campaigns" | "templates" | "log" }) {
  return (
    <TabLinks
      active={active}
      tabs={[
        { key: "campaigns", label: "Campaigns", href: "/admin/messages" },
        { key: "templates", label: "Templates", href: "/admin/messages/templates" },
        { key: "log", label: "Message log", href: "/admin/messages/log" },
      ]}
    />
  );
}

export function WhatsAppStatus({ configured }: { configured: boolean }) {
  return configured ? (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border border-sage/40 bg-sage-light/60 px-4 py-3 text-sm">
      <span className="mt-1 size-2 shrink-0 rounded-full bg-chart-yes" />
      <p>
        <b>WhatsApp Cloud API connected.</b> Messages can be sent automatically and on a schedule. Business-initiated messages need a Meta-approved template
        (set its name on the template).
      </p>
    </div>
  ) : (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold-50 px-4 py-3 text-sm">
      <span className="mt-1 size-2 shrink-0 rounded-full bg-chart-maybe" />
      <p>
        <b>Sending from your phone.</b> Each message opens WhatsApp with the text and the guest&apos;s personal link ready — just tap send. Connect the WhatsApp
        Cloud API (see README) to send automatically and schedule reminders.
      </p>
    </div>
  );
}
