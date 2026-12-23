import { expect, test } from "@playwright/test";

test("local EVONE email sign-in and its gateway stay disabled in production", async ({
  page,
  request,
}) => {
  expect((await page.goto("/auth-spike/email"))?.status()).toBe(404);
  expect((await page.goto("/login"))?.status()).toBe(404);
  const response = await request.get("/auth-spike/email/session");
  expect(response.status()).toBe(404);
  expect(response.headers()["cache-control"]).toBe("no-store");
});
