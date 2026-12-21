"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PhoneOutgoing, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions";
import { CALL_LANGUAGE_LABELS, options } from "@/lib/labels";
import { callAgain, callFamily, cancelCall, cancelQueuedCalls, dialQueuedNow } from "./actions";

/** Re-renders the page every few seconds while calls are live. */
export function AutoRefresh({ active, seconds = 5 }: { active: boolean; seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [active, seconds, router]);
  return null;
}

function ActionButton({
  run,
  children,
  icon,
  variant = "secondary",
}: {
  run: () => Promise<ActionResult<unknown>>;
  children: React.ReactNode;
  icon?: React.ReactNode;
  variant?: "secondary" | "ghost" | "primary";
}) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant={variant}
      icon={icon}
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await run();
          if (r.ok) toast.success(r.message ?? "Done");
          else toast.error(r.error);
          router.refresh();
        })
      }
    >
      {children}
    </Button>
  );
}

export function DialNowButton() {
  return (
    <ActionButton run={dialQueuedNow} icon={<PhoneOutgoing />}>
      Dial queued calls now
    </ActionButton>
  );
}

export function CancelQueuedButton({ batchId, count }: { batchId?: string; count: number }) {
  return (
    <ConfirmButton
      size="sm"
      icon={<X />}
      title={`Cancel ${count} queued ${count === 1 ? "call" : "calls"}?`}
      description="Calls already in progress carry on. You can start new calls at any time."
      confirmLabel="Cancel calls"
      action={() => cancelQueuedCalls(batchId)}
    >
      Cancel queued
    </ConfirmButton>
  );
}

export function CancelCallButton({ id }: { id: string }) {
  return (
    <ActionButton run={() => cancelCall(id)} variant="ghost" icon={<X />}>
      Cancel
    </ActionButton>
  );
}

export function CallAgainButton({ id }: { id: string }) {
  return (
    <ActionButton run={() => callAgain(id)} icon={<RotateCcw />}>
      Call again
    </ActionButton>
  );
}

export function LanguageSelect({ defaultValue = "hi-IN" }: { defaultValue?: string }) {
  return <Select name="language" defaultValue={defaultValue} options={options(CALL_LANGUAGE_LABELS)} />;
}

/** "Call with AI" on a family's page. */
export function CallFamilyButton({ familyId, familyName, disabledReason }: { familyId: string; familyName: string; disabledReason?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button variant="secondary" icon={<PhoneOutgoing />} onClick={() => setOpen(true)} title={disabledReason}>
        AI call
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Call ${familyName}`} description="An AI assistant phones the family's main contact and saves their RSVP.">
        {disabledReason ? (
          <p className="text-[15px] text-muted">{disabledReason}</p>
        ) : (
          <ActionForm
            action={callFamily}
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
            className="flex flex-col gap-4"
          >
            <input type="hidden" name="family_id" value={familyId} />
            <Field label="Language" name="language" hint="The agent switches if the guest prefers another language.">
              <LanguageSelect />
            </Field>
            <Field label="Notes for the agent" name="agent_notes" hint="Optional, e.g. “Ask for Nilesh bhai; speak slowly.”">
              <Textarea name="agent_notes" rows={2} maxLength={1500} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton icon={<PhoneOutgoing />}>Call now</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Dialog>
    </>
  );
}
