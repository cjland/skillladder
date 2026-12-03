"use client";

import { useEffect } from "react";

/**
 * Catch-all for errors we didn't handle in a page. Server error messages are
 * hidden by Next.js in production, so we show the digest — search for it in
 * Vercel → Logs to find the full error (instrumentation.ts logs it).
 */
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  const err = error instanceof Error ? (error as Error & { digest?: string }) : null;

  useEffect(() => {
    console.error("[SkillLadder] page error", error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-6 py-16">
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-2">Please try again. If it keeps happening, let your program coordinator know.</p>
        {err?.digest ? (
          <p className="mt-2 text-sm text-red-700">
            Error ID: <code className="font-mono">{err.digest}</code>
          </p>
        ) : null}
        {process.env.NODE_ENV !== "production" && err?.message ? (
          <pre className="mt-3 overflow-x-auto whitespace-pre-wrap text-xs">{err.message}</pre>
        ) : null}
        <button
          onClick={() => retry()}
          className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
