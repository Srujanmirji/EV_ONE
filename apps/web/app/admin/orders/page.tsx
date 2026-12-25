import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderAdminSession } from "@/components/order-admin/session";
import { checkoutEnabled } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Order handling",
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
            Order handling
          </h1>
          <p className="mt-3 text-secondary">
            Refunds need two admins. Every action here is recorded.
          </p>
        </div>
        <OrderAdminSession />
      </div>
    </main>
  );
}
