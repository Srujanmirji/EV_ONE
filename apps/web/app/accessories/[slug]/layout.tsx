import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { readProduct } from "./product";

export default async function AccessoryLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Resolve visibility above the loading boundary so direct visits return HTTP 404.
  if ((await readProduct(slug)).kind === "not-found") notFound();

  return children;
}
