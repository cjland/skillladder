"use client";

import { startTransition, useActionState } from "react";
import { submitStage, type StageState } from "./actions";
import type { ClientQuestion } from "@/lib/assessment";
import { MiniSheetView } from "@/components/mini-sheet";
import { ErrorPanel } from "@/components/error-panel";
import { Notice, buttonClass } from "@/components/form";

const NOT_SURE = "not_sure";

/**
 * Comfort scale shown as 0 (low) → 4 (high). Values submitted are 1–5 (stored that way);
 * the displayed points are value − 1. Short labels so the header never wraps.
 */
const RATING_LABELS = ["Never done it", "Tried it", "With help", "On my own", "Could teach it"];

// Shared column layout for the comfort grid: area on the left, 5 equal choice columns.
const GRID = "md:grid md:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))] md:gap-x-2";

export function StageForm({
  cohortSlug,
  stage,
  questions,
  submitLabel,
  questionId,
}: {
  cohortSlug: string;
  stage: string;
  questions: ClientQuestion[];
  submitLabel: string;
  questionId?: string; // the current scenario question (stage "q")
}) {
  const [state, action, pending] = useActionState(submitStage, {} as StageState);
  // Inputs are uncontrolled (the browser keeps the answers), so choices made before the
  // page finishes loading still count, and nothing is cleared if the server asks for more.
  const missing = new Set(state.missing ?? []);

  const ratings = questions.filter((q) => q.kind === "self_rating");
  const others = questions.filter((q) => q.kind !== "self_rating");
  const single = stage === "q";

  return (
    <form
      className="space-y-6"
      // Submit manually: a plain form action makes React reset the form after
      // submitting, which would clear the answers if the server asks for missing ones.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="cohortSlug" value={cohortSlug} />
      <input type="hidden" name="stage" value={stage} />
      {questionId ? <input type="hidden" name="questionId" value={questionId} /> : null}

      {ratings.length ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">How comfortable are you with…</h2>
          <p className="mt-1 text-sm text-slate-600">There are no wrong answers — this just tells us where to start.</p>

          {/* Header (wide screens): wedge from low to high, then numbered, centered column labels */}
          <div className="sticky top-0 z-10 mt-4 hidden border-b border-slate-200 bg-white pb-3 pt-1 md:block" aria-hidden>
            <div className={GRID}>
              <div />
              <div className="col-span-5">
                <Wedge />
              </div>
            </div>
            <div className={GRID + " mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500"}>
              <div />
              <div className="text-center">Low</div>
              <div />
              <div />
              <div />
              <div className="text-center">High</div>
            </div>
            <div className={GRID + " mt-2 items-end"}>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Area</div>
              {RATING_LABELS.map((l, i) => (
                <div key={l} className="flex flex-col items-center gap-1 text-center">
                  <NumberBadge points={i} />
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-700">{l}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Small screens: scale in words */}
          <p className="mt-3 text-sm text-slate-600 md:hidden">0 = Never done it … 4 = Could teach it</p>

          <ul className="mt-2 divide-y divide-slate-100 md:mt-0">
            {ratings.map((q) => {
              const isMissing = missing.has(q.id);
              return (
                <li key={q.id} className={isMissing ? "rounded-lg bg-red-50" : ""}>
                  <fieldset className={"grid grid-cols-1 gap-2 px-2 py-3 md:items-center " + GRID}>
                    <legend className="contents">
                      <span className="font-medium text-slate-900 md:pr-3">
                        {q.prompt}
                        {isMissing ? <span className="block text-sm font-normal text-red-600">Please choose one.</span> : null}
                      </span>
                    </legend>
                    {RATING_LABELS.map((label, i) => {
                      const v = String(i + 1); // stored 1–5
                      return (
                        <label
                          key={v}
                          title={`${label} (${i})`}
                          className={
                            "flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 md:justify-center md:border-transparent md:px-0 md:py-2.5 " +
                            "has-checked:border-[var(--brand)] has-checked:bg-[var(--brand)]/10 has-checked:font-medium"
                          }
                        >
                          <input
                            type="radio"
                            name={`q_${q.id}`}
                            value={v}
                            className="h-4 w-4 accent-[var(--brand)]"
                            aria-label={`${q.prompt}: ${label} (${i} of 4)`}
                          />
                          <span className="md:sr-only">
                            <span className="font-semibold text-[var(--brand)]">{i}</span> · {label}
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

      {others.map((q) => {
        const isMissing = missing.has(q.id);
        return (
          <section
            key={q.id}
            className={"rounded-xl border bg-white p-5 shadow-sm " + (isMissing ? "border-red-300 ring-2 ring-red-100" : "border-slate-200")}
          >
            <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8">
              {/* Left: the question (and any spreadsheet example) */}
              <div>
                <legend className={single ? "text-lg font-medium text-slate-900" : "font-medium text-slate-900"}>{q.prompt}</legend>
                {isMissing ? <p className="mt-1 text-sm text-red-600">Please choose an answer.</p> : null}
                {q.data ? <MiniSheetView sheet={q.data} /> : null}
              </div>
              {/* Right: the choices */}
              <div>
                <QuestionInput q={q} />
              </div>
            </fieldset>
          </section>
        );
      })}

      {state.message ? <Notice tone="warn">{state.message}</Notice> : null}
      {state.error ? <ErrorPanel info={state.error} title="We couldn't save your answer" /> : null}

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <span className="text-sm text-slate-500">Your answers are saved as you go.</span>
      </div>
    </form>
  );
}

function NumberBadge({ points }: { points: number }) {
  // Shade deepens from 0 to 4 to echo the wedge.
  const shade = [
    "bg-slate-200 text-slate-700",
    "bg-[var(--brand)]/25 text-slate-800",
    "bg-[var(--brand)]/45 text-white",
    "bg-[var(--brand)]/70 text-white",
    "bg-[var(--brand)] text-white",
  ][points];
  return <span className={"flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold " + shade}>{points}</span>;
}

/** A wedge that grows left to right, shaded from light to the brand color: low → high. */
function Wedge() {
  return (
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="block h-3 w-full">
      <defs>
        <linearGradient id="sl-wedge" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" style={{ stopColor: "#e2e8f0" }} />
          <stop offset="100%" style={{ stopColor: "var(--brand)" }} />
        </linearGradient>
      </defs>
      <polygon points="0,10 100,0 100,10" fill="url(#sl-wedge)" />
    </svg>
  );
}

function QuestionInput({ q }: { q: ClientQuestion }) {
  const name = `q_${q.id}`;
  const optionClass =
    "flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2.5 hover:bg-slate-50 " +
    "has-checked:border-[var(--brand)] has-checked:bg-[var(--brand)]/10";

  if (q.kind === "free_text") {
    return (
      <textarea
        name={name}
        rows={3}
        maxLength={2000}
        className="block w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30"
      />
    );
  }

  if (q.kind === "multi_select") {
    return (
      <div className="grid gap-2">
        {q.options?.map((o) => (
          <label key={o.id} className={optionClass}>
            <input type="checkbox" name={name} value={o.id} className="mt-1 accent-[var(--brand)]" />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    );
  }

  // multiple_choice
  const opts = [...(q.options ?? []), ...(q.isKnowledge ? [{ id: NOT_SURE, label: "I'm not sure" }] : [])];
  return (
    <div className="space-y-2">
      {opts.map((o) => (
        <label key={o.id} className={optionClass + (o.id === NOT_SURE ? " italic text-slate-600" : "")}>
          <input type="radio" name={name} value={o.id} className="mt-1 accent-[var(--brand)]" />
          <span className={o.label.startsWith("=") ? "font-mono text-sm" : undefined}>{o.label}</span>
        </label>
      ))}
    </div>
  );
}
