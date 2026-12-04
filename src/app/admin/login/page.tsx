import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadAdminContext } from "@/lib/admin";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { LoginForm } from "@/components/auth-forms";
import { AdminHeader } from "../admin-header";

export default function AdminLoginPage(props: PageProps<"/admin/login">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <AdminHeader />
      <Suspense fallback={<LoadingCard />}>
        <AdminLogin {...props} />
      </Suspense>
    </div>
  );
}

async function AdminLogin({ searchParams }: PageProps<"/admin/login">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-login");
  if (ctx.kind === "ok") redirect("/admin");

  return (
    <CardPage title="Admin sign in" subtitle="For SkillLadder administrators.">
      <LoginForm
        cohortSlug=""
        signedOut={sp.signedOut === "1"}
        initialEmail={typeof sp.email === "string" ? sp.email.slice(0, 254) : undefined}
      />
    </CardPage>
  );
}
