import type { AccessoryDetail } from "@/lib/accessories";
import { cn } from "@evone/ui";

type Fit = NonNullable<AccessoryDetail["fit"]>;

// Each verdict differs in words, icon and border, so none relies on colour.
const verdicts = {
  CONFIRMED: {
    mark: "M8 12.5l2.5 2.5L16 9.5",
    title: "Confirmed to fit",
    body: "We have checked this accessory against this exact variant.",
    box: "border-ink bg-ink text-paper",
  },
  UNCONFIRMED: {
    mark: "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17v.01",
    title: "Fit not confirmed",
    body: "We cannot confirm that it fits this variant, or it fits only under certain conditions. Check the connector and your owner’s manual first.",
    box: "border-dashed border-control bg-paper text-ink",
  },
  INCOMPATIBLE: {
    mark: "M9 9l6 6M15 9l-6 6",
    title: "Does not fit",
    body: "This accessory is marked as not compatible with this variant.",
    box: "border-danger bg-paper text-danger",
  },
} satisfies Record<Fit, unknown>;

export function FitVerdict({ fit, vehicle }: { fit: Fit; vehicle?: string }) {
  const { mark, title, body, box } = verdicts[fit];
  return (
    <div
      role="status"
      className={cn("flex gap-4 rounded-card border-2 p-5", box)}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 size-7 shrink-0"
      >
        <circle cx="12" cy="12" r="10" />
        <path d={mark} />
      </svg>
      <div className="min-w-0">
        <p className="font-display text-xl font-semibold">{title}</p>
        {vehicle ? <p className="mt-1 break-words">{vehicle}</p> : null}
        <p className="mt-2 text-sm">{body}</p>
      </div>
    </div>
  );
}
