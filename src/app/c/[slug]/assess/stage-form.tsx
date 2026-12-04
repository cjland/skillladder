"use client";

import { startTransition, useActionState, useState } from "react";
import { submitStage, type StageState } from "./actions";
import type { ClientQuestion } from "@/lib/assessment";
import { MiniSheetView } from "@/components/mini-sheet";
import { ErrorPanel } from "@/components/error-panel";
import { Notice, buttonClass } from "@/components/form";

const NOT_SURE = "not_sure";

const RATING_LABELS = [
  "Never heard of it",
  "Heard of it",
  "Can do with help",
  "Can do on my own",
  "Could teach others",
];

type Answers = Record<string, string | string[]>;

export function StageForm({
  cohortSlug,
  stage,
  questions,
  submitLabel,
}: {
  cohortSlug: string;
  stage: string;
  questions: ClientQuestion[];
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState(submitStage, {} as StageState);
  // Controlled answers so nothing is lost if the server asks for missing ones.
  const [answers, setAnswers] = useState<Answers>({});
  const missing = new Set(state.missing ?? []);
  const set = (id: string, v: string | string[]) => setAnswers((a) => ({ ...a, [id]: v }));

  const ratings = questions.filter((q) => q.kind === "self_rating");
  const others = questions.filter((q) => q.kind !== "self_rating");

  return (
    <form
      className="space-y-6"
      // Submit manually: a plain form action makes React reset the form after
      // submitting, which would visually clear the answers we keep in state.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      <input type="hidden" name="stage" value={stage} />

      {ratings.length ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">How comfortable are you with…</h2>
          <p className="mt-1 text-sm text-slate-600">Be honest — this only helps us pick the right class for you.</p>

          {/* Column headings (wide screens): skill on the left, the 5 choices across the top,
              with a wedge that grows from low to high proficiency */}
          <div className="sticky top-0 z-10 mt-4 hidden border-b border-slate-200 bg-white pb-2 pt-1 md:block" aria-hidden>
            <div className="grid grid-cols-[minmax(0,2.2fr)_repeat(5,minmax(0,1fr))] gap-2">
              <div />
              <div className="col-span-5">
                <ProficiencyWedge />
              </div>
            </div>
            <div className="mt-1 grid grid-cols-[minmax(0,2.2fr)_repeat(5,minmax(0,1fr))] items-end gap-2 text-center text-xs font-semibold text-slate-600">
              <div className="text-left uppercase tracking-wide text-slate-500">Skill</div>
              {RATING_LABELS.map((l, i) => (
                <div key={l} className="leading-tight">
                  {l} <span className="whitespace-nowrap text-[var(--brand)]">({i + 1})</span>
                </div>
              ))}
            </div>
          </div>

          {/* Small screens: the list is vertical, so explain the scale in words */}
          <p className="mt-3 text-sm text-slate-600 md:hidden">
            1 = Never heard of it … 5 = Could teach others
          </p>

          <ul className="mt-2 divide-y divide-slate-100 md:mt-0">
            {ratings.map((q) => {
              const val = (answers[q.id] as string) ?? "";
              const isMissing = missing.has(q.id);
              return (
                <li key={q.id} className={isMissing ? "rounded-lg bg-red-50" : ""}>
                  <fieldset className="grid grid-cols-1 gap-2 px-2 py-3 md:grid-cols-[minmax(0,2.2fr)_repeat(5,minmax(0,1fr))] md:items-center">
                    <legend className="contents">
                      <span className="font-medium text-slate-900 md:pr-2">
                        {q.skillName ?? q.prompt}
                        {isMissing ? <span className="block text-sm font-normal text-red-600">Please choose one.</span> : null}
                      </span>
                    </legend>
                    {RATING_LABELS.map((label, i) => {
                      const v = String(i + 1);
                      const checked = val === v;
                      return (
                        <label
                          key={v}
                          title={label}
                          className={
                            "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm md:justify-center md:border-transparent md:px-0 md:py-2.5 " +
                            (checked
                              ? "border-[var(--brand)] bg-[var(--brand)]/10 font-medium md:border-[var(--brand)]"
                              : "border-slate-200 hover:bg-slate-50")
                          }
                        >
                          <input
                            type="radio"
                            name={`q_${q.id}`}
                            value={v}
                            checked={checked}
                            onChange={() => set(q.id, v)}
                            className="h-4 w-4 accent-[var(--brand)]"
                            aria-label={`${q.skillName ?? q.prompt}: ${label} (${v} of 5)`}
                          />
                          {/* Text label only on small screens; wide screens use the column headings */}
                          <span className="md:sr-only">
                            {label} <span className="text-[var(--brand)]">({v})</span>
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {others.map((q, i) => {
        const n = i + 1;
        const isMissing = missing.has(q.id);
        return (
          <section
            key={q.id}
            className={"rounded-xl border bg-white p-5 shadow-sm " + (isMissing ? "border-red-300 ring-2 ring-red-100" : "border-slate-200")}
          >
            <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8">
              {/* Left: the question (and any spreadsheet example) */}
              <div>
                <legend className="font-medium text-slate-900">
                  {ratings.length ? <span className="mr-2 text-slate-400">Q{n}.</span> : null}
                  {q.prompt}
                </legend>
                {isMissing ? <p className="mt-1 text-sm text-red-600">Please choose an answer.</p> : null}
                {q.data ? <MiniSheetView sheet={q.data} /> : null}
              </div>
              {/* Right: the choices */}
              <div>
                <QuestionInput q={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} />
              </div>
            </fieldset>
          </section>
        );
      })}

      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}
      {state.error ? <ErrorPanel info={state.error} title="We couldn't save your answers" /> : null}

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <span className="text-sm text-slate-500">Your answers are saved when you continue.</span>
      </div>
    </form>
  );
}

function QuestionInput({
  q,
  value,
  onChange,
}: {
  q: ClientQuestion;
  value: string | string[] | undefined;
  onChange: (v: string | string[]) => void;
}) {
  const name = `q_${q.id}`;
  const optionClass = (checked: boolean) =>
    "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 " +
    (checked ? "border-[var(--brand)] bg-[var(--brand)]/10" : "border-slate-200 hover:bg-slate-50");

  if (q.kind === "free_text") {
    return (
      <textarea
        name={name}
        rows={3}
        maxLength={2000}
        value={(value as string) ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30"
      />
    );
  }

  if (q.kind === "multi_select") {
    const selected = new Set((value as string[]) ?? []);
    return (
      <div className="grid gap-2">
        {q.options?.map((o) => {
          const checked = selected.has(o.id);
          return (
            <label key={o.id} className={optionClass(checked)}>
              <input
                type="checkbox"
                name={name}
                value={o.id}
                checked={checked}
                onChange={() => {
                  const next = new Set(selected);
                  if (checked) next.delete(o.id);
                  else next.add(o.id);
                  onChange(Array.from(next));
                }}
                className="mt-1 accent-[var(--brand)]"
              />
              <span>{o.label}</span>
            </label>
          );
        })}
      </div>
    );
  }

  // multiple_choice
  const isKnowledge = Boolean(q.skillName);
  const opts = [...(q.options ?? []), ...(isKnowledge ? [{ id: NOT_SURE, label: "I'm not sure" }] : [])];
  return (
    <div className="space-y-2">
      {opts.map((o) => {
        const checked = value === o.id;
        return (
          <label key={o.id} className={optionClass(checked) + (o.id === NOT_SURE ? " italic text-slate-600" : "")}>
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={checked}
              onChange={() => onChange(o.id)}
              className="mt-1 accent-[var(--brand)]"
            />
            <span className={o.label.startsWith("=") ? "font-mono text-sm" : undefined}>{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}

/** A wedge that grows left to right, shaded from light to the brand color: low → high proficiency. */
function ProficiencyWedge() {
  return (
    <div>
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-4 w-full">
        <defs>
          <linearGradient id="sl-wedge" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" style={{ stopColor: "#e2e8f0" }} />
            <stop offset="100%" style={{ stopColor: "var(--brand)" }} />
          </linearGradient>
        </defs>
        <polygon points="0,10 100,0 100,10" fill="url(#sl-wedge)" />
      </svg>
      <div className="mt-0.5 flex justify-between text-[11px] font-medium uppercase tracking-wide text-slate-500">
        <span>Low proficiency</span>
        <span>High proficiency</span>
      </div>
    </div>
  );
}
