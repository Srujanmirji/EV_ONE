import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeletionAdminSession } from "@/components/deletion-admin/session";
import { deletionAdminEnabled } from "@/lib/deletion-admin/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Deletion requests",
  robots: { index: false, follow: false },
};

export default function DeletionRequestsPage() {
  if (!deletionAdminEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Deletion requests</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Record how each account deletion request is being handled. Marking one
        done erases the contact details on any finance or insurance request and
        nothing else: other retention periods still need legal review.
      </p>
      <div className="mt-8">
        <DeletionAdminSession />
      </div>
    </main>
  );
}
