import { CardPage } from "@/components/page-shell";
import { ForgotForm } from "@/components/auth-forms";
import { AdminHeader } from "../admin-header";

export default function AdminForgotPage() {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <AdminHeader />
      <CardPage title="Reset your password" subtitle="Enter your email and we'll send you a link to set a new password.">
        <ForgotForm cohortSlug="" />
      </CardPage>
    </div>
  );
}
