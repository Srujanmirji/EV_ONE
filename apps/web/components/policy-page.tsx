import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * Hard-coded, not tied to INDEXING_ENABLED: a draft must stay out of search
 * results even after the rest of the site is opened to them.
 */
export function policyMetadata(title: string, description: string): Metadata {
  return { title, description, robots: { index: false, follow: false } };
}

/** A fact nobody has supplied yet. Never replace one with a guess. */
export function Placeholder({ children }: { children: string }) {
  return (
    <span className="border-b-2 border-dashed border-current font-semibold text-ink">
      [To be confirmed: {children}]
    </span>
  );
}

export function PolicySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function PolicyPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <header className="bg-graphite text-paper">
        <div className="mx-auto w-full max-w-content px-4 py-12 sm:px-8 sm:py-16">
          <h1 className="max-w-3xl font-display text-4xl font-semibold text-balance sm:text-5xl">
            {title}
          </h1>
          <p className="mt-5 max-w-prose text-lg text-titanium">{intro}</p>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-content flex-col gap-10 px-4 py-12 sm:px-8">
        <div
          role="note"
          className="max-w-prose rounded-card border-2 border-ink bg-paper p-5"
        >
          <p className="font-display text-lg font-semibold">
            Draft, awaiting legal review
          </p>
          <p className="mt-2 text-secondary">
            This page is not approved and is not yet in force. Items marked “To
            be confirmed” have not been decided or supplied.
          </p>
        </div>
        <div className="flex max-w-prose flex-col gap-10 text-base text-secondary">
          {children}
        </div>
      </div>
    </main>
  );
}
