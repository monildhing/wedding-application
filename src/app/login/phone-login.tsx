"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, MessageCircle, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestOtp, verifyOtp } from "./actions";

const COUNTRIES = [
  { code: "IN", dial: "+91", label: "India" },
  { code: "US", dial: "+1", label: "USA / Canada" },
  { code: "GB", dial: "+44", label: "United Kingdom" },
  { code: "AE", dial: "+971", label: "UAE" },
  { code: "AU", dial: "+61", label: "Australia" },
  { code: "SG", dial: "+65", label: "Singapore" },
  { code: "NZ", dial: "+64", label: "New Zealand" },
  { code: "DE", dial: "+49", label: "Germany" },
  { code: "KE", dial: "+254", label: "Kenya" },
];

export function PhoneLogin({ next, channel }: { next?: string; channel: "sms" | "whatsapp" }) {
  const [sendState, sendAction, sending] = useActionState(requestOtp, null);
  const [verifyState, verifyAction, verifying] = useActionState(verifyOtp, null);
  // "Change number" hides the code step for the send result that produced it.
  const [dismissed, setDismissed] = useState<typeof sendState>(null);
  // Controlled so the number survives an error (React resets uncontrolled fields after an action).
  const [country, setCountry] = useState("IN");
  const [number, setNumber] = useState("");
  const phone = sendState?.ok ? sendState.data?.phone : undefined;

  if (phone && dismissed !== sendState) {
    return (
      <form action={verifyAction} className="flex flex-col gap-5">
        <input type="hidden" name="phone" value={phone} />
        {next && <input type="hidden" name="next" value={next} />}
        <div className="text-center">
          <h2 className="font-serif text-2xl font-semibold text-maroon">Enter your code</h2>
          <p className="mt-1 text-[15px] text-muted">
            We sent a 6-digit code by {channel === "whatsapp" ? "WhatsApp" : "SMS"} to <span className="font-semibold text-charcoal">{phone}</span>
          </p>
        </div>
        <div>
          <label htmlFor="code" className="sr-only">
            6-digit code
          </label>
          <input
            autoFocus
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
            placeholder="••••••"
            className="h-16 w-full rounded-2xl border border-line-strong bg-white text-center font-mono text-3xl tracking-[0.5em] text-charcoal outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
          />
          {verifyState && !verifyState.ok && (
            <p className="mt-2 text-center text-sm text-danger" role="alert">
              {verifyState.error}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" loading={verifying} className="w-full">
          Open my invitation
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button type="button" onClick={() => setDismissed(sendState)} className="inline-flex items-center gap-1 font-medium text-muted hover:text-maroon">
            <ArrowLeft className="size-4" /> Change number
          </button>
          <button
            type="submit"
            formAction={sendAction}
            formNoValidate
            disabled={sending}
            className="font-semibold text-maroon hover:underline disabled:opacity-50"
          >
            {sending ? "Sending…" : "Resend code"}
          </button>
        </div>
      </form>
    );
  }

  // Guests on the list go straight in; only organisers get a code.
  const wantsAdmin = next?.startsWith("/admin") ?? false;
  return (
    <form action={sendAction} className="flex flex-col gap-5">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="text-center">
        <h2 className="font-serif text-2xl font-semibold text-maroon">Welcome</h2>
        <p className="mt-1 text-[15px] text-muted">
          {wantsAdmin ? "Enter your registered mobile number." : "Enter the mobile number your invitation was sent to."}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className="text-sm font-medium text-charcoal">
          Mobile number
        </label>
        <div className="flex h-14 overflow-hidden rounded-2xl border border-line-strong bg-white focus-within:border-gold-dark focus-within:ring-3 focus-within:ring-gold/20">
          <select
            name="country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="Country code"
            className="border-r border-line bg-ivory/60 pr-1 pl-3 text-[15px] font-semibold text-charcoal outline-none"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.dial} {c.code}
              </option>
            ))}
          </select>
          <input
            id="phone"
            name="phone"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            required
            placeholder="98765 43210"
            className="min-w-0 flex-1 bg-transparent px-4 text-lg tracking-wide text-charcoal outline-none placeholder:text-subtle"
          />
        </div>
        <p className="text-[13px] text-muted">Numbers with a different country code can be typed with “+”.</p>
        {sendState && !sendState.ok && (
          <p className="mt-1 rounded-xl bg-danger-light px-3 py-2 text-sm text-danger" role="alert">
            {sendState.error}
          </p>
        )}
      </div>
      {wantsAdmin ? (
        <Button type="submit" size="lg" loading={sending} className="w-full" icon={channel === "whatsapp" ? <MessageCircle /> : <Smartphone />}>
          Send me a code
        </Button>
      ) : (
        <Button type="submit" size="lg" loading={sending} className="w-full">
          Open my invitation
        </Button>
      )}
    </form>
  );
}
