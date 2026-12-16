import { cache } from "react";
import { loadAccessory } from "@/lib/accessories";

const read = cache((slug: string, variantId: string | undefined) =>
  loadAccessory(slug, variantId),
);

// cache() keys on argument count, so always pass both.
export const readProduct = (slug: string, variantId?: string) =>
  read(slug, variantId);
