import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { isErrorMode } from "@/lib/errors";

async function Banner() {
  await connection(); // read the env var at request time, not build time
  if (!isErrorMode()) return null;
  return (
    <div className="bg-amber-400 px-4 py-1.5 text-center text-sm font-medium text-amber-950">
      ERROR_MODE is ON — detailed errors are visible.{" "}
      <Link href="/#dev" className="underline">
        Developer links
      </Link>{" "}
      ·{" "}
      <Link href="/api/health" className="underline">
        Health check
      </Link>
      . Turn off in Vercel before learners use the site.
    </div>
  );
}

export function ErrorModeBanner() {
  return (
    <Suspense fallback={null}>
      <Banner />
    </Suspense>
  );
}
