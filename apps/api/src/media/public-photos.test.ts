import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { previewKey } from "./public-photos.js";

it("returns only the sanitized object of a ready asset", () => {
  const id = randomUUID();
  const objectKey = `ready/${id}/${randomUUID()}.webp`;
  expect(previewKey({ id, status: "READY", objectKey })).toBe(objectKey);
  for (const patch of [
    { status: "PENDING" },
    { status: "REJECTED" },
    { objectKey: null },
    { objectKey: `quarantine/${randomUUID()}/${id}` },
    { objectKey: `ready/${randomUUID()}/${randomUUID()}.webp` },
    { objectKey: `ready/${id}/../${randomUUID()}.webp` },
    { objectKey: `ready/${id}/original.png` },
  ])
    expect(previewKey({ id, status: "READY", objectKey, ...patch })).toBeNull();
});
