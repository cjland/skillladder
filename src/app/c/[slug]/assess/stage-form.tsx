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
          <ul className="mt-4 divide-y divide-slate-100">
            {ratings.map((q) => {
              const val = (answers[q.id] as string) ?? "";
              return (
                <li key={q.id} className={"py-4 " + (missing.has(q.id) ? "-mx-2 rounded-lg bg-red-50 px-2" : "")}>
                  <fieldset>
                    <legend className="font-medium text-slate-900">{q.skillName ?? q.prompt}</legend>
                    {missing.has(q.id) ? <p className="text-sm text-red-600">Please choose one.</p> : null}
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-5">
                      {RATING_LABELS.map((label, i) => {
                        const v = String(i + 1);
                        const checked = val === v;
                        return (
                          <label
                            key={v}
                            className={
                              "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm sm:flex-col sm:gap-1 sm:text-center " +
                              (checked ? "border-[var(--brand)] bg-[var(--brand)]/10 font-medium" : "border-slate-200 hover:bg-slate-50")
                            }
                          >
                            <input
                              type="radio"
                              name={`q_${q.id}`}
                              value={v}
                              checked={checked}
                              onChange={() => set(q.id, v)}
                              className="accent-[var(--brand)]"
                            />
                            <span>{label}</span>
                          </label>
                        );
                      })}
                    </div>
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
            <fieldset>
              <legend className="font-medium text-slate-900">
                {ratings.length ? <span className="mr-2 text-slate-400">Q{n}.</span> : null}
                {q.prompt}
              </legend>
              {isMissing ? <p className="mt-1 text-sm text-red-600">Please choose an answer.</p> : null}
              {q.data ? <MiniSheetView sheet={q.data} /> : null}
              <QuestionInput q={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} />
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
        className="mt-3 block w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30"
      />
    );
  }

  if (q.kind === "multi_select") {
    const selected = new Set((value as string[]) ?? []);
    return (
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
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
    <div className="mt-3 space-y-2">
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
