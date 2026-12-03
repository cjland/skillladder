"use client";

import { useActionState } from "react";
import { register, type RegisterState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";

const initialState: RegisterState = { ok: false };

const inputClass =
  "mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30";

function Field({
  label,
  name,
  error,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

export function RegisterForm({
  cohortSlug,
  jobFunctions,
  visibilityNotice,
}: {
  cohortSlug: string;
  jobFunctions: { id: string; name: string }[];
  visibilityNotice: string | null;
}) {
  const [state, formAction, pending] = useActionState(register, initialState);
  const e = state.errors ?? {};
  const v = state.values ?? {};

  if (state.ok) {
    return (
      <div className="rounded-lg bg-green-50 p-4 text-green-800" role="status">
        {state.message}
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />

      <Field label="First name" name="firstName" error={e.firstName}>
        <input id="firstName" name="firstName" defaultValue={v.firstName} autoComplete="given-name" className={inputClass} required />
      </Field>
      <Field label="Last name" name="lastName" error={e.lastName}>
        <input id="lastName" name="lastName" defaultValue={v.lastName} autoComplete="family-name" className={inputClass} required />
      </Field>

      <div className="sm:col-span-2">
        <Field label="Email" name="email" error={e.email}>
          <input id="email" name="email" defaultValue={v.email} type="email" autoComplete="email" className={inputClass} required />
        </Field>
      </div>

      <div className="sm:col-span-2">
        <Field label="Password (at least 8 characters)" name="password" error={e.password}>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            className={inputClass}
            required
          />
        </Field>
      </div>

      <Field label="Job function" name="jobFunctionId" error={e.jobFunctionId}>
        <select id="jobFunctionId" name="jobFunctionId" className={inputClass} required defaultValue={v.jobFunctionId ?? ""}>
          <option value="" disabled>
            Choose one…
          </option>
          {jobFunctions.map((j) => (
            <option key={j.id} value={j.id}>
              {j.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Job title" name="title" error={e.title}>
        <input id="title" name="title" defaultValue={v.title} autoComplete="organization-title" className={inputClass} />
      </Field>

      <div className="sm:col-span-2">
        <label className="flex items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" name="consent" className="mt-1 h-4 w-4" required />
          <span>
            {visibilityNotice ??
              "Your organization's program administrators will be able to see your results and progress."}
          </span>
        </label>
        {e.consent ? <p className="mt-1 text-sm text-red-600">{e.consent}</p> : null}
      </div>

      {state.error ? (
        <div className="sm:col-span-2">
          <ErrorPanel info={state.error} title="We couldn't create your profile" />
        </div>
      ) : null}

      {state.message ? (
        <p className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800" role="alert">
          {state.message}
        </p>
      ) : null}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-[var(--brand)] px-4 py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Creating profile…" : "Create profile"}
        </button>
      </div>
    </form>
  );
}
