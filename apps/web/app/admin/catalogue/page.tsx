import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { catalogueEditorEnabled } from "@/lib/catalogue-editor/config";
import { CatalogueEditorSession } from "@/components/catalogue-editor/session";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Catalogue workspace",
  robots: { index: false, follow: false },
};
export default function CatalogueEditorPage() {
  if (!catalogueEditorEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">
        Catalogue workspace
      </h1>
      <p className="mt-4 max-w-prose text-secondary">
        Local catalogue workspace. Drafts stay private until a different admin
        approves their sources. Published test entries are marked as demo data.
      </p>
      <div className="mt-8">
        <CatalogueEditorSession />
      </div>
    </main>
  );
}
