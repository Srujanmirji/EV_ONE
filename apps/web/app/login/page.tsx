import { Card, EmptyState } from "@evone/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { LocalEmailForm } from "@/components/auth/local-email-form";
import { authApiOrigin, authOrigin } from "@/lib/auth/local-email";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const origin = authOrigin();
  if (!origin || (await headers()).get("host") !== new URL(origin).host)
    notFound();

  const next = (await searchParams).next;
  const destination =
    next === "/account" ||
    next === "/finance" ||
    next === "/admin/finance" ||
    next === "/sell" ||
    next === "/admin/catalogue" ||
    next === "/admin/listings" ||
    next === "/admin/products" ||
    next === "/admin/articles" ||
    next === "/admin/verifications" ||
    next === "/admin/deletion-requests" ||
    next === "/admin/charger-reports" ||
    next === "/cart" ||
    next === "/saved" ||
    next === "/seller/enquiries" ||
    next === "/dealer" ||
    next === "/admin/dealers" ||
    next === "/checkout" ||
    next === "/orders" ||
    next === "/admin/orders"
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
          {process.env.NODE_ENV === "production"
            ? "We email you a six-digit code. No password needed."
            : "Development sign-in for approved test addresses. Enter the six-digit code when it arrives."}
        </p>
        <div className="mt-8">
          {authApiOrigin() ? (
            <Card className="p-5 sm:p-8">
              <LocalEmailForm destination={destination} />
            </Card>
          ) : (
            <EmptyState title="Sign-in is not set up">
              Sign-in is unavailable right now. Try again later.
            </EmptyState>
          )}
        </div>
      </div>
    </main>
  );
}
