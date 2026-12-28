import type { documentChanges } from "@/lib/catalogue-editor/form";

/** Before and after, for the owner and the reviewer of a correction. */
export function ChangeSummary({
  changes,
}: {
  changes: ReturnType<typeof documentChanges>;
}) {
  return (
    <section aria-labelledby="changes-heading" className="space-y-2">
      <h3 id="changes-heading" className="font-display text-xl font-semibold">
        What this correction changes
      </h3>
      {changes.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {changes.map((change) => (
            <li key={change.label} className="py-3">
              <p className="font-semibold">{change.label}</p>
              <dl className="mt-1 grid gap-2 text-sm sm:grid-cols-2 sm:gap-4">
                {(["before", "after"] as const).map((side) => (
                  <div key={side} className="min-w-0">
                    <dt className="text-secondary capitalize">{side}</dt>
                    <dd className="wrap-anywhere">{change[side]}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">No changes yet.</p>
      )}
    </section>
  );
}
