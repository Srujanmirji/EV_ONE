import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountSession } from "@/components/account/account";
import { accountEnabled } from "@/lib/account/config";
import { cartEnabled } from "@/lib/cart/config";
import { checkoutEnabled } from "@/lib/checkout/config";
import { dealersEnabled } from "@/lib/dealer/config";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { sellEnabled } from "@/lib/sell/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your account",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!accountEnabled()) notFound();
  // Only link what is switched on: a disabled page answers 404.
  const links = [
    ...(enquiriesEnabled()
      ? ([
          { href: "/saved", label: "Saved listings" },
          { href: "/seller/enquiries", label: "Enquiries from buyers" },
        ] as const)
      : []),
    ...(sellEnabled()
      ? ([{ href: "/sell", label: "Your listings" }] as const)
      : []),
    ...(cartEnabled() ? ([{ href: "/cart", label: "Cart" }] as const) : []),
    ...(checkoutEnabled()
      ? ([{ href: "/orders", label: "Your orders" }] as const)
      : []),
    ...(dealersEnabled()
      ? ([{ href: "/dealer", label: "Dealer console" }] as const)
      : []),
  ];
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto flex max-w-reading flex-col gap-8">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">
            Your account
          </h1>
          <p className="mt-3 text-secondary">
            Your listings and enquiries, and control over your personal data.
          </p>
        </div>
        <AccountSession links={links} showEnquiries={enquiriesEnabled()} />
      </div>
    </main>
  );
}
