"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { AudioLines, Bot, Keyboard, Mic, MicOff, Phone, RotateCcw, SendHorizontal, Sparkles, Square, Volume2 } from "lucide-react";
import { CallHeadcountAndTravel } from "@/components/admin/call-extras";
import { CallOutcomeBadge, RsvpBadge } from "@/components/ui/badge";
import { Button, Spinner } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { CALL_LANGUAGE_LABELS, DIETARY_LABELS, options } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { placeTestCall, sendTestReply, startTestConversation, type SimulatorState } from "../actions";
import { BrowserVoice, pickVoice, voiceSupported } from "./browser-voice";

type AnswerBy = "talk" | "type";
const noSubscribe = () => () => {};

export function TryAgent({
  families,
  events,
  defaultPhone,
  phoneReady,
}: {
  families: { id: string; name: string }[];
  events: { id: string; name: string }[];
  defaultPhone: string;
  phoneReady: boolean;
}) {
  const [familyId, setFamilyId] = useState(families[0]?.id ?? "");
  const [language, setLanguage] = useState("hi-IN");
  const [notes, setNotes] = useState("");
  const [sim, setSim] = useState<SimulatorState | null>(null);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const listRef = useRef<HTMLOListElement>(null);
  const eventName = new Map(events.map((e) => [e.id, e.name]));

  // Talking: the browser reads the agent's words aloud and listens for the reply, like a phone call.
  // Assumed until the browser is checked after loading, so Chrome and Edge never flash "can only type".
  const canTalk = useSyncExternalStore(noSubscribe, voiceSupported, () => true);
  const [answerBy, setAnswerBy] = useState<AnswerBy>("talk");
  const talking = answerBy === "talk" && canTalk;
  const [voice] = useState(() => new BrowserVoice());
  const [phase, setPhase] = useState<"idle" | "speaking" | "listening">("idle");
  const [heard, setHeard] = useState("");
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const talkingRef = useRef(false); // read by the async voice flow, which outlives renders
  const flow = useRef(0); // bumped to cancel whatever the voice flow is doing

  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [sim?.turns.length, pending, phase, heard]);

  useEffect(() => () => voice.stop(), [voice]);

  const stopVoice = () => {
    flow.current++;
    voice.stop();
    setPhase("idle");
    setHeard("");
  };

  /** Speaks the agent's new words (turns from index `from`), then listens for the guest's answer. */
  const agentSpoke = async (next: SimulatorState, from: number) => {
    if (!talkingRef.current) return;
    const token = ++flow.current;
    const words = next.turns
      .slice(from)
      .filter((t) => t.role === "agent")
      .map((t) => t.text)
      .join(" ");
    if (words) {
      const v = await pickVoice(next.language);
      if (token !== flow.current) return;
      if (v) {
        setVoiceNote(`The agent speaks with your browser's ${v.name} voice. On the phone it sounds different.`);
        setPhase("speaking");
        await voice.speak(words, v);
        if (token !== flow.current) return;
      } else {
        setVoiceNote(`This browser has no ${CALL_LANGUAGE_LABELS[next.language]} voice, so read the agent's words on screen. Microsoft Edge has Hindi and Gujarati voices.`);
      }
    }
    if (next.ended) setPhase("idle");
    else await listen(next, token);
  };

  const listen = async (current: SimulatorState, token = ++flow.current) => {
    setPhase("listening");
    setHeard("");
    const result = await voice.listen(current.language, setHeard);
    if (token !== flow.current) return;
    setPhase("idle");
    setHeard("");
    if ("text" in result) reply(result.text, current);
    else if ("error" in result) toast.error(result.error);
  };

  const switchTo = (by: AnswerBy) => {
    setAnswerBy(by);
    talkingRef.current = by === "talk" && canTalk;
    if (!talkingRef.current) stopVoice();
    else if (sim && !sim.ended && !pending) void listen(sim);
  };

  const begin = () => {
    talkingRef.current = talking;
    start(async () => {
      const data = new FormData();
      data.set("family_id", familyId);
      data.set("language", language);
      data.set("agent_notes", notes);
      const r = await startTestConversation(data);
      if (r.ok && r.data) {
        setSim(r.data);
        void agentSpoke(r.data, 0);
      } else if (!r.ok) toast.error(r.error);
    });
  };

  const reply = (value: string, base: SimulatorState | null = sim) => {
    if (!base || base.ended) return;
    setText("");
    setSim({ ...base, turns: [...base.turns, value ? { role: "guest", text: value } : { role: "event", text: "No reply heard" }] });
    start(async () => {
      const r = await sendTestReply(base.id, value);
      if (r.ok && r.data) {
        setSim(r.data);
        void agentSpoke(r.data, base.turns.length);
      } else if (!r.ok) toast.error(r.error);
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card className="flex min-h-[560px] flex-col">
        <CardHeader
          title="Conversation"
          icon={<Bot />}
          description={
            !sim
              ? "Pick a family, then start. The agent's first words are its greeting."
              : talking
                ? "You are the guest. Answer out loud when the agent stops speaking, or type."
                : "You are the guest. Type what they would say."
          }
          action={
            sim && (
              <div className="flex gap-1">
                {canTalk && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={talking ? <Keyboard /> : <Mic />}
                    onClick={() => switchTo(talking ? "type" : "talk")}
                    title={talking ? "Stop the microphone and speakers, and type instead" : "Hear the agent and answer out loud"}
                  >
                    {talking ? "Type instead" : "Talk instead"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw />}
                  onClick={() => {
                    stopVoice();
                    setSim(null);
                  }}
                  disabled={pending}
                >
                  New test
                </Button>
              </div>
            )
          }
        />
        <CardBody className="flex flex-1 flex-col gap-4">
          {!sim ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Family to play" name="family_id">
                <Select name="family_id" value={familyId} onChange={(e) => setFamilyId(e.target.value)} options={families.map((f) => ({ value: f.id, label: f.name }))} />
              </Field>
              <Field label="Language" name="language">
                <Select name="language" value={language} onChange={(e) => setLanguage(e.target.value)} options={options(CALL_LANGUAGE_LABELS)} />
              </Field>
              <Field
                label="How you'll answer"
                name="answer_by"
                className="sm:col-span-2"
                hint={
                  canTalk
                    ? "Talk: the agent's words are read aloud and your microphone picks up your answer, like a phone call. Your browser will ask to use the microphone."
                    : "Talking needs Chrome or Edge. This browser can only type."
                }
              >
                <Select
                  name="answer_by"
                  value={talking ? "talk" : "type"}
                  onChange={(e) => setAnswerBy(e.target.value as AnswerBy)}
                  disabled={!canTalk}
                  options={[
                    { value: "talk", label: "Talk (microphone and speakers)" },
                    { value: "type", label: "Type" },
                  ]}
                />
              </Field>
              <Field label="Notes for the agent" name="agent_notes" className="sm:col-span-2" hint="Optional. Try the notes you plan to use for real calls.">
                <Textarea name="agent_notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1500} />
              </Field>
              <div className="sm:col-span-2">
                <Button icon={<Sparkles />} onClick={begin} loading={pending} disabled={!familyId}>
                  Start test conversation
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ol ref={listRef} className="flex max-h-[520px] flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
                {sim.turns.map((t, i) =>
                  t.role === "event" ? (
                    <li key={i} className="text-center text-xs text-subtle">
                      {t.text}
                    </li>
                  ) : (
                    <li key={i} className={cn("flex", t.role === "guest" && "justify-end")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed",
                          t.role === "agent" ? "rounded-tl-sm bg-maroon-50" : "rounded-tr-sm bg-maroon text-cream",
                        )}
                      >
                        {t.text}
                      </div>
                    </li>
                  ),
                )}
                {pending && (
                  <li className="flex items-center gap-2 text-sm text-muted">
                    <Spinner className="text-gold-dark" /> The agent is replying…
                  </li>
                )}
                {phase === "speaking" && (
                  <li className="flex items-center gap-2 text-sm text-muted">
                    <Volume2 className="size-4 animate-pulse text-gold-dark" /> The agent is speaking…
                  </li>
                )}
                {phase === "listening" && (
                  <li className="flex justify-end">
                    <div className="flex max-w-[85%] items-center gap-2 rounded-2xl rounded-tr-sm border border-dashed border-maroon/40 px-3.5 py-2 text-[15px] text-maroon">
                      <AudioLines className="size-4 shrink-0 animate-pulse" />
                      {heard || "Listening… speak now"}
                    </div>
                  </li>
                )}
              </ol>
              {sim.ended ? (
                <p className="rounded-xl bg-ivory px-3 py-2 text-center text-sm text-muted">The agent hung up.</p>
              ) : (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!text.trim()) return;
                    stopVoice();
                    reply(text.trim());
                  }}
                >
                  {talking &&
                    (phase === "listening" ? (
                      <Button variant="subtle" icon={<Square />} onClick={stopVoice} title="Stop listening without answering">
                        <span className="sr-only">Stop listening</span>
                      </Button>
                    ) : phase === "speaking" ? (
                      <Button variant="subtle" icon={<Mic />} onClick={() => voice.stopSpeaking()} title="Interrupt the agent and answer now">
                        <span className="sr-only">Interrupt and answer</span>
                      </Button>
                    ) : (
                      <Button variant="primary" icon={<Mic />} onClick={() => void listen(sim)} disabled={pending} title="Answer out loud">
                        <span className="sr-only">Answer out loud</span>
                      </Button>
                    ))}
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={talking ? "Or type a reply" : "e.g. Haan ji, hum sab aayenge"}
                    autoFocus={!talking}
                    disabled={pending}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-white px-3.5 text-[15px] outline-none focus:border-gold-dark"
                  />
                  <Button
                    variant="ghost"
                    icon={<MicOff />}
                    onClick={() => {
                      stopVoice();
                      reply("");
                    }}
                    disabled={pending}
                    title="Stay silent"
                  >
                    <span className="sr-only sm:not-sr-only">Silence</span>
                  </Button>
                  <Button type="submit" icon={<SendHorizontal />} disabled={pending || !text.trim()}>
                    <span className="sr-only sm:not-sr-only">Say</span>
                  </Button>
                </form>
              )}
              {talking && voiceNote && <p className="text-xs text-subtle">{voiceNote}</p>}
            </>
          )}
        </CardBody>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="What it would save" description="Test only: nothing is written to the family." />
          <CardBody className="flex flex-col gap-3 text-sm">
            {!sim ? (
              <p className="text-muted">Answers the agent records appear here.</p>
            ) : (
              <>
                <p className="flex flex-wrap items-center gap-2">
                  Speaking {CALL_LANGUAGE_LABELS[sim.language]}
                  {sim.outcome && <CallOutcomeBadge outcome={sim.outcome} />}
                </p>
                {sim.responses.length === 0 && <p className="text-muted">No answers recorded yet.</p>}
                {sim.responses.map((r) => (
                  <div key={r.guest_id} className="rounded-xl border border-line px-3 py-2">
                    <p className="flex items-center justify-between gap-2 font-semibold">
                      {r.name} <RsvpBadge status={r.status} />
                    </p>
                    {r.status !== "declined" && (
                      <p className="text-muted">{r.event_ids ? r.event_ids.map((e) => eventName.get(e) ?? "a function").join(", ") || "No functions" : "All their functions"}</p>
                    )}
                    {(r.dietary_preference || r.dietary_notes || r.accessibility_needs) && (
                      <p className="text-muted">
                        {[r.dietary_preference && DIETARY_LABELS[r.dietary_preference], r.dietary_notes, r.accessibility_needs].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
                <CallHeadcountAndTravel partySize={sim.partySize} extraGuests={sim.extraGuests} travel={sim.travel} tz={sim.timezone} />
                {sim.callbackAt && <p>Call back booked for {new Date(sim.callbackAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>}
                {sim.summary && <p className="rounded-xl bg-ivory px-3 py-2">{sim.summary}</p>}
                {sim.error && <p className="rounded-xl bg-danger-light px-3 py-2 text-danger">{sim.error}</p>}
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Ring my phone" icon={<Phone />} description="Hear the real voice. Plays the family chosen on the left; nothing is saved." />
          <CardBody>
            {phoneReady ? (
              <ActionForm action={placeTestCall} className="flex flex-col gap-3">
                <input type="hidden" name="family_id" value={familyId} />
                <input type="hidden" name="language" value={language} />
                <input type="hidden" name="agent_notes" value={notes} />
                <Field label="Your mobile" name="phone">
                  <Input name="phone" type="tel" defaultValue={defaultPhone} placeholder="+91 98765 43210" required />
                </Field>
                <SubmitButton variant="secondary" icon={<Phone />} pendingLabel="Calling…">
                  Call me
                </SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">Connect Twilio and a Claude API key to place real calls (see the banner above).</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
