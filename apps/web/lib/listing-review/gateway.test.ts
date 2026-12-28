import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/admin/listings/api/[[...path]]/route";

vi.mock("@/lib/listing-review/config", () => ({
  listingReviewEnabled: () => true,
}));
vi.mock("@/lib/private-api-gateway", () => ({
  forwardPrivateJson: (_req: unknown, path: string) =>
    Promise.resolve(new Response(path)),
}));

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const send = (method: "GET" | "POST", path: string) =>
  (method === "GET" ? GET : POST)(
    new NextRequest(`http://localhost/admin/listings/api/${path}`, { method }),
    { params: Promise.resolve({ path: path.split("/") }) },
  );

it("forwards a takedown and nothing else new", async () => {
  expect(await (await send("POST", `${id}/take-down`)).text()).toBe(
    `admin/listings/${id}/take-down`,
  );
  expect((await send("GET", `${id}/take-down`)).status).toBe(404);
  expect((await send("POST", `${id}/delete`)).status).toBe(404);
});
