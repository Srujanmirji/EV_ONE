import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SavedSession } from "@/components/leads/saved";
import { enquiriesEnabled } from "@/lib/enquiry/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Saved listings",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!enquiriesEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto flex max-w-reading flex-col gap-8">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Saved listings
          </h1>
          <p className="mt-3 text-secondary">
            Used EVs you saved to come back to.
          </p>
        </div>
        <SavedSession />
      </div>
    </main>
  );
}
