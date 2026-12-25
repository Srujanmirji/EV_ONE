import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChargerReportSession } from "@/components/charging/admin-session";
import { chargingAdminEnabled } from "@/lib/charging/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Station reports",
  robots: { index: false, follow: false },
};

export default function ChargerReportsPage() {
  if (!chargingAdminEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Station reports</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Problems people reported about charging stations. Closing a report does
        not change the station’s details.
      </p>
      <div className="mt-8">
        <ChargerReportSession />
      </div>
    </main>
  );
}
