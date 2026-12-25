import { ComingSoon } from "@/components/coming-soon";
import { EmiCalculator } from "@/components/finance/emi-calculator";
import { LeadForms } from "@/components/finance/session";
import { financeEnabled, financeLeadsEnabled } from "@/lib/finance/config";
import { sectionFor } from "@/lib/site";
import { sectionMetadata } from "@/lib/site-metadata";

export const dynamic = "force-dynamic";

const section = sectionFor("/finance");
export const metadata = sectionMetadata(section);

export default function FinancePage() {
  if (!financeEnabled()) return <ComingSoon section={section} />;
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8 sm:py-16"
    >
      <h1 className="font-display text-4xl font-semibold text-balance sm:text-5xl">
        {section.title}
      </h1>
      <p className="mt-5 max-w-prose text-lg text-secondary">
        Estimate a monthly instalment from your own figures. EVONE is not a
        lender or insurer and promises no rate, approval or cover.
      </p>
      <section className="mt-10 flex flex-col gap-6">
        <h2 className="font-display text-2xl font-semibold">EMI estimate</h2>
        <EmiCalculator />
      </section>
      {financeLeadsEnabled() ? (
        <section className="mt-16 flex flex-col gap-6 border-t border-line pt-10">
          <h2 className="font-display text-2xl font-semibold">
            Ask a partner to contact you
          </h2>
          <LeadForms />
        </section>
      ) : null}
    </main>
  );
}
