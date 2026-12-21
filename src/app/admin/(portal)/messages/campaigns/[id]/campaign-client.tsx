"use client";

import { useState, useTransition } from "react";
import { MessageCircle, RotateCcw, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { cancelCampaign, openManualMessage, retryFailed, sendQueuedNow, setMessageStatus } from "../../actions";

export function ManualSendButton({ messageId, sent }: { messageId: string; sent: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(sent);
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant={done ? "secondary" : "whatsapp"}
      icon={<MessageCircle />}
      loading={pending}
      onClick={() => {
        // Open the tab synchronously (popup blockers), then point it at wa.me.
        const win = window.open("about:blank", "_blank");
        start(async () => {
          const r = await openManualMessage(messageId);
          if (r.ok && r.data) {
            if (win) {
              win.opener = null;
              win.location.href = r.data.url;
            } else window.location.href = r.data.url;
            setDone(true);
          } else {
            win?.close();
            if (!r.ok) toast.error(r.error);
          }
        });
      }}
    >
      {done ? "Send again" : "Open WhatsApp"}
    </Button>
  );
}

export function MessageStatusButton({ messageId, to }: { messageId: string; to: "skipped" | "queued" }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={to === "skipped" ? <SkipForward /> : <RotateCcw />}
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await setMessageStatus(messageId, to);
          if (r.ok) toast.success(r.message ?? "Updated");
          else toast.error(r.error);
        })
      }
    >
      {to === "skipped" ? "Skip" : "Retry"}
    </Button>
  );
}

export function CampaignActions({ id, status, failed, queuedApi }: { id: string; status: string; failed: number; queuedApi: number }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? "Done");
      else toast.error(r.error ?? "Failed");
    });
  return (
    <>
      {queuedApi > 0 && status === "processing" && (
        <Button variant="secondary" loading={pending} onClick={() => run(() => sendQueuedNow(id))}>
          Send queued now
        </Button>
      )}
      {failed > 0 && (
        <Button variant="secondary" icon={<RotateCcw />} loading={pending} onClick={() => run(() => retryFailed(id))}>
          Retry {failed} failed
        </Button>
      )}
      {(status === "scheduled" || status === "processing") && (
        <ConfirmButton variant="ghost" size="md" title="Cancel this campaign?" description="Messages not yet sent will be skipped." confirmLabel="Cancel campaign" action={() => cancelCampaign(id)}>
          Cancel
        </ConfirmButton>
      )}
    </>
  );
}
