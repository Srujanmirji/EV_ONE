import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VerificationAdminSession } from "@/components/verification-admin/session";
import { verificationAdminEnabled } from "@/lib/verification-admin/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Badge evidence",
  robots: { index: false, follow: false },
};

export default function VerificationAdminPage() {
  if (!verificationAdminEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Badge evidence</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Local workspace. A battery badge appears only while a signed partner
        report, approved by someone other than the person who submitted it, is
        unexpired.
      </p>
      <div className="mt-8">
        <VerificationAdminSession />
      </div>
    </main>
  );
}
