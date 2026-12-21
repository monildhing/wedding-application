"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** Submits the token by POST once JavaScript runs (crawlers never do). */
export function AutoContinue({ token }: { token: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSubmitting(true);
      formRef.current?.requestSubmit();
    }, 600);
    return () => clearTimeout(t);
  }, []);

  return (
    <form ref={formRef} method="post" action="/auth/magic" onSubmit={() => setSubmitting(true)} className="flex flex-col items-center gap-3">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" size="lg" loading={submitting} className="w-full">
        {submitting ? "Opening your invitation…" : "Open my invitation"}
      </Button>
    </form>
  );
}
