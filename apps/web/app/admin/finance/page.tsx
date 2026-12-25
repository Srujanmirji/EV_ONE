import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminFinanceSession } from "@/components/finance/admin-session";
import { financeLeadsEnabled } from "@/lib/finance/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Finance requests",
  robots: { index: false, follow: false },
};

export default function AdminFinancePage() {
  if (!financeLeadsEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Finance requests</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Loan and insurance requests waiting for a partner. Opening contact
        details is recorded.
      </p>
      <div className="mt-8">
        <AdminFinanceSession />
      </div>
    </main>
  );
}
