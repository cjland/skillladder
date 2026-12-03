"use client";

import { useActionState } from "react";
import { sendTestEmail, type TestEmailState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";
import { Notice, buttonClass, inputClass } from "@/components/form";

export function TestEmailForm({ defaultTo }: { defaultTo: string }) {
  const [state, action, pending] = useActionState(sendTestEmail, {} as TestEmailState);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="to" className="block text-sm font-medium text-slate-700">
            Send a test email to
          </label>
          <input id="to" name="to" type="email" defaultValue={defaultTo} className={inputClass} required />
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Sending…" : "Send test email"}
        </button>
      </div>
      {state.fieldError ? <p className="text-sm text-red-600">{state.fieldError}</p> : null}
      {state.ok ? <Notice tone="success">{state.message}</Notice> : null}
      {!state.ok && state.message ? <Notice tone="warn">{state.message}</Notice> : null}
      {state.error ? <ErrorPanel info={state.error} title="Email failed" /> : null}
    </form>
  );
}
