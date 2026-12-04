import { Notice } from "@/components/form";

/** Shows ?notice=… / ?problem=… left by admin actions. */
export function AdminFlash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const notice = typeof sp.notice === "string" ? sp.notice.slice(0, 300) : null;
  const problem = typeof sp.problem === "string" ? sp.problem.slice(0, 300) : null;
  if (!notice && !problem) return null;
  return <div className="mb-6">{problem ? <Notice tone="warn">{problem}</Notice> : <Notice tone="success">{notice}</Notice>}</div>;
}
