import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DealerReviewSession } from "@/components/dealer/review";
import { dealersEnabled } from "@/lib/dealer/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Dealer review",
  robots: { index: false, follow: false },
};

export default function DealerReviewPage() {
  if (!dealersEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto flex max-w-reading flex-col gap-8">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Dealer review
          </h1>
          <p className="mt-3 text-secondary">
            Approve only after you have done the check you record here. It is
            shown to buyers with its expiry date.
          </p>
        </div>
        <DealerReviewSession />
      </div>
    </main>
  );
}
