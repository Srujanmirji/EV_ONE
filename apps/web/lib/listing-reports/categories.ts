import type { ListingReportCategory } from "@evone/contracts";

// Form order: the first one is preselected, so it must not accuse anyone.
export const reportCategories: Record<ListingReportCategory, string> = {
  WRONG_DETAILS: "The details are wrong",
  NOT_AVAILABLE: "The vehicle is not available",
  COPIED_PHOTOS: "The photos look copied",
  SCAM_OR_FRAUD: "It looks like a scam or fraud",
  OTHER: "Something else",
};
