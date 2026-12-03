import Link from "next/link";

export default function CohortNotFound() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-24">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold text-slate-900">We couldn&apos;t find that program</h1>
        <p className="mt-3 text-slate-600">
          Please double-check the link your organization sent you, or ask your program coordinator
          for the correct one.
        </p>
        <Link href="/" className="mt-6 inline-block text-blue-700 underline">
          Back to SkillLadder
        </Link>
      </div>
    </main>
  );
}
