"use client";

/** Last-resort boundary if the root layout itself fails. Uses inline styles (global CSS isn't loaded here). */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 40, color: "#7f1d1d" }}>
        <title>Something went wrong – SkillLadder</title>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p>Please refresh the page. If it keeps happening, contact your program coordinator.</p>
        {digest ? (
          <p style={{ fontSize: 14 }}>
            Error ID: <code>{digest}</code>
          </p>
        ) : null}
        <button onClick={() => retry()} style={{ marginTop: 16, padding: "8px 16px" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
