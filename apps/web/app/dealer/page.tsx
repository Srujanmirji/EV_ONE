import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DealerConsoleSession } from "@/components/dealer/console";
import { dealersEnabled } from "@/lib/dealer/config";
import { sellEnabled } from "@/lib/sell/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Dealer console",
  robots: { index: false, follow: false },
};

export default function DealerPage() {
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
            Dealer console
          </h1>
          <p className="mt-3 text-secondary">
            Your dealership&apos;s listings, buyer enquiries and team.
          </p>
        </div>
        <DealerConsoleSession selling={sellEnabled()} />
      </div>
    </main>
  );
}
