"use client";

import { Button, buttonClasses, ErrorState, Skeleton } from "@evone/ui";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

export type WorkspaceDestination =
  | "/account"
  | "/finance"
  | "/admin/finance"
  | "/sell"
  | "/admin/catalogue"
  | "/admin/listings"
  | "/admin/products"
  | "/admin/articles"
  | "/admin/verifications"
  | "/admin/deletion-requests"
  | "/admin/charger-reports"
  | "/cart"
  | "/saved"
  | "/seller/enquiries"
  | "/dealer"
  | "/admin/dealers"
  | "/checkout"
  | "/orders"
  | "/admin/orders";

export function LocalWorkspaceSession({
  destination,
  children,
}: {
  destination: WorkspaceDestination;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<
    "loading" | "signed-in" | "signed-out" | "unavailable"
  >("loading");
  useEffect(() => {
    if (status !== "loading") return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch("/auth/email/session", {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });
        if (!response.ok) throw new Error();
        const session: unknown = await response.json();
        if (!controller.signal.aborted)
          setStatus(
            typeof session === "object" &&
              session !== null &&
              "authenticated" in session &&
              session.authenticated === true
              ? "signed-in"
              : "signed-out",
          );
      } catch {
        if (!controller.signal.aborted) setStatus("unavailable");
      }
    }
    void check();
    return () => controller.abort();
  }, [status]);

  if (status === "loading") return <Skeleton label="Checking EVONE session" />;
  if (status === "unavailable")
    return (
      <ErrorState
        title="EVONE sign-in is unavailable"
        action={<Button onClick={() => setStatus("loading")}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (status === "signed-out")
    return (
      <Link
        className={buttonClasses("primary")}
        href={{ pathname: "/login", query: { next: destination } }}
      >
        Sign in to EVONE
      </Link>
    );
  return (
    <div className="space-y-5">
      <Link
        className={buttonClasses("secondary")}
        href={{ pathname: "/login", query: { next: destination } }}
      >
        Manage session
      </Link>
      {children}
    </div>
  );
}
