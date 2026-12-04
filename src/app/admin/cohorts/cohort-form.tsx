"use client";

import { useActionState, useState } from "react";
import { createCohort, type CohortFormState } from "./actions";
import { ErrorPanel } from "@/components/error-panel";
import { Field, Notice, buttonClass, inputClass } from "@/components/form";

const DEFAULT_JOB_FUNCTIONS = ["Finance / Grants", "Programs / Services", "Development / Fundraising", "Operations / Admin", "Other"];

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function CohortForm({
  orgs,
  subjects,
}: {
  orgs: { id: string; name: string; primaryColor: string | null }[];
  subjects: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(createCohort, {} as CohortFormState);
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const [orgMode, setOrgMode] = useState<"existing" | "new">((v.orgMode as "existing" | "new") ?? (orgs.length ? "existing" : "new"));
  const [name, setName] = useState(v.name ?? "");
  const [slug, setSlug] = useState(v.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(v.slug));
  const [color, setColor] = useState(v.primaryColor || "#0267ba");

  return (
    <form action={action} className="space-y-6">
      {/* Organization */}
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-slate-900">Organization</legend>
        <div className="inline-flex rounded-lg border border-slate-300 p-0.5 text-sm">
          {(["existing", "new"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={m === "existing" && !orgs.length}
              onClick={() => setOrgMode(m)}
              className={"rounded-md px-3 py-1.5 font-medium disabled:opacity-40 " + (orgMode === m ? "bg-[var(--brand)] text-white" : "text-slate-700 hover:bg-slate-100")}
            >
              {m === "existing" ? "Existing organization" : "New organization"}
            </button>
          ))}
        </div>
        <input type="hidden" name="orgMode" value={orgMode} />
        <div className="grid gap-4 sm:grid-cols-3">
          {orgMode === "existing" ? (
            <Field label="Organization" name="orgId" error={e.orgId}>
              <select id="orgId" name="orgId" className={inputClass} defaultValue={v.orgId ?? orgs[0]?.id}>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Organization name" name="orgName" error={e.orgName}>
              <input id="orgName" name="orgName" defaultValue={v.orgName} className={inputClass} placeholder="Hope Food Bank" />
            </Field>
          )}
          <Field label={orgMode === "existing" ? "Brand color (optional change)" : "Brand color"} name="primaryColor" error={e.primaryColor}>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick a color"
                value={color}
                onChange={(ev) => setColor(ev.target.value)}
                className="h-10 w-12 cursor-pointer rounded border border-slate-300"
              />
              <input
                id="primaryColor"
                name="primaryColor"
                value={orgMode === "existing" && color === "#0267ba" && !v.primaryColor ? "" : color}
                onChange={(ev) => setColor(ev.target.value)}
                placeholder="#0267ba"
                className={inputClass.replace("mt-1 ", "") + " font-mono"}
              />
            </div>
          </Field>
          <Field label="Logo image link (optional)" name="logoUrl" error={e.logoUrl}>
            <input id="logoUrl" name="logoUrl" defaultValue={v.logoUrl} className={inputClass} placeholder="https://…/logo.png" />
          </Field>
        </div>
      </fieldset>

      {/* Cohort */}
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-slate-900">Cohort</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cohort name" name="name" error={e.name}>
            <input
              id="name"
              name="name"
              value={name}
              onChange={(ev) => {
                setName(ev.target.value);
                if (!slugTouched) setSlug(slugify(ev.target.value));
              }}
              className={inputClass}
              placeholder="Excel Training – Spring 2027"
            />
          </Field>
          <Field label="Link (what people type after /c/)" name="slug" error={e.slug}>
            <div className="mt-1 flex items-center rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-[var(--brand)]/30">
              <span className="pl-3 text-sm text-slate-500">/c/</span>
              <input
                id="slug"
                name="slug"
                value={slug}
                onChange={(ev) => {
                  setSlugTouched(true);
                  setSlug(ev.target.value.toLowerCase());
                }}
                className="w-full rounded-lg px-1 py-2 font-mono text-sm focus:outline-none"
                placeholder="hope-food-bank-2027"
              />
            </div>
          </Field>
          <Field label="Subject" name="subjectId" error={e.subjectId}>
            <select id="subjectId" name="subjectId" className={inputClass} defaultValue={v.subjectId ?? subjects[0]?.id}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" name="status">
            <select id="status" name="status" className={inputClass} defaultValue={v.status ?? "registration"}>
              <option value="draft">Draft (link not open yet)</option>
              <option value="registration">Registration open</option>
              <option value="active">Active (classes running)</option>
              <option value="closed">Closed</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Welcome message (shown on the cohort page)" name="welcomeMessage">
              <textarea
                id="welcomeMessage"
                name="welcomeMessage"
                rows={2}
                defaultValue={v.welcomeMessage ?? "Welcome! Create your profile, then take a short Skills Assessment so we can place you in the right class."}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Job functions (one per line)" name="jobFunctions" error={e.jobFunctions}>
            <textarea
              id="jobFunctions"
              name="jobFunctions"
              rows={5}
              defaultValue={v.jobFunctions ?? DEFAULT_JOB_FUNCTIONS.join("\n")}
              className={inputClass + " text-sm"}
            />
          </Field>
          <div className="flex items-start pt-6">
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" name="showLevelToLearner" defaultChecked={v.showLevelToLearner === "on"} className="mt-1 h-4 w-4" />
              <span>Show learners their suggested level (Beginner / Intermediate / Advanced) on their results page</span>
            </label>
          </div>
        </div>
      </fieldset>

      {state.error ? <ErrorPanel info={state.error} title="We couldn't create the cohort" /> : null}
      {state.errors && Object.keys(state.errors).length ? <Notice tone="warn">Please fix the highlighted fields.</Notice> : null}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating…" : "Create cohort"}
      </button>
    </form>
  );
}
