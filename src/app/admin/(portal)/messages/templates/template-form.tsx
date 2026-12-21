"use client";

import { useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch } from "@/components/ui/form";
import { TEMPLATE_PURPOSE_LABELS, options } from "@/lib/labels";
import type { MessageTemplate } from "@/lib/types";
import { deleteTemplate, saveTemplate } from "../actions";

export function TemplateFormButton({ template, placeholders }: { template?: MessageTemplate; placeholders: { key: string; description: string }[] }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(template?.body ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);

  const insert = (key: string) => {
    const el = ref.current;
    const token = `{{${key}}}`;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <>
      {template ? (
        <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setOpen(true)}>
          Edit
        </Button>
      ) : (
        <Button icon={<Plus />} onClick={() => setOpen(true)}>
          New template
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={template ? `Edit “${template.name}”` : "New template"} size="xl">
        <ActionForm action={saveTemplate} onSuccess={() => setOpen(false)} className="grid gap-5 lg:grid-cols-[1fr_260px]">
          {template && <input type="hidden" name="id" value={template.id} />}
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" name="name" required>
                <Input name="name" defaultValue={template?.name ?? ""} required />
              </Field>
              <Field label="Purpose" name="purpose">
                <Select name="purpose" defaultValue={template?.purpose ?? "custom"} options={options(TEMPLATE_PURPOSE_LABELS)} />
              </Field>
            </div>
            <Field label="Message" name="body" hint="WhatsApp formatting: *bold*, _italic_. Include {{invite_link}} so guests can open their invitation.">
              <textarea
                ref={ref}
                id="body"
                name="body"
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                className="w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 font-mono text-sm leading-relaxed outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
              />
            </Field>
            <details className="rounded-xl border border-line bg-ivory/60 p-4" open={Boolean(template?.wa_template_name)}>
              <summary className="cursor-pointer text-sm font-semibold">WhatsApp Cloud API template (for automatic sending)</summary>
              <p className="mt-2 text-sm text-muted">
                Meta requires pre-approved templates for messages that start a conversation. Create the template in WhatsApp Manager with numbered
                variables ({"{{1}}"}, {"{{2}}"}…), then list which placeholder fills each number, in order.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label="Meta template name" name="wa_template_name">
                  <Input name="wa_template_name" defaultValue={template?.wa_template_name ?? ""} placeholder="wedding_invitation" />
                </Field>
                <Field label="Language code" name="wa_language">
                  <Input name="wa_language" defaultValue={template?.wa_language ?? "en"} placeholder="en" />
                </Field>
                <Field label="Variables in order" name="wa_param_order" hint="e.g. guest_name, couple_names, invite_link">
                  <Input name="wa_param_order" defaultValue={(template?.wa_param_order ?? []).join(", ")} />
                </Field>
              </div>
            </details>
            <Switch name="is_active" defaultChecked={template?.is_active ?? true} label="Active" description="Inactive templates are hidden when composing" />
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Insert placeholder</p>
            <div className="flex flex-wrap gap-1.5 lg:flex-col">
              {placeholders.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => insert(p.key)}
                  title={p.description}
                  className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-left text-xs hover:border-gold"
                >
                  <code className="font-semibold text-maroon">{`{{${p.key}}}`}</code>
                  <span className="hidden text-muted lg:block">{p.description}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 lg:col-span-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save template</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteTemplateButton({ template }: { template: MessageTemplate }) {
  return (
    <ConfirmButton variant="ghost" size="sm" icon={<Trash2 />} title={`Delete “${template.name}”?`} confirmLabel="Delete" action={() => deleteTemplate(template.id)}>
      Delete
    </ConfirmButton>
  );
}
