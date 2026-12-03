/** Shared form building blocks (plain components: usable from server or client files). */

export const inputClass =
  "mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30";

export const buttonClass =
  "rounded-lg bg-[var(--brand)] px-4 py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-60";

export function Field({
  label,
  name,
  error,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Notice({ tone, children }: { tone: "info" | "warn" | "success"; children: React.ReactNode }) {
  const styles = {
    info: "bg-blue-50 text-blue-900",
    warn: "bg-amber-50 text-amber-900",
    success: "bg-green-50 text-green-900",
  }[tone];
  return (
    <div role={tone === "warn" ? "alert" : "status"} className={`rounded-lg p-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

/** Shown in place of an email when ERROR_MODE is on and email isn't configured. */
export function DevLinkNotice({ href, label }: { href: string; label: string }) {
  return (
    <div className="rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-semibold">ERROR_MODE: email isn&apos;t set up yet, so here is the link that would have been sent:</p>
      <a href={href} className="mt-1 block break-all font-mono text-sl-blue underline">
        {label}
      </a>
    </div>
  );
}
