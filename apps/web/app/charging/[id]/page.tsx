import { buttonClasses, ErrorState } from "@evone/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportForm } from "@/components/charging/report-form";
import { StationDetail } from "@/components/charging/station-view";
import { authEnabled } from "@/lib/auth/local-email";
import { chargingEnabled } from "@/lib/charging/config";
import { readStation } from "./station";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Charging station",
  robots: { index: false, follow: false },
};

export default async function StationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!chargingEnabled()) notFound();
  const result = await readStation(id);
  if (result.kind === "not-found") notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-10 sm:px-8 sm:py-14"
    >
      <div className="flex max-w-reading flex-col gap-10">
        <Link
          href="/charging"
          className={buttonClasses("ghost", "md", "self-start")}
        >
          All charging stations
        </Link>
        {result.kind === "unavailable" ? (
          <h1 className="sr-only">Charging station</h1>
        ) : null}
        {result.kind === "unavailable" ? (
          <ErrorState
            headingLevel={2}
            title="This station could not be loaded"
            action={
              <a href={`/charging/${id}`} className={buttonClasses("primary")}>
                Try again
              </a>
            }
          >
            Do not assume the charger is free or working.
          </ErrorState>
        ) : (
          <>
            <StationDetail station={result.station} />
            <section
              aria-labelledby="report-heading"
              className="border-t border-line pt-8"
            >
              <h2
                id="report-heading"
                className="mb-4 font-display text-xl font-semibold"
              >
                Report a problem
              </h2>
              {authEnabled() ? (
                <ReportForm stationId={result.station.id} />
              ) : (
                <p className="text-secondary">
                  Reporting needs sign-in, which is not open here.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
