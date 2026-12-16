import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogueUnavailable } from "@/components/catalogue/unavailable";
import { ProfileListings } from "@/components/profiles/profile-listings";
import { readSellerProfile } from "@/lib/profiles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Individual seller",
  robots: { index: false, follow: false },
};

export default async function SellerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await readSellerProfile(id);
  if (result.kind === "not-found") notFound();
  if (result.kind === "unavailable")
    return <CatalogueUnavailable retryHref={`/sellers/${id}`} />;
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="flex flex-col gap-10">
        <div className="max-w-reading">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Individual seller
          </h1>
          <p className="mt-3 text-secondary">
            EVONE reviews each listing before it is published. It has not
            verified this seller&apos;s identity or their ownership of these
            vehicles.
          </p>
        </div>
        <section
          aria-labelledby="listed-heading"
          className="flex flex-col gap-6"
        >
          <h2
            id="listed-heading"
            className="font-display text-2xl font-semibold"
          >
            Listed by this seller
          </h2>
          <ProfileListings listings={result.data.listings} />
        </section>
      </div>
    </main>
  );
}
