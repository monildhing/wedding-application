"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, type ButtonVariant } from "./button";
import { useToast } from "./toast";
import type { ActionResult } from "@/lib/actions";

/**
 * Accessible modal built on the native <dialog> element.
 * Renders as a bottom sheet on small screens.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl border border-line bg-cream p-0 text-charcoal shadow-[var(--shadow-lift)] open:animate-sheet-up",
        "sm:m-auto sm:max-h-[86dvh] sm:rounded-2xl",
        size === "sm" && "sm:max-w-md",
        size === "md" && "sm:max-w-lg",
        size === "lg" && "sm:max-w-2xl",
        size === "xl" && "sm:max-w-4xl",
      )}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col sm:max-h-[86dvh]">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 pt-5 pb-4 sm:px-6">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-maroon">{title}</h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="-mr-2 rounded-lg p-2 text-muted hover:bg-ivory hover:text-charcoal" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
          {footer && <div className="safe-bottom flex flex-wrap justify-end gap-2 border-t border-line bg-ivory/60 px-5 py-4 sm:px-6">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** A button that asks for confirmation, then runs a server action. */
export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel = "Confirm",
  variant = "secondary",
  confirmVariant = "danger",
  size = "sm",
  icon,
  action,
  className,
  onDone,
}: {
  children: ReactNode;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  variant?: ButtonVariant;
  confirmVariant?: ButtonVariant;
  size?: "sm" | "md" | "icon";
  icon?: ReactNode;
  action: () => Promise<ActionResult<unknown>>;
  className?: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <>
      <Button variant={variant} size={size} icon={icon} className={className} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant={confirmVariant}
              loading={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await action();
                  if (result.ok) {
                    if (result.message) toast.success(result.message);
                    setOpen(false);
                    onDone?.();
                  } else {
                    toast.error(result.error);
                  }
                })
              }
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {description && <div className="text-[15px] leading-relaxed text-muted">{description}</div>}
      </Dialog>
    </>
  );
}
