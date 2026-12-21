import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { MessagesTabs } from "@/components/admin/messages-tabs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { TEMPLATE_PURPOSE_LABELS } from "@/lib/labels";
import { db } from "@/lib/db";
import { PLACEHOLDERS, displayBody } from "@/lib/messaging";
import { DeleteTemplateButton, TemplateFormButton } from "./template-form";

export const metadata: Metadata = { title: "Message templates" };

export default async function TemplatesPage() {
  await requireAdmin();
  const templates = await (await db()).templates.find({}, { projection: { _id: 0 } }).sort({ is_active: -1, created_at: 1 }).toArray();
  return (
    <>
      <PageHeader title="Invitations & Messages" description="Reusable WhatsApp messages with personalised placeholders." actions={<TemplateFormButton placeholders={PLACEHOLDERS} />} />
      <MessagesTabs active="templates" />
      {templates.length === 0 ? (
        <Card>
          <EmptyState title="No templates" action={<TemplateFormButton placeholders={PLACEHOLDERS} />} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <Card key={t.id} className={t.is_active ? "flex flex-col" : "flex flex-col opacity-60"}>
              <div className="flex items-start justify-between gap-2 px-5 pt-5">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-maroon">{t.name}</h2>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone="gold">{TEMPLATE_PURPOSE_LABELS[t.purpose]}</Badge>
                    {t.wa_template_name && (
                      <Badge tone="sage">
                        <CheckCircle2 className="size-3" /> Meta: {t.wa_template_name}
                      </Badge>
                    )}
                    {!t.is_active && <Badge>Archived</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex-1 px-5 py-4">
                <div className="line-clamp-[9] rounded-xl bg-[#d9fdd3] px-3 py-2 text-[13px] leading-relaxed whitespace-pre-line text-[#111b21]">{displayBody(t.body)}</div>
              </div>
              <div className="flex justify-end gap-1 border-t border-line px-3 py-2">
                <TemplateFormButton template={t} placeholders={PLACEHOLDERS} />
                <DeleteTemplateButton template={t} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
