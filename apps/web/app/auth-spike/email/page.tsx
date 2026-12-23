import { Card, EmptyState } from "@evone/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { LocalEmailForm } from "@/components/auth-spike/local-email-form";
import {
  localEmailApiOrigin,
  localEmailEnabled,
} from "@/lib/auth-spike/local-email";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "EVONE local sign-in",
  robots: { index: false, follow: false },
};

export default async function LocalEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (
    !localEmailEnabled() ||
    (await headers()).get("host") !== new URL(LOCAL_EMAIL_ORIGIN).host
  )
    notFound();

  const next = (await searchParams).next;
  const destination =
    next === "/sell" ||
    next === "/admin/catalogue" ||
    next === "/admin/listings" ||
    next === "/admin/products" ||
    next === "/cart" ||
    next === "/saved" ||
    next === "/seller/enquiries" ||
    next === "/dealer" ||
    next === "/admin/dealers"
      ? next
      : undefined;
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-12 sm:px-8"
    >
      <div className="mx-auto max-w-reading">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">
          Sign in to EVONE
        </h1>
        <p className="mt-3 text-secondary">
          Development sign-in for approved test addresses. Enter the six-digit
          code when it arrives.
        </p>
        <div className="mt-8">
          {localEmailApiOrigin() ? (
            <Card className="p-5 sm:p-8">
              <LocalEmailForm destination={destination} />
            </Card>
          ) : (
            <EmptyState title="Local API setup required">
              Set the loopback API address to use test sign-in.
            </EmptyState>
          )}
        </div>
      </div>
    </main>
  );
}
