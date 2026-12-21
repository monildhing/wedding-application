import type { Metadata } from "next";
import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { CheckCircle2, CircleDashed, KeyRound, Link2, MessageCircle, PhoneOutgoing, Smartphone, Timer } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, Field, FormSection, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { relativeTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { otpProviderConfigured } from "@/lib/otp";
import { formatPhone } from "@/lib/phone";
import type { WeddingSettings } from "@/lib/types";
import { changeMyPassword, saveSettings } from "./actions";
import { Team } from "./team";

export const metadata: Metadata = { title: "Wedding settings" };

const TABS = ["wedding", "team", "integrations"] as const;

export default async function SettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "wedding";
  const { user, admin } = await requireAdmin();
  const [settings, admins] = await Promise.all([
    getSettings(),
    (await db()).admins
      .find({}, { projection: { _id: 0, user_id: 1, full_name: 1, email: 1, phone: 1, role: 1, created_at: 1 } })
      .sort({ role: -1, created_at: 1 })
      .toArray(),
  ]);

  return (
    <>
      <PageHeader
        title="Wedding settings"
        description={`Last updated ${relativeTime(settings.updated_at)}.`}
      />
      <TabLinks
        active={tab}
        tabs={[
          { key: "wedding", label: "Wedding & invitation", href: "/admin/settings" },
          { key: "team", label: "Organisers", href: "/admin/settings?tab=team", count: admins.length },
          { key: "integrations", label: "Integrations", href: "/admin/settings?tab=integrations" },
        ]}
      />
      {tab === "wedding" && <WeddingForm s={settings} />}
      {tab === "team" && (
        <div className="grid gap-8">
          <Team
            admins={admins}
            me={user.id}
            myRole={admin.role}
            phoneDisplay={Object.fromEntries(admins.filter((a) => a.phone).map((a) => [a.phone, formatPhone(a.phone)]))}
          />
          {user.email && (
            <Card>
              <CardHeader icon={<KeyRound />} title="Your password" description={`Signed in as ${user.email}`} />
              <CardBody>
                <ActionForm action={changeMyPassword} resetOnSuccess className="grid max-w-xl gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="New password" name="password">
                    <Input name="password" type="password" autoComplete="new-password" minLength={10} required />
                  </Field>
                  <Field label="Confirm" name="confirm">
                    <Input name="confirm" type="password" autoComplete="new-password" minLength={10} required />
                  </Field>
                  <SubmitButton variant="secondary">Change</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
        </div>
      )}
      {tab === "integrations" && <Integrations />}
    </>
  );
}

function WeddingForm({ s }: { s: WeddingSettings }) {
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes(s.timezone)) zones.unshift(s.timezone);
  const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
  const countries = getCountries()
    .map((c) => ({ value: c, label: `${regionNames.of(c) ?? c} (+${getCountryCallingCode(c)})` }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <ActionForm action={saveSettings} className="card relative">
      <div className="grid gap-10 px-5 py-6 sm:px-8 sm:py-8">
        <FormSection title="The couple" description="Names as they appear on the invitation.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Groom's name" name="groom_name" required>
              <Input name="groom_name" defaultValue={s.groom_name} required />
            </Field>
            <Field label="Bride's name" name="bride_name" required>
              <Input name="bride_name" defaultValue={s.bride_name} required />
            </Field>
            <Field label="Groom's full name" name="groom_full_name">
              <Input name="groom_full_name" defaultValue={s.groom_full_name ?? ""} />
            </Field>
            <Field label="Bride's full name" name="bride_full_name">
              <Input name="bride_full_name" defaultValue={s.bride_full_name ?? ""} />
            </Field>
            <Field label="Groom's parents" name="groom_parents" hint="e.g. Son of Mr & Mrs …">
              <Input name="groom_parents" defaultValue={s.groom_parents ?? ""} />
            </Field>
            <Field label="Bride's parents" name="bride_parents" hint="e.g. Daughter of Mr & Mrs …">
              <Input name="bride_parents" defaultValue={s.bride_parents ?? ""} />
            </Field>
          </div>
          <Field label="Hashtag" name="hashtag">
            <Input name="hashtag" defaultValue={s.hashtag ?? ""} placeholder="#MonilWedsSteffi" className="sm:max-w-xs" />
          </Field>
        </FormSection>

        <hr className="border-line" />
        <FormSection title="Dates & venue" description="Event times are shown in the wedding's time zone, wherever guests are.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="First day" name="start_date">
              <Input name="start_date" type="date" defaultValue={s.start_date ?? ""} />
            </Field>
            <Field label="Last day" name="end_date">
              <Input name="end_date" type="date" defaultValue={s.end_date ?? ""} />
            </Field>
            <Field label="RSVP by" name="rsvp_deadline">
              <Input name="rsvp_deadline" type="date" defaultValue={s.rsvp_deadline ?? ""} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Venue" name="venue_name">
              <Input name="venue_name" defaultValue={s.venue_name ?? ""} />
            </Field>
            <Field label="City" name="city">
              <Input name="city" defaultValue={s.city ?? ""} />
            </Field>
          </div>
          <Field label="Venue address" name="venue_address">
            <Textarea name="venue_address" rows={2} defaultValue={s.venue_address ?? ""} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Google Maps link" name="venue_map_url">
              <Input name="venue_map_url" type="url" defaultValue={s.venue_map_url ?? ""} placeholder="https://maps.app.goo.gl/…" />
            </Field>
            <Field label="Time zone" name="timezone">
              <Select name="timezone" defaultValue={s.timezone} options={zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))} />
            </Field>
          </div>
        </FormSection>

        <hr className="border-line" />
        <FormSection title="Invitation" description="The words guests read when they open their invitation.">
          <Field label="Welcome title" name="welcome_title">
            <Input name="welcome_title" defaultValue={s.welcome_title ?? ""} placeholder="Together with our families" />
          </Field>
          <Field label="Welcome message" name="welcome_message">
            <Textarea name="welcome_message" rows={4} defaultValue={s.welcome_message ?? ""} />
          </Field>
          <Field label="Quote or blessing" name="invitation_quote" hint="Shown between ornaments on the invitation.">
            <Textarea name="invitation_quote" rows={2} defaultValue={s.invitation_quote ?? ""} />
          </Field>
        </FormSection>

        <hr className="border-line" />
        <FormSection title="Guest portal" description="What guests can do from their invitation.">
          <div className="grid gap-4 rounded-2xl border border-line bg-ivory/60 p-4">
            <Switch name="rsvp_open" defaultChecked={s.rsvp_open} label="Accept RSVPs" description="Turn off to lock responses after the deadline." />
            <Switch name="travel_edits_open" defaultChecked={s.travel_edits_open} label="Guests can edit travel plans" description="Turn off once pickups are finalised." />
            <Switch name="show_room_numbers" defaultChecked={s.show_room_numbers} label="Show room numbers to guests" description="Otherwise guests see only their hotel." />
          </div>
          <Field label="Arrival points" name="arrival_points" hint="One per line. Guests pick from these when sharing their arrival.">
            <Textarea name="arrival_points" rows={5} defaultValue={s.arrival_points.join("\n")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Helpline name" name="support_name" hint="Who guests call for help">
              <Input name="support_name" defaultValue={s.support_name ?? ""} />
            </Field>
            <Field label="Helpline number" name="support_phone">
              <Input name="support_phone" type="tel" defaultValue={s.support_phone ? formatPhone(s.support_phone) : ""} placeholder="+91 98…" />
            </Field>
            <Field label="Default country for phone numbers" name="default_country">
              <Select name="default_country" defaultValue={s.default_country} options={countries} />
            </Field>
            <Field label="Invitation links last" name="magic_link_ttl_days" hint="Days before a personal link expires">
              <Input name="magic_link_ttl_days" type="number" min={1} max={365} defaultValue={s.magic_link_ttl_days} />
            </Field>
          </div>
        </FormSection>

        <hr className="border-line" />
        <FormSection title="Planning targets" description="Used for progress on the dashboard.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Expected guests" name="expected_guests">
              <Input name="expected_guests" type="number" min={0} defaultValue={s.expected_guests ?? ""} />
            </Field>
            <Field label="Rooms blocked" name="expected_rooms">
              <Input name="expected_rooms" type="number" min={0} defaultValue={s.expected_rooms ?? ""} />
            </Field>
          </div>
        </FormSection>
      </div>
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] flex items-center justify-end gap-3 rounded-b-[inherit] border-t border-line bg-cream/95 px-5 py-3 backdrop-blur sm:px-8 lg:bottom-0">
        <p className="mr-auto hidden text-sm text-muted sm:block">Changes appear on every guest&apos;s invitation straight away.</p>
        <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
      </div>
    </ActionForm>
  );
}

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${ok ? "text-sage-dark" : "text-gold-dark"}`}>
      {ok ? <CheckCircle2 className="size-4" /> : <CircleDashed className="size-4" />}
      {children}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[220px_1fr] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-[15px] break-words">{children}</dd>
    </div>
  );
}

function Integrations() {
  const wa = env.whatsapp;
  const site = env.siteUrl;
  const code = (s: string) => <code className="rounded bg-ivory px-1.5 py-0.5 text-[13px]">{s}</code>;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader icon={<MessageCircle />} title="WhatsApp Cloud API" description="Sends invitations and reminders automatically." />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Status">
              <Status ok={wa.configured}>{wa.configured ? "Connected" : "Not set up — messages are sent by hand from your phone"}</Status>
            </Row>
            <Row label="Phone number ID">{wa.phoneNumberId ? code(`…${wa.phoneNumberId.slice(-4)}`) : "—"}</Row>
            <Row label="Graph API version">{code(wa.apiVersion)}</Row>
            <Row label="Webhook URL">{code(`${site}/api/whatsapp/webhook`)}</Row>
            <Row label="Webhook security">
              <Status ok={Boolean(wa.verifyToken && wa.appSecret)}>{wa.verifyToken && wa.appSecret ? "Verify token and app secret set" : "Set WHATSAPP_VERIFY_TOKEN and WHATSAPP_APP_SECRET"}</Status>
            </Row>
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader icon={<Smartphone />} title="Sign-in codes" description="One-time codes for guests and organisers who sign in with their mobile." />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Channel">{env.otpChannel === "whatsapp" ? "WhatsApp" : "SMS"}</Row>
            <Row label="Provider">
              <Status ok={otpProviderConfigured()}>
                {otpProviderConfigured()
                  ? env.otpChannel === "whatsapp"
                    ? `WhatsApp template ${env.whatsapp.otpTemplate}`
                    : "Twilio"
                  : env.otpChannel === "whatsapp"
                    ? "Set WHATSAPP_OTP_TEMPLATE and the WhatsApp Cloud API keys"
                    : "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM"}
              </Status>
            </Row>
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader icon={<PhoneOutgoing />} title="AI RSVP calls" description="An AI agent phones guests and records their RSVP." />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Twilio voice">
              <Status ok={env.calls.twilioConfigured}>
                {env.calls.twilioConfigured ? `Calling from ${env.calls.from}` : "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VOICE_FROM"}
              </Status>
            </Row>
            <Row label="Claude">
              <Status ok={env.calls.agentConfigured}>{env.calls.agentConfigured ? `Model ${env.calls.model}` : "Set ANTHROPIC_API_KEY (or run ant auth login locally)"}</Status>
            </Row>
            <Row label="Calling hours">
              {env.calls.hours.start}:00–{env.calls.hours.end}:00, {env.calls.maxConcurrent} at a time, up to {env.calls.maxAttempts} attempts
            </Row>
            <Row label="Webhooks">{code(`${env.calls.publicUrl}/api/calls/twilio/…`)}</Row>
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader icon={<Timer />} title="Scheduled sending" description="Sends scheduled campaigns and retries failed messages." />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Cron secret">
              <Status ok={Boolean(env.cronSecret)}>{env.cronSecret ? "Set" : "Set CRON_SECRET to enable"}</Status>
            </Row>
            <Row label="Endpoint">{code(`${site}/api/cron/messages`)}</Row>
            <Row label="Schedule">Every 10 minutes (see vercel.json). Also dials queued AI calls.</Row>
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader icon={<Link2 />} title="Invitation links" description="The address used in every personal link." />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Site address">{code(site)}</Row>
            <Row label="Secure address">
              <Status ok={site.startsWith("https://")}>{site.startsWith("https://") ? "HTTPS" : "Use an https:// address in production"}</Status>
            </Row>
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}
