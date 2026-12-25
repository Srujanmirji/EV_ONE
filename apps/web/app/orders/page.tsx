import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrdersSession } from "@/components/checkout/orders";
import { checkoutEnabled } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your orders",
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
            Your orders
          </h1>
          <p className="mt-3 text-secondary">
            An order shows as paid only after the payment provider confirms it.
          </p>
        </div>
        <OrdersSession />
      </div>
    </main>
  );
}
