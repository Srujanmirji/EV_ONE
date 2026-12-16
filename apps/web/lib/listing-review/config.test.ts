import { expect, it } from "vitest";
import { listingReviewEnabled } from "./config";

it("requires development, local auth and its own flag", () => {
  const enabled = {
    NODE_ENV: "development",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    LISTING_REVIEW_ENABLED: "true",
  };
  expect(listingReviewEnabled(enabled)).toBe(true);
  for (const override of [
    { NODE_ENV: "production" },
    { LOCAL_EMAIL_AUTH_ENABLED: "false" },
    { LISTING_REVIEW_ENABLED: undefined },
  ])
    expect(listingReviewEnabled({ ...enabled, ...override })).toBe(false);
});
