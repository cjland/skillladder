"use client";

import { useActionState } from "react";
import { addSuperAdmin, type AddAdminState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";
import { Field, Notice, buttonClass, inputClass } from "@/components/form";

export function AddAdminForm() {
  const [state, action, pending] = useActionState(addSuperAdmin, {} as AddAdminState);
  const e = state.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="First name" name="firstName" error={e.firstName}>
          <input id="firstName" name="firstName" className={inputClass} autoComplete="off" />
        </Field>
        <Field label="Last name" name="lastName" error={e.lastName}>
          <input id="lastName" name="lastName" className={inputClass} autoComplete="off" />
        </Field>
        <Field label="Email" name="email" error={e.email}>
          <input id="email" name="email" type="email" className={inputClass} autoComplete="off" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="sendEmail" defaultChecked className="h-4 w-4" />
        Email them a link to sign in
      </label>
      {state.error ? <ErrorPanel info={state.error} title="We couldn't add this Super Admin" /> : null}
      {state.message ? <Notice tone={state.ok ? "success" : "warn"}>{state.message}</Notice> : null}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Adding…" : "Add Super Admin"}
      </button>
    </form>
  );
}
