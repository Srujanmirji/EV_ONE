import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SellerInboxSession } from "@/components/leads/inbox";
import { enquiriesEnabled } from "@/lib/enquiry/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Buyer enquiries",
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
            Buyer enquiries
          </h1>
          <p className="mt-3 text-secondary">
            Messages from buyers who agreed to share their contact details with
            you. Use them only to talk about this vehicle.
          </p>
        </div>
        <SellerInboxSession />
      </div>
    </main>
  );
}
