"use client";

import { useActionState } from "react";
import Link from "next/link";
import { register, type RegisterState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";
import { Field, Notice, buttonClass, inputClass } from "@/components/form";

const initialState: RegisterState = { ok: false };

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
  const accountExists = Boolean(e.email?.includes("already exists"));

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
        {accountExists ? (
          <p className="mt-1 text-sm">
            <Link href={`/c/${cohortSlug}/login`} className="font-medium text-[var(--brand)] underline">
              Sign in
            </Link>{" "}
            or{" "}
            <Link href={`/c/${cohortSlug}/forgot`} className="font-medium text-[var(--brand)] underline">
              reset your password
            </Link>
            .
          </p>
        ) : null}
      </div>

      <div className="sm:col-span-2">
        <Field label="Password (at least 8 characters)" name="password" error={e.password}>
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} className={inputClass} required />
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
        <div className="sm:col-span-2">
          <Notice tone="warn">{state.message}</Notice>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Creating profile…" : "Create profile"}
        </button>
        <span className="text-sm text-slate-600">
          Already have an account?{" "}
          <Link href={`/c/${cohortSlug}/login`} className="font-medium text-[var(--brand)] underline">
            Sign in
          </Link>
        </span>
      </div>
    </form>
  );
}
