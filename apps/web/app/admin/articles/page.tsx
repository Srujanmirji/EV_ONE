import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleEditorSession } from "@/components/article-editor/session";
import { articleEditorEnabled } from "@/lib/article-editor/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Editorial workspace",
  robots: { index: false, follow: false },
};

export default function ArticleEditorPage() {
  if (!articleEditorEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">
        Editorial workspace
      </h1>
      <p className="mt-4 max-w-prose text-secondary">
        Local editorial workspace. Drafts stay private until a different admin
        approves them with their sources. Published test entries are marked as
        demo data.
      </p>
      <div className="mt-8">
        <ArticleEditorSession />
      </div>
    </main>
  );
}
