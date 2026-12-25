import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutSession } from "@/components/checkout/checkout";
import { checkoutEnabled } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!checkoutEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto flex max-w-reading flex-col gap-8">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Checkout
          </h1>
          <p className="mt-3 text-secondary">
            You see the full total before anything is paid.
          </p>
        </div>
        <CheckoutSession />
      </div>
    </main>
  );
}
