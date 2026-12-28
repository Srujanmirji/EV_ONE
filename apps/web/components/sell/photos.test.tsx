// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SellerListing } from "@evone/contracts";
import { PHOTO_STORAGE_DOWN } from "@/lib/upload-photo";
import { focusWhen } from "@/lib/testing/focus-when";
import { ListingPhotos } from "./photos";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const envelope = (data: unknown) => ({ data, meta: { requestId: id } });

it.each(["the browser cannot reach storage", "the API cannot reach storage"])(
  "says so and retries the same file when %s",
  async (outage) => {
    let down = true;
    const api = outage.startsWith("the API");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (down && !api) throw new TypeError("Failed to fetch");
        return new Response(null, { status: 200 });
      }),
    );
    const request = vi.fn(async (path: string) => {
      if (path === "/media/presign")
        return envelope({
          id,
          uploadUrl: "https://storage.example.test/put",
          expiresAt: new Date().toISOString(),
          headers: { "Content-Type": "image/png" },
        });
      if (down && api) throw new Error("Service unavailable");
      return envelope({ id, status: "READY" });
    });
    const mutate = vi.fn().mockResolvedValue({});
    render(
      <ListingPhotos
        listing={{ id, version: 1, media: [] } as unknown as SellerListing}
        request={request}
        mutate={mutate}
        onBusy={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Describe the next photo/), {
      target: { value: "DEMO front view" },
    });
    fireEvent.change(screen.getByLabelText(/Upload a vehicle photo/), {
      target: {
        files: [new File(["x"], "a.png", { type: "image/png" })],
      },
    });
    expect((await screen.findByRole("alert")).textContent).toBe(
      PHOTO_STORAGE_DOWN,
    );
    expect(mutate).not.toHaveBeenCalled();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try upload again" }));
    await waitFor(() => expect(mutate).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alert")).toBeNull();
  },
);

it("states the pixel limit and shows why the API rejected a large photo", async () => {
  const rejected =
    "This photo is over 16 megapixels. Resize it and upload it again.";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
  const request = vi.fn(async (path: string) => {
    if (path === "/media/presign")
      return envelope({
        id,
        uploadUrl: "https://storage.example.test/put",
        expiresAt: new Date().toISOString(),
        headers: { "Content-Type": "image/png" },
      });
    throw new Error(rejected);
  });
  const mutate = vi.fn();
  render(
    <ListingPhotos
      listing={{ id, version: 1, media: [] } as unknown as SellerListing}
      request={request}
      mutate={mutate}
      onBusy={() => {}}
    />,
  );
  expect(screen.getByText(/up to 5 MiB and 16 megapixels each/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Describe the next photo/), {
    target: { value: "DEMO front view" },
  });
  fireEvent.change(screen.getByLabelText(/Upload a vehicle photo/), {
    target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
  });
  expect((await screen.findByRole("alert")).textContent).toBe(rejected);
  expect(mutate).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Try upload again" })).toBeNull();
});

it("returns focus to the description after an upload", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
  const request = vi.fn(async (path: string) =>
    path === "/media/presign"
      ? envelope({
          id,
          uploadUrl: "https://storage.example.test/put",
          expiresAt: new Date().toISOString(),
          headers: { "Content-Type": "image/png" },
        })
      : envelope({ id, status: "READY" }),
  );
  render(
    <ListingPhotos
      listing={{ id, version: 1, media: [] } as unknown as SellerListing}
      request={request}
      mutate={vi.fn().mockResolvedValue({})}
      onBusy={() => {}}
    />,
  );
  const description = screen.getByLabelText<HTMLInputElement>(
    /Describe the next photo/,
  );
  expect(document.activeElement).toBe(document.body);
  fireEvent.change(description, { target: { value: "DEMO front view" } });
  fireEvent.change(screen.getByLabelText(/Upload a vehicle photo/), {
    target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(description.value).toBe(""));
  await waitFor(() => expect(document.activeElement).toBe(description));
});

it("has focus on the description as soon as an upload error shows", async () => {
  render(
    <ListingPhotos
      listing={{ id, version: 1, media: [] } as unknown as SellerListing}
      request={vi.fn().mockRejectedValue(new Error("DEMO refused"))}
      mutate={vi.fn()}
      onBusy={() => {}}
    />,
  );
  const description = screen.getByLabelText(/Describe the next photo/);
  fireEvent.change(description, { target: { value: "DEMO front view" } });
  const seen = focusWhen(() => screen.queryByRole("alert"));
  fireEvent.change(screen.getByLabelText(/Upload a vehicle photo/), {
    target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
  });
  expect(await seen).toBe(description);
});

it("keeps focus on the photo when its preview is refreshed", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(
      envelope({
        readUrl: "http://127.0.0.1:4100/synthetic-preview.webp",
        expiresInSeconds: 60,
      }),
    );
  render(
    <ListingPhotos
      listing={
        {
          id,
          version: 1,
          media: [{ id, mediaAssetId: id, position: 0, alt: "DEMO side" }],
        } as unknown as SellerListing
      }
      request={request}
      mutate={vi.fn()}
      onBusy={() => {}}
    />,
  );
  const refresh = await screen.findByRole("button", {
    name: "Refresh preview",
  });
  refresh.focus();
  fireEvent.click(refresh);
  const image = await screen.findByRole("img", { name: "DEMO side" });
  expect(document.activeElement).toBe(image.closest('[tabindex="-1"]'));
});
