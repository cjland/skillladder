import type { ErrorInfo } from "@/lib/errors";

/**
 * Renders an error for users. When ERROR_MODE is on, `info.debug` is
 * filled in and the technical details are shown underneath.
 * Safe in both server and client components (it only renders props).
 */
export function ErrorPanel({ info, title }: { info: ErrorInfo; title?: string }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900">
      <h2 className="font-semibold">{title ?? "Something went wrong"}</h2>
      <p className="mt-1">{info.userMessage}</p>
      <p className="mt-2 text-sm text-red-700">
        Error ID: <code className="font-mono">{info.id}</code>
        {info.debug ? null : " — share this with your program coordinator if it keeps happening."}
      </p>
      {info.debug ? <DebugDetails info={info} /> : null}
    </div>
  );
}

function DebugDetails({ info }: { info: ErrorInfo }) {
  const d = info.debug!;
  return (
    <div className="mt-4 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-slate-900">
      <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
        ERROR_MODE details (turn off before learners use the site)
      </p>
      <Row label="Code" value={info.code} />
      <Row label="Message" value={d.message} />
      {d.hint ? <Row label="Hint" value={d.hint} strong /> : null}
      {d.cause ? <Row label="Cause" value={d.cause} /> : null}
      {d.context ? <Row label="Context" value={JSON.stringify(d.context, null, 2)} pre /> : null}
      {d.stack ? (
        <details>
          <summary className="cursor-pointer font-medium">Stack trace</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs">{d.stack}</pre>
        </details>
      ) : null}
    </div>
  );
}

function Row({ label, value, pre, strong }: { label: string; value: string; pre?: boolean; strong?: boolean }) {
  return (
    <div>
      <span className="font-medium">{label}: </span>
      {pre ? (
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-xs">{value}</pre>
      ) : (
        <span className={strong ? "font-semibold text-amber-800" : undefined}>{value}</span>
      )}
    </div>
  );
}
