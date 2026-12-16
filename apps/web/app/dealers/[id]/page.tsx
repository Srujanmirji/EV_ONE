import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogueUnavailable } from "@/components/catalogue/unavailable";
import { ProfileListings } from "@/components/profiles/profile-listings";
import { formatReviewDate } from "@/lib/format";
import { readDealerProfile } from "@/lib/profiles";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const result = await readDealerProfile((await params).id);
  return {
    title: result.kind === "ok" ? result.data.name : "Dealer",
    robots: { index: false, follow: false },
  };
}

export default async function DealerProfilePage({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;
  const result = await readDealerProfile(id);
  if (result.kind === "not-found") notFound();
  if (result.kind === "unavailable")
    return <CatalogueUnavailable retryHref={`/dealers/${id}`} />;
  const { name, city, verification, listings } = result.data;
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="flex flex-col gap-10">
        <div className="max-w-reading">
          <p className="text-sm text-secondary">Dealer · {city}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold break-words sm:text-4xl">
            {name}
          </h1>
          {verification ? (
            <div className="mt-6 border-l-2 border-ink pl-4">
              <h2 className="font-semibold">Verified dealer</h2>
              <dl className="mt-2 flex flex-col gap-2 text-sm">
                <div>
                  <dt className="text-secondary">What EVONE checked</dt>
                  <dd className="break-words">{verification.scope}</dd>
                </div>
                <div>
                  <dt className="text-secondary">Checked on</dt>
                  <dd>
                    <time dateTime={verification.verifiedOn}>
                      {formatReviewDate(verification.verifiedOn)}
                    </time>
                    , valid until{" "}
                    <time dateTime={verification.expiresAt}>
                      {formatReviewDate(verification.expiresAt)}
                    </time>
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-sm text-secondary">
                This is a check of the business. It does not certify any vehicle
                or battery it sells.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-secondary">
              This dealer has no current EVONE verification.
            </p>
          )}
        </div>
        <section
          aria-labelledby="listed-heading"
          className="flex flex-col gap-6"
        >
          <h2
            id="listed-heading"
            className="font-display text-2xl font-semibold"
          >
            Listed by this dealer
          </h2>
          <ProfileListings listings={listings} />
        </section>
      </div>
    </main>
  );
}
