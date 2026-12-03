export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-24">
      <div className="max-w-xl text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-700 text-2xl font-bold text-white">
          SL
        </div>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">SkillLadder</h1>
        <p className="mt-4 text-lg text-slate-600">
          Skills checks, class placement and progress tracking for your training program.
        </p>
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm">
          <h2 className="font-semibold text-slate-900">Looking for your class?</h2>
          <p className="mt-2 text-slate-600">
            Your organization has given you a link to its own SkillLadder page. Please use that
            link to sign up or sign in. If you can&apos;t find it, ask your program coordinator.
          </p>
        </div>
      </div>
    </main>
  );
}
