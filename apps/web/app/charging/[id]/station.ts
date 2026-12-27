import { headers } from "next/headers";
import { cache } from "react";
import { loadStation } from "@/lib/charging/load";

export const readStation = cache(async (id: string) =>
  loadStation(id, {
    forwardedFor: (await headers()).get("x-forwarded-for"),
  }),
);
