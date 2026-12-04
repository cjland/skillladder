"use client";

import { useActionState, useState } from "react";
import { invitePeople, resendInvite, type InviteState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";
import { Field, Notice, buttonClass, inputClass } from "@/components/form";

const OUTCOME = {
  invited: { label: "INVITED", style: "bg-green-100 text-green-800" },
  added: { label: "ADDED", style: "bg-green-100 text-green-800" },
  email_failed: { label: "ADDED · EMAIL FAILED", style: "bg-amber-100 text-amber-800" },
  already: { label: "SKIPPED", style: "bg-slate-200 text-slate-700" },
  error: { label: "PROBLEM", style: "bg-red-100 text-red-800" },
} as const;

type CohortOption = {
  id: string;
  name: string;
  orgName: string;
  status: string;
  jobFunctions: { id: string; name: string }[];
};

export function InviteForm({ cohorts, defaultCohortId }: { cohorts: CohortOption[]; defaultCohortId?: string }) {
  const [state, action, pending] = useActionState(invitePeople, {} as InviteState);
  const [cohortId, setCohortId] = useState(defaultCohortId ?? cohorts[0]?.id ?? "");
  const [mode, setMode] = useState<"one" | "many">("one");
  const cohort = cohorts.find((c) => c.id === cohortId);
  const e = state.errors ?? {};

  if (!cohorts.length) {
    return <Notice tone="warn">There are no cohorts yet. Create one first (coming soon in the admin; for now via SQL).</Notice>;
  }

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Cohort" name="cohortId" error={e.cohortId}>
          <select id="cohortId" name="cohortId" className={inputClass} value={cohortId} onChange={(ev) => setCohortId(ev.target.value)}>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.orgName} — {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Role" name="role">
          <select id="role" name="role" className={inputClass} defaultValue="learner">
            <option value="learner">Learner</option>
            <option value="instructor">Instructor</option>
            <option value="org_admin">Organization admin</option>
          </select>
        </Field>
        <Field label="Job function (optional)" name="jobFunctionId" error={e.jobFunctionId}>
          <select key={cohortId} id="jobFunctionId" name="jobFunctionId" className={inputClass} defaultValue="">
            <option value="">They choose when they sign in</option>
            {cohort?.jobFunctions.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="inline-flex rounded-lg border border-slate-300 p-0.5 text-sm" role="tablist">
        {(["one", "many"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={"rounded-md px-3 py-1.5 font-medium " + (mode === m ? "bg-[var(--brand)] text-white" : "text-slate-700 hover:bg-slate-100")}
          >
            {m === "one" ? "Add one person" : "Paste a list"}
          </button>
        ))}
      </div>
      <input type="hidden" name="mode" value={mode} />

      {mode === "one" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" name="firstName" error={e.firstName}>
            <input id="firstName" name="firstName" className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Last name" name="lastName" error={e.lastName}>
            <input id="lastName" name="lastName" className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Email" name="email" error={e.email}>
            <input id="email" name="email" type="email" className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Job title (optional)" name="title">
            <input id="title" name="title" className={inputClass} autoComplete="off" />
          </Field>
        </div>
      ) : (
        <Field label="People — one per line: First, Last, email" name="people" error={e.people}>
          <textarea
            id="people"
            name="people"
            rows={8}
            className={inputClass + " font-mono text-sm"}
            placeholder={"Ana, Lopez, ana@example.org\nBen Smith <ben@example.org>\n(You can paste three columns straight from Excel.)"}
          />
        </Field>
      )}

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="sendEmail" defaultChecked className="h-4 w-4" />
        Email an invitation now (with a link to sign in with an emailed code)
      </label>

      {state.error ? <ErrorPanel info={state.error} title="We couldn't add these people" /> : null}
      {state.message ? (
        <Notice tone={state.results?.some((r) => r.outcome === "error" || r.outcome === "email_failed") ? "warn" : "success"}>
          {state.message}
        </Notice>
      ) : null}
      {state.results?.length ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
          {state.results.map((r, i) => (
            <li key={i} className="flex items-start gap-3 px-3 py-2">
              <span className={"mt-0.5 whitespace-nowrap rounded px-1.5 text-xs font-bold " + OUTCOME[r.outcome].style}>
                {OUTCOME[r.outcome].label}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-xs text-slate-600">{r.line}</span>
                <span className="text-slate-800">{r.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Adding…" : mode === "one" ? "Add person" : "Add everyone"}
      </button>
    </form>
  );
}

export function ResendButton({ enrollmentId }: { enrollmentId: string }) {
  const [state, action, pending] = useActionState(resendInvite, {} as { ok?: boolean; message?: string });
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <button type="submit" disabled={pending} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-60">
        {pending ? "Sending…" : "Resend invite"}
      </button>
      {state.message ? <span className={"text-xs " + (state.ok ? "text-green-700" : "text-red-700")}>{state.message}</span> : null}
    </form>
  );
}
