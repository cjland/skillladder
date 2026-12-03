"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  joinCohort,
  login,
  requestPasswordReset,
  resetPassword,
  type FormState,
} from "@/app/c/[slug]/auth-actions";
import { ErrorPanel } from "@/components/error-panel";
import { DevLinkNotice, Field, Notice, buttonClass, inputClass } from "@/components/form";

const empty: FormState = {};

/** `cohortSlug` is "" for the admin sign-in. */
export function LoginForm({ cohortSlug, signedOut }: { cohortSlug: string; signedOut?: boolean }) {
  const [state, action, pending] = useActionState(login, empty);
  const e = state.errors ?? {};
  const forgotHref = cohortSlug ? `/c/${cohortSlug}/forgot` : "/admin/forgot";

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      {signedOut && !state.errors && !state.message ? <Notice tone="success">You&apos;ve been signed out.</Notice> : null}

      <Field label="Email" name="email" error={e.email}>
        <input id="email" name="email" type="email" autoComplete="email" defaultValue={state.values?.email} className={inputClass} required />
      </Field>
      <Field label="Password" name="password" error={e.password}>
        <input id="password" name="password" type="password" autoComplete="current-password" className={inputClass} required />
      </Field>

      {state.error ? <ErrorPanel info={state.error} title="We couldn't sign you in" /> : null}
      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <Link href={forgotHref} className="text-sm font-medium text-[var(--brand)] underline">
          Forgot your password?
        </Link>
      </div>
      {cohortSlug ? (
        <p className="text-sm text-slate-600">
          New here?{" "}
          <Link href={`/c/${cohortSlug}`} className="font-medium text-[var(--brand)] underline">
            Create your profile
          </Link>
        </p>
      ) : null}
    </form>
  );
}

export function ForgotForm({ cohortSlug }: { cohortSlug: string }) {
  const [state, action, pending] = useActionState(requestPasswordReset, empty);
  const e = state.errors ?? {};
  const loginHref = cohortSlug ? `/c/${cohortSlug}/login` : "/admin/login";

  if (state.ok) {
    return (
      <div className="space-y-4">
        <Notice tone="success">{state.message}</Notice>
        {state.error ? <ErrorPanel info={state.error} title="The reset email couldn't be sent" /> : null}
        {state.devLink ? <DevLinkNotice href={state.devLink} label={state.devLink} /> : null}
        <Link href={loginHref} className="text-sm font-medium text-[var(--brand)] underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      <Field label="Email" name="email" error={e.email}>
        <input id="email" name="email" type="email" autoComplete="email" defaultValue={state.values?.email} className={inputClass} required />
      </Field>
      {state.error ? <ErrorPanel info={state.error} title="We couldn't send the reset link" /> : null}
      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Sending…" : "Send reset link"}
        </button>
        <Link href={loginHref} className="text-sm font-medium text-[var(--brand)] underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, empty);
  const e = state.errors ?? {};
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <Field label="New password (at least 8 characters)" name="password" error={e.password}>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} className={inputClass} required />
      </Field>
      <Field label="Confirm new password" name="confirm" error={e.confirm}>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} className={inputClass} required />
      </Field>
      {state.error ? <ErrorPanel info={state.error} title="We couldn't reset your password" /> : null}
      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Set new password"}
      </button>
    </form>
  );
}

export function JoinForm({
  cohortSlug,
  jobFunctions,
  visibilityNotice,
}: {
  cohortSlug: string;
  jobFunctions: { id: string; name: string }[];
  visibilityNotice: string | null;
}) {
  const [state, action, pending] = useActionState(joinCohort, empty);
  const e = state.errors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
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
        <input id="title" name="title" defaultValue={v.title} className={inputClass} />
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
          <ErrorPanel info={state.error} title="We couldn't add you to this program" />
        </div>
      ) : null}
      {state.message ? (
        <div className="sm:col-span-2">
          <Notice tone="warn">{state.message}</Notice>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Joining…" : "Join this program"}
        </button>
      </div>
    </form>
  );
}
