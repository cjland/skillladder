/** Simple card layout used by sign-in style pages. */
export function CardPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-12">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {subtitle ? <p className="mt-1 mb-6 text-sm text-slate-600">{subtitle}</p> : <div className="mb-6" />}
        {children}
      </section>
    </main>
  );
}

export function LoadingCard() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-12">
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </main>
  );
}
