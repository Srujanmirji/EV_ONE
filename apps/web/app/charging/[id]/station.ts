import { cache } from "react";
import { loadStation } from "@/lib/charging/load";

export const readStation = cache((id: string) => loadStation(id));
