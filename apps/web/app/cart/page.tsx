import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CartSession } from "@/components/cart/cart";
import { cartEnabled } from "@/lib/cart/config";
import { checkoutEnabled } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Cart",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!cartEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto flex max-w-reading flex-col gap-8">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Cart
          </h1>
          <p className="mt-3 text-secondary">
            {checkoutEnabled()
              ? "Items are not reserved until you place the order."
              : "Items are not reserved, and nothing can be ordered yet."}
          </p>
        </div>
        <CartSession checkout={checkoutEnabled()} />
      </div>
    </main>
  );
}
