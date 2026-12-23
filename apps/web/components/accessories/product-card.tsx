import type { PublicProductListResponse } from "@evone/contracts";
import { Card, cn } from "@evone/ui";
import Link from "next/link";
import { formatInrFromPaise } from "@/lib/format";

type Product = PublicProductListResponse["data"]["products"][number];

export function ProductCard({
  product,
  href,
  heading: Heading = "h2",
}: {
  product: Product;
  href: string;
  heading?: "h2" | "h3";
}) {
  return (
    <Card className="flex h-full flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-secondary">{product.category}</p>
        <Heading className="font-display text-xl font-semibold break-words">
          <Link
            href={href}
            className="flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {product.name}
          </Link>
        </Heading>
        {product.isDemo ? (
          <p className="text-sm">
            <span className="rounded-full bg-ink px-3 py-1 font-semibold text-paper">
              Demo data
            </span>
          </p>
        ) : null}
      </div>
      <p className="line-clamp-3 break-words text-secondary">
        {product.description}
      </p>
      {product.fit ? (
        <p
          className={cn(
            "rounded-field px-4 py-3 text-sm",
            product.fit === "CONFIRMED"
              ? "bg-mist font-semibold text-ink"
              : "border border-dashed border-control text-secondary",
          )}
        >
          {product.fit === "CONFIRMED"
            ? "Confirmed to fit your vehicle"
            : "Fit not checked for your vehicle"}
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-4">
        <p className="font-display text-2xl font-semibold text-ink tabular-nums">
          {formatInrFromPaise(product.pricePaise)}
        </p>
        <p className="text-sm text-secondary">
          {product.inStock ? "In stock" : "Out of stock"}
        </p>
      </div>
    </Card>
  );
}
