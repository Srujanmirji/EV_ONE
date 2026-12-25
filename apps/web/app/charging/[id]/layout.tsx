import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { chargingEnabled } from "@/lib/charging/config";
import { readStation } from "./station";

export default async function StationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Resolve visibility above the loading boundary so direct visits return HTTP 404.
  if (!chargingEnabled() || (await readStation(id)).kind === "not-found")
    notFound();
  return children;
}
