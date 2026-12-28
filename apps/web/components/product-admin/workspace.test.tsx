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
import type { AdminProduct } from "@evone/contracts";
import { ProductWorkspace, type ProductRequest } from "./workspace";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const categoryId = "27b7105e-4772-4827-b8a8-04b481e98d11";
const product: AdminProduct = {
  id,
  updatedAt: "2026-12-16T08:00:00.000Z",
  fields: {
    sku: "DEMO-1",
    slug: "demo-cable",
    name: "DEMO cable",
    description: "DEMO synthetic product.",
    categoryId,
    pricePaise: "49900",
    taxClass: "DEMO",
    active: false,
  },
  inventory: { onHand: 10, reserved: 4, version: 3 },
  photos: [],
  compatibility: [],
};
const envelope = (data: unknown) => ({ data, meta: { requestId: id } });
const list = envelope({
  items: [
    {
      id,
      sku: "DEMO-1",
      name: "DEMO cable",
      pricePaise: "49900",
      active: false,
      available: 6,
    },
  ],
  nextCursor: null,
  categories: [{ id: categoryId, name: "DEMO Charging" }],
});
const server = () =>
  vi
    .fn<ProductRequest>()
    .mockImplementation((path) =>
      Promise.resolve(path === "/products" ? list : envelope(product)),
    );
async function open(request: ProductRequest) {
  render(<ProductWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: /DEMO cable/ }));
  await screen.findByRole("heading", { name: "DEMO cable" });
}

afterEach(cleanup);

it("shows a failure with a way to retry", async () => {
  const request = vi
    .fn<ProductRequest>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(list);
  render(<ProductWorkspace request={request} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: /DEMO cable/ });
});

it("sends a rupee price as paise, with the copy's timestamp", async () => {
  const request = server();
  await open(request);
  fireEvent.change(screen.getByLabelText("Price (₹)"), {
    target: { value: "599.50" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/products/${id}`, {
      action: "DETAILS",
      updatedAt: product.updatedAt,
      fields: { ...product.fields, pricePaise: "59950" },
    }),
  );
});

it.each(["0", "abc", ""])("does not send a price of '%s'", async (value) => {
  const request = server();
  await open(request);
  const calls = request.mock.calls.length;
  fireEvent.change(screen.getByLabelText("Price (₹)"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  await screen.findByText(/price above zero/);
  expect(request).toHaveBeenCalledTimes(calls);
});

it("sends stock with the version it was read at", async () => {
  const request = server();
  await open(request);
  fireEvent.change(screen.getByLabelText("Units on hand"), {
    target: { value: "25" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save stock" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/products/${id}`, {
      action: "STOCK",
      version: 3,
      onHand: 25,
    }),
  );
});

it("does not send stock below what is reserved", async () => {
  const request = server();
  await open(request);
  const calls = request.mock.calls.length;
  fireEvent.change(screen.getByLabelText("Units on hand"), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save stock" }));
  await screen.findByText(/already reserved/);
  expect(request).toHaveBeenCalledTimes(calls);
});

it("shows the server's reason when a save is refused", async () => {
  const request = server();
  await open(request);
  request.mockRejectedValueOnce(
    new Error("This product changed elsewhere. Reload it and retry."),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save stock" }));
  await screen.findByText(/changed elsewhere/);
  screen.getByRole("button", { name: "Reload this product" });
});

it("keeps a half-typed description when stock is saved", async () => {
  const request = server();
  await open(request);
  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "DEMO half typed" },
  });
  // Someone else changed the price meanwhile, so the response has a newer copy.
  request.mockImplementation((path) =>
    Promise.resolve(
      path === "/products"
        ? list
        : envelope({
            ...product,
            updatedAt: "2026-12-16T09:00:00.000Z",
            inventory: { onHand: 25, reserved: 4, version: 4 },
          }),
    ),
  );
  fireEvent.change(screen.getByLabelText("Units on hand"), {
    target: { value: "25" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save stock" }));
  await screen.findByText("Stock saved.");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).toBe(
    "DEMO half typed",
  );
});

it("shows each photo, with text when there is no preview or it fails", async () => {
  const url = "http://127.0.0.1:9/local-media/demo.webp";
  const withPhotos = {
    ...product,
    photos: [
      { id: categoryId, alt: "DEMO cable, coiled", previewUrl: url },
      { id, alt: "DEMO plug", previewUrl: null },
    ],
  };
  await open(
    vi
      .fn<ProductRequest>()
      .mockImplementation((path) =>
        Promise.resolve(path === "/products" ? list : envelope(withPhotos)),
      ),
  );

  const image = screen.getByRole("img", { name: "DEMO cable, coiled" });
  expect(image.getAttribute("src")).toBe(url);
  expect(image.getAttribute("width")).toBe("96");
  expect(image.getAttribute("height")).toBe("96");
  expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(screen.getAllByText("No preview")).toHaveLength(1);

  fireEvent.error(image);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getAllByText("No preview")).toHaveLength(2);
  screen.getByText(/open the product again/i);
});
