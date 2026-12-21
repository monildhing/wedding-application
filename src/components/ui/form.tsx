"use client";

import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, ChevronDown } from "lucide-react";
import type { ActionResult } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { Button, type ButtonVariant, type ButtonSize } from "./button";
import { useToast } from "./toast";

type FormAction = (prev: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;

const FormErrorsContext = createContext<Record<string, string>>({});
const FormPendingContext = createContext(false);

/**
 * Form bound to a Server Action. Handles pending state, toasts and
 * per-field error messages (read by <Field name="...">).
 */
export function ActionForm({
  action,
  children,
  className,
  successToast = true,
  resetOnSuccess = false,
  onSuccess,
  ...props
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  successToast?: boolean;
  resetOnSuccess?: boolean;
  onSuccess?: (result: ActionResult<unknown>) => void;
} & Omit<ComponentProps<"form">, "action" | "onSubmit">) {
  const [state, formAction, pending] = useActionState(action, null);
  const [, startTransition] = useTransition();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const handleSuccess = useEffectEvent((result: ActionResult<unknown>) => onSuccess?.(result));

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (successToast && state.message) toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
      handleSuccess(state);
    } else {
      toast.error(state.error);
    }
  }, [state, toast, successToast, resetOnSuccess]);

  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};

  return (
    <FormErrorsContext.Provider value={fieldErrors}>
      <FormPendingContext.Provider value={pending}>
        <form
          ref={formRef}
          action={formAction}
          // Submitting through a transition (instead of the native form action) stops React from
          // clearing every field after the action, so a validation error never loses typed input.
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
            startTransition(() => formAction(data));
          }}
          className={className}
          {...props}
        >
          {children}
        </form>
      </FormPendingContext.Provider>
    </FormErrorsContext.Provider>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
  icon,
  pendingLabel,
  ...props
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  icon?: ReactNode;
  pendingLabel?: string;
} & Omit<ComponentProps<"button">, "type">) {
  const status = useFormStatus();
  const pending = useContext(FormPendingContext) || status.pending;
  return (
    <Button type="submit" variant={variant} size={size} className={className} loading={pending} icon={icon} {...props}>
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

export function Field({
  label,
  name,
  hint,
  required,
  className,
  children,
  htmlFor,
}: {
  label?: ReactNode;
  name?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  const errors = useContext(FormErrorsContext);
  const error = name ? errors[name] : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)} data-invalid={error ? "" : undefined}>
      {label && (
        <label htmlFor={htmlFor ?? name} className="text-sm font-medium text-charcoal">
          {label}
          {required && <span className="ml-0.5 text-burgundy">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-center gap-1 text-[13px] text-danger">
          <AlertCircle className="size-3.5" /> {error}
        </p>
      ) : hint ? (
        <p className="text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

const control =
  "w-full rounded-xl border border-line-strong bg-white px-3.5 text-[15px] text-charcoal placeholder:text-subtle transition-[border,box-shadow] outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20 disabled:bg-ivory disabled:text-muted in-data-invalid:border-danger/60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input id={props.id ?? props.name} className={cn(control, "h-11", className)} {...props} />;
}

export function Textarea({ className, rows = 3, ...props }: ComponentProps<"textarea">) {
  return <textarea id={props.id ?? props.name} rows={rows} className={cn(control, "py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({
  className,
  options,
  placeholder,
  ...props
}: ComponentProps<"select"> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <div className="relative">
      <select id={props.id ?? props.name} className={cn(control, "h-11 appearance-none pr-10", className)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

export function Checkbox({ label, description, className, ...props }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={props.id ?? id} className={cn("flex cursor-pointer items-start gap-3", className)}>
      <input
        id={props.id ?? id}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 cursor-pointer rounded-md border-line-strong accent-maroon"
        {...props}
      />
      <span className="flex flex-col">
        <span className="text-[15px] font-medium text-charcoal">{label}</span>
        {description && <span className="text-[13px] text-muted">{description}</span>}
      </span>
    </label>
  );
}

/** Toggle switch built on a native checkbox (works without JS and submits "on"). */
export function Switch({ label, description, className, ...props }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={props.id ?? id} className={cn("flex cursor-pointer items-center justify-between gap-4", className)}>
      <span className="flex flex-col">
        <span className="text-[15px] font-medium text-charcoal">{label}</span>
        {description && <span className="text-[13px] text-muted">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input id={props.id ?? id} type="checkbox" className="peer sr-only" {...props} />
        <span className="h-6 w-11 rounded-full bg-line-strong transition-colors peer-checked:bg-maroon peer-focus-visible:ring-2 peer-focus-visible:ring-gold-dark peer-focus-visible:ring-offset-2" />
        <span className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function FormSection({ title, description, children, className }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-5 md:grid-cols-[220px_1fr] md:gap-8", className)}>
      <div>
        <h3 className="font-serif text-xl font-semibold text-maroon">{title}</h3>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="grid gap-4">{children}</div>
    </section>
  );
}
