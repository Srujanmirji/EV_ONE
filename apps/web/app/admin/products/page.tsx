import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductAdminSession } from "@/components/product-admin/session";
import { productAdminEnabled } from "@/lib/product-admin/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Accessories",
  robots: { index: false, follow: false },
};

export default function ProductAdminPage() {
  if (!productAdminEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Accessories</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Manage products, stock and vehicle compatibility. Only products marked
        active appear in the accessories catalogue.
      </p>
      <div className="mt-8">
        <ProductAdminSession />
      </div>
    </main>
  );
}
