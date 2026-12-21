import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { SIDE_LABELS, options } from "@/lib/labels";

export interface FamilyDefaults {
  name?: string;
  salutation?: string | null;
  side?: string;
  relationship?: string | null;
  city?: string | null;
  is_vip?: boolean;
  tags?: string[];
  internal_notes?: string | null;
}

export function FamilyFields({ defaults = {} }: { defaults?: FamilyDefaults }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Family / party name" name="name" required hint="Shown to the family, e.g. “Shah Family”">
        <Input name="name" defaultValue={defaults.name ?? ""} required placeholder="Shah Family" />
      </Field>
      <Field label="Invitation salutation" name="salutation" hint="Used in the invitation greeting">
        <Input name="salutation" defaultValue={defaults.salutation ?? ""} placeholder="Mr. & Mrs. Rajesh Shah and family" />
      </Field>
      <Field label="Side" name="side">
        <Select name="side" defaultValue={defaults.side ?? "both"} options={options(SIDE_LABELS)} />
      </Field>
      <Field label="Relationship" name="relationship">
        <Input name="relationship" defaultValue={defaults.relationship ?? ""} placeholder="Maternal uncle, college friends…" />
      </Field>
      <Field label="City" name="city">
        <Input name="city" defaultValue={defaults.city ?? ""} placeholder="Mumbai" />
      </Field>
      <Field label="Tags" name="tags" hint="Comma separated, e.g. elders, office">
        <Input name="tags" defaultValue={(defaults.tags ?? []).join(", ")} />
      </Field>
      <Field label="Internal notes" name="internal_notes" hint="Only visible to organisers" className="sm:col-span-2">
        <Textarea name="internal_notes" defaultValue={defaults.internal_notes ?? ""} rows={2} />
      </Field>
      <div className="rounded-xl bg-ivory p-3 sm:col-span-2">
        <Switch name="is_vip" defaultChecked={defaults.is_vip ?? false} label="VIP family" description="Highlighted for priority hospitality (never shown to guests)" />
      </div>
    </div>
  );
}
