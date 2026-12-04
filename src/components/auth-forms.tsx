"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  joinCohort,
  requestCode,
  verifyLoginCode,
  type CodeRequestState,
  type FormState,
} from "@/app/c/[slug]/auth-actions";
import { ErrorPanel } from "@/components/error-panel";
import { Field, Notice, buttonClass, inputClass } from "@/components/form";

/**
 * Sign in with an emailed code. `cohortSlug` is "" for the admin sign-in.
 * Step 1 asks for the email; step 2 asks for the 6-digit code.
 */
export function LoginForm({
  cohortSlug,
  signedOut,
  initialEmail,
}: {
  cohortSlug: string;
  signedOut?: boolean;
  initialEmail?: string;
}) {
  const [state, action, pending] = useActionState(requestCode, { step: "email" } as CodeRequestState);

  if (state.step === "code" && state.email) {
    return (
      <CodeStep
        cohortSlug={cohortSlug}
        email={state.email}
        notice={state.sentNotice}
        devCode={state.devCode}
        sendError={state.error}
      />
    );
  }

  const e = state.errors ?? {};
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      {signedOut && !state.errors && !state.message ? <Notice tone="success">You&apos;ve been signed out.</Notice> : null}

      <Field label="Email" name="email" error={e.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email ?? initialEmail}
          className={inputClass}
          required
          autoFocus
        />
      </Field>
      <p className="text-sm text-slate-600">We&apos;ll email you a 6-digit code. No password needed.</p>

      {state.noAccount ? (
        <Notice tone="warn">
          We couldn&apos;t find an account for that email. Check the spelling
          {cohortSlug ? (
            <>
              , or{" "}
              <Link href={`/c/${cohortSlug}`} className="font-semibold underline">
                create your profile
              </Link>
            </>
          ) : null}
          .
        </Notice>
      ) : null}
      {state.error ? <ErrorPanel info={state.error} title="We couldn't send your code" /> : null}
      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Sending…" : "Email me a code"}
        </button>
        {cohortSlug ? (
          <span className="text-sm text-slate-600">
            New here?{" "}
            <Link href={`/c/${cohortSlug}`} className="font-medium text-[var(--brand)] underline">
              Create your profile
            </Link>
          </span>
        ) : null}
      </div>
    </form>
  );
}

/** Enter the emailed code. Also used right after registration. */
export function CodeStep({
  cohortSlug,
  email,
  notice,
  devCode,
  sendError,
}: {
  cohortSlug: string;
  email: string;
  notice?: string;
  devCode?: string;
  sendError?: CodeRequestState["error"];
}) {
  const [state, action, pending] = useActionState(verifyLoginCode, { step: "code", email } as CodeRequestState);
  const [resent, resend, resending] = useActionState(requestCode, {} as CodeRequestState);
  const e = state.errors ?? {};
  const shownDevCode = resent.devCode ?? devCode;
  const loginHref = cohortSlug ? `/c/${cohortSlug}/login` : "/admin/login";

  return (
    <div className="space-y-5">
      {notice ? (
        <Notice tone="success">{resent.sentNotice ? `A new code is on its way. ${resent.sentNotice}` : notice}</Notice>
      ) : null}
      {sendError ? <ErrorPanel info={sendError} title="The email couldn't be sent" /> : null}
      {shownDevCode ? (
        <div className="rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">ERROR_MODE: the email wasn&apos;t sent, so here is the code:</p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-[0.3em]">{shownDevCode}</p>
        </div>
      ) : null}

      <form action={action} className="space-y-5">
        <input type="hidden" name="cohortSlug" value={cohortSlug} />
        <input type="hidden" name="email" value={email} />
        <Field label={`6-digit code sent to ${email}`} name="code" error={e.code}>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 \-]*"
            maxLength={9}
            placeholder="123456"
            className={inputClass + " font-mono text-2xl tracking-[0.3em]"}
            required
            autoFocus
          />
        </Field>
        {state.error ? <ErrorPanel info={state.error} title="We couldn't sign you in" /> : null}
        {state.message ? <Notice tone="warn">{state.message}</Notice> : null}
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Checking…" : "Sign in"}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <form action={resend}>
          <input type="hidden" name="cohortSlug" value={cohortSlug} />
          <input type="hidden" name="email" value={email} />
          <button type="submit" disabled={resending} className="font-medium text-[var(--brand)] underline disabled:opacity-60">
            {resending ? "Sending…" : "Send a new code"}
          </button>
        </form>
        <Link href={loginHref} className="font-medium text-slate-600 underline">
          Use a different email
        </Link>
      </div>
      {resent.message ? <Notice tone="warn">{resent.message}</Notice> : null}
      {resent.error ? <ErrorPanel info={resent.error} title="We couldn't send a new code" /> : null}
    </div>
  );
}

export function JoinForm({
  cohortSlug,
  jobFunctions,
  visibilityNotice,
  defaults,
  submitLabel = "Join this program",
}: {
  cohortSlug: string;
  jobFunctions: { id: string; name: string }[];
  visibilityNotice: string | null;
  defaults?: { jobFunctionId?: string | null; title?: string | null };
  submitLabel?: string;
}) {
  const [state, action, pending] = useActionState(joinCohort, {} as FormState);
  const e = state.errors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      <Field label="Job function" name="jobFunctionId" error={e.jobFunctionId}>
        <select
          id="jobFunctionId"
          name="jobFunctionId"
          className={inputClass}
          required
          defaultValue={v.jobFunctionId ?? defaults?.jobFunctionId ?? ""}
        >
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
        <input id="title" name="title" defaultValue={v.title ?? defaults?.title ?? ""} className={inputClass} />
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
          <ErrorPanel info={state.error} title="We couldn't save your profile" />
        </div>
      ) : null}
      {state.message ? (
        <div className="sm:col-span-2">
          <Notice tone="warn">{state.message}</Notice>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
