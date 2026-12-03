import Image from "next/image";
import { DevLinks } from "@/components/dev-links";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-20">
      <div className="max-w-xl text-center">
        <Image
          src="/skillladder-logo.png"
          alt="SkillLadder"
          width={800}
          height={414}
          priority
          className="mx-auto h-auto w-72 sm:w-80"
        />
        <p className="mt-6 text-lg text-slate-600">
          Skills checks, class placement and progress tracking for your training program.
        </p>
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm">
          <h2 className="font-semibold text-sl-navy">Looking for your class?</h2>
          <p className="mt-2 text-slate-600">
            Your organization has given you a link to its own SkillLadder page. Please use that
            link to sign up or sign in. If you can&apos;t find it, ask your program coordinator.
          </p>
        </div>
        <DevLinks />
      </div>
    </main>
  );
}
