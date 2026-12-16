import { expect, test } from "@playwright/test";

for (const path of [
  "/saved",
  "/seller/enquiries",
  "/saved/api",
  "/seller/enquiries/api",
])
  test(`${path} stays unavailable in production`, async ({ request }) => {
    expect((await request.get(path)).status()).toBe(404);
  });
