import { notFound } from "next/navigation";
import { ListingParams } from "@evone/contracts";
import { ComingSoon } from "@/components/coming-soon";
import { sectionFor } from "@/lib/site";
import { sectionMetadata } from "@/lib/site-metadata";
import { sellEnabled } from "@/lib/sell/config";
import { SellerSession } from "@/components/sell/session";
const section = sectionFor("/sell");
export const metadata = sectionMetadata(section);
export const dynamic = "force-dynamic";
export default async function SellPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  if (!sellEnabled()) return <ComingSoon section={section} />;
  const draft = (await searchParams).draft;
  const parsed = draft ? ListingParams.safeParse({ id: draft }) : null;
  if (parsed && !parsed.success) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Sell your EV</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Drafts and photos stay private until you submit. A submitted listing is
        reviewed, and is published only if approved. EVONE takes no payments or
        vehicle orders.
      </p>
      <div className="mt-8">
        <SellerSession
          initialDraftId={parsed?.success ? parsed.data.id : undefined}
        />
      </div>
    </main>
  );
}
