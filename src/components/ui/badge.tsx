import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { CallOutcome, CallStatus, CampaignStatus, MessageStatus, RsvpStatus, TransferStatus } from "@/lib/types";
import {
  CALL_OUTCOME_LABELS,
  CALL_STATUS_LABELS,
  CAMPAIGN_STATUS_LABELS,
  MESSAGE_STATUS_LABELS,
  RSVP_LABELS,
  TRANSFER_STATUS_LABELS,
} from "@/lib/labels";

export type Tone = "neutral" | "maroon" | "gold" | "sage" | "rose" | "danger" | "info";

const tones: Record<Tone, string> = {
  neutral: "bg-ivory text-muted border-line",
  maroon: "bg-maroon-50 text-maroon border-rose",
  gold: "bg-gold-50 text-gold-dark border-gold-light",
  sage: "bg-sage-light text-sage-dark border-sage/30",
  rose: "bg-rose-light text-burgundy border-rose",
  danger: "bg-danger-light text-danger border-danger/20",
  info: "bg-info-light text-info border-info/15",
};

const dots: Record<Tone, string> = {
  neutral: "bg-subtle",
  maroon: "bg-maroon",
  gold: "bg-gold",
  sage: "bg-sage",
  rose: "bg-burgundy",
  danger: "bg-danger",
  info: "bg-info",
};

export function Badge({ tone = "neutral", dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", dots[tone])} />}
      {children}
    </span>
  );
}

export const RSVP_TONES: Record<RsvpStatus, Tone> = {
  attending: "sage",
  declined: "rose",
  maybe: "gold",
  pending: "neutral",
};

export function RsvpBadge({ status, className }: { status: RsvpStatus; className?: string }) {
  return (
    <Badge tone={RSVP_TONES[status]} dot className={className}>
      {RSVP_LABELS[status]}
    </Badge>
  );
}

const MESSAGE_TONES: Record<MessageStatus, Tone> = {
  queued: "neutral",
  sending: "info",
  sent: "gold",
  delivered: "sage",
  read: "sage",
  failed: "danger",
  skipped: "neutral",
};

export function MessageStatusBadge({ status, manual }: { status: MessageStatus; manual?: boolean }) {
  return (
    <Badge tone={MESSAGE_TONES[status]} dot>
      {manual && status === "queued" ? "To send" : MESSAGE_STATUS_LABELS[status]}
    </Badge>
  );
}

const CAMPAIGN_TONES: Record<CampaignStatus, Tone> = {
  draft: "neutral",
  scheduled: "info",
  processing: "gold",
  completed: "sage",
  cancelled: "neutral",
  failed: "danger",
};

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return (
    <Badge tone={CAMPAIGN_TONES[status]} dot>
      {CAMPAIGN_STATUS_LABELS[status]}
    </Badge>
  );
}

const TRANSFER_TONES: Record<TransferStatus, Tone> = {
  pending: "gold",
  arranged: "sage",
  completed: "neutral",
  not_required: "neutral",
};

export function TransferBadge({ status }: { status: TransferStatus }) {
  return (
    <Badge tone={TRANSFER_TONES[status]} dot>
      {TRANSFER_STATUS_LABELS[status]}
    </Badge>
  );
}

const CALL_TONES: Record<CallStatus, Tone> = {
  queued: "neutral",
  dialing: "info",
  ringing: "info",
  in_progress: "gold",
  completed: "sage",
  no_answer: "rose",
  busy: "rose",
  failed: "danger",
  cancelled: "neutral",
};

export function CallStatusBadge({ status }: { status: CallStatus }) {
  return (
    <Badge tone={CALL_TONES[status]} dot>
      {CALL_STATUS_LABELS[status]}
    </Badge>
  );
}

const OUTCOME_TONES: Record<CallOutcome, Tone> = {
  rsvp_recorded: "sage",
  callback_requested: "info",
  no_decision: "gold",
  wrong_number: "danger",
  do_not_call: "danger",
  no_response: "neutral",
  already_responded: "neutral",
  error: "danger",
};

export function CallOutcomeBadge({ outcome }: { outcome: CallOutcome }) {
  return <Badge tone={OUTCOME_TONES[outcome]}>{CALL_OUTCOME_LABELS[outcome]}</Badge>;
}
