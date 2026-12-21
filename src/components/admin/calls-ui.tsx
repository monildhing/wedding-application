import { TabLinks } from "@/components/ui/misc";
import { env } from "@/lib/env";

export function CallsTabs({ active }: { active: "calls" | "new" | "test" }) {
  return (
    <TabLinks
      active={active}
      tabs={[
        { key: "calls", label: "Calls", href: "/admin/calls" },
        { key: "new", label: "Start calls", href: "/admin/calls/new" },
        { key: "test", label: "Try the agent", href: "/admin/calls/test" },
      ]}
    />
  );
}

/** Whether calls can go out, and what's missing if not. */
export function CallingSetupBanner({ rsvpOpen }: { rsvpOpen: boolean }) {
  const c = env.calls;
  const { start, end } = c.hours;
  const missing = [
    !c.twilioConfigured && "Twilio voice (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VOICE_FROM)",
    !c.agentConfigured && "a Claude API key (ANTHROPIC_API_KEY, or run `ant auth login` on your own machine)",
  ].filter(Boolean);

  if (missing.length) {
    return (
      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold-50 px-4 py-3 text-sm">
        <span className="mt-1 size-2 shrink-0 rounded-full bg-chart-maybe" />
        <p>
          <b>Not connected yet.</b> To place calls, add {missing.join(" and ")} to the server&apos;s environment (see README → AI RSVP calls).
          {c.agentConfigured && (
            <>
              {" "}
              You can already try the agent in your browser under <i>Try the agent</i>.
            </>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border border-sage/40 bg-sage-light/60 px-4 py-3 text-sm">
      <span className="mt-1 size-2 shrink-0 rounded-full bg-chart-yes" />
      <p>
        <b>Calling is connected.</b> Calls go out {start === 0 && end === 24 ? "at any hour" : `between ${start}:00 and ${end}:00 (wedding time)`},{" "}
        {c.maxConcurrent} at a time, and each family is tried up to {c.maxAttempts} {c.maxAttempts === 1 ? "time" : "times"} if nobody answers.{" "}
        {!rsvpOpen && <b className="text-burgundy">RSVPs are closed in Wedding Settings, so no calls are placed until you open them.</b>}
      </p>
    </div>
  );
}
