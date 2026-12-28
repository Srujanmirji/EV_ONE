// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import type { SellerListing } from "@evone/contracts";
import { SellerApiError } from "@/lib/sell/request";
import type { SellerRequest } from "@/lib/sell/request";
import { focusWhen } from "@/lib/testing/focus-when";
import { SellWorkspace } from "./workspace";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const variantId = "27b7105e-4772-4827-b8a8-04b481e98d11";
const brandId = "27b7105e-4772-4827-b8a8-04b481e98d12";
const modelId = "27b7105e-4772-4827-b8a8-04b481e98d13";
const photoId = "27b7105e-4772-4827-b8a8-04b481e98d14";
const assetId = "27b7105e-4772-4827-b8a8-04b481e98d15";

function blankListing(): SellerListing {
  return {
    id,
    slug: `demo-${id}`,
    version: 1,
    status: "DRAFT",
    updatedAt: "2026-11-05T08:00:00.000Z",
    fields: {
      preferredVehicleType: null,
      variantId: null,
      year: null,
      odometerKm: null,
      city: null,
      askingPricePaise: null,
      ownershipCount: null,
      conditionNotes: null,
    },
    canonical: null,
    media: [],
    reviewReason: null,
  };
}

function completeListing(): SellerListing {
  return {
    id,
    slug: `demo-${id}`,
    version: 2,
    status: "DRAFT",
    updatedAt: "2026-11-05T08:00:00.000Z",
    fields: {
      preferredVehicleType: "SCOOTER",
      variantId,
      year: 2024,
      odometerKm: 1200,
      city: "DEMO City",
      askingPricePaise: "12500000",
      ownershipCount: 1,
      conditionNotes: "DEMO synthetic condition; no personal information.",
    },
    canonical: {
      brand: "DEMO Brand",
      brandId,
      brandSlug: "demo-brand",
      model: "DEMO Scooter",
      modelId,
      modelSlug: "demo-scooter",
      variant: "DEMO Standard",
      vehicleType: "SCOOTER",
    },
    media: [
      {
        id: photoId,
        mediaAssetId: assetId,
        position: 0,
        alt: "DEMO scooter side profile",
      },
    ],
    reviewReason: null,
  };
}

const envelope = (data: unknown) => ({ data, meta: { requestId: id } });
const list = (items: SellerListing[]) =>
  envelope({
    items: items.map((item) => ({
      id: item.id,
      status: item.status,
      version: item.version,
      label: item.canonical
        ? `${item.canonical.model} · ${item.canonical.variant}`
        : null,
      updatedAt: item.updatedAt,
    })),
    nextCursor: null,
  });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows actionable initial failure and retries to the empty draft state", async () => {
  const request = vi
    .fn<SellerRequest>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(list([]));
  render(<SellWorkspace request={request} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry drafts" }));
  await screen.findByText("No drafts yet");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the unconfirmed-change warning after the list reloads", async () => {
  const live: SellerListing = { ...completeListing(), status: "PUBLISHED" };
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation((_path, method = "GET") =>
      method === "POST"
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(list([live])),
    );
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Take down" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, take it down" }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  await waitFor(() =>
    expect(screen.queryByText("Loading your drafts")).toBeNull(),
  );
  expect(screen.getByRole("alert").textContent).toContain(
    "We could not confirm that change.",
  );
});

it.each([
  ["after a staff takedown", "DEMO: reported as misleading."],
  ["after the seller's own archive", null],
])("opens an archived listing read-only %s", async (_case, reviewReason) => {
  const archived: SellerListing = {
    ...completeListing(),
    status: "ARCHIVED",
    reviewReason,
    ...(reviewReason ? { reviewDecision: "TAKE_DOWN" as const } : {}),
  };
  const request = vi.fn<SellerRequest>().mockImplementation((path) => {
    if (path === "/seller/listings") return Promise.resolve(list([archived]));
    if (path === `/media/${assetId}/read-url`)
      return Promise.resolve(
        envelope({
          readUrl: "http://127.0.0.1:4100/synthetic-preview.webp",
          expiresInSeconds: 60,
        }),
      );
    return Promise.resolve(envelope(archived));
  });
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  await screen.findByRole("heading", { name: "Submitted draft" });
  if (reviewReason)
    screen.getByText(`Taken down by EVONE staff: ${reviewReason}`);
  else expect(screen.queryByText(/Taken down by EVONE staff/)).toBeNull();
  expect(screen.queryByText(/Changes requested/)).toBeNull();
  screen.getByText(/choose Edit and relist/);
});

it.each([
  ["TAKE_DOWN", "Taken down by EVONE staff"],
  ["REJECT", "Changes requested"],
] as const)("names a draft's %s decision", async (reviewDecision, label) => {
  const draft: SellerListing = {
    ...completeListing(),
    reviewReason: "DEMO: reported as misleading.",
    reviewDecision,
  };
  const request = vi.fn<SellerRequest>().mockImplementation((path) => {
    if (path === "/seller/listings") return Promise.resolve(list([draft]));
    if (path === `/media/${assetId}/read-url`)
      return Promise.resolve(
        envelope({
          readUrl: "http://127.0.0.1:4100/synthetic-preview.webp",
          expiresInSeconds: 60,
        }),
      );
    return Promise.resolve(envelope(draft));
  });
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open draft" }));
  expect(
    await screen.findByText(`${label}: DEMO: reported as misleading.`),
  ).toBeTruthy();
});

it("validates step 1, preserves values on save conflict and reloads the saved draft", async () => {
  const initial = blankListing();
  const saved: SellerListing = {
    ...initial,
    version: 2,
    fields: { ...initial.fields, preferredVehicleType: "CAR" },
  };
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation((path, method = "GET") => {
      if (path === "/seller/listings") return Promise.resolve(list([]));
      if (path === "/listings" && method === "POST")
        return Promise.resolve(envelope(initial));
      if (path === `/listings/${id}` && method === "PATCH")
        return Promise.reject(
          new SellerApiError(
            409,
            "This draft changed. Reload the saved revision before continuing.",
          ),
        );
      return Promise.resolve(envelope(saved));
    });
  render(<SellWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  fireEvent.click(screen.getByRole("button", { name: "Start a draft" }));
  await screen.findByRole("heading", { name: "Vehicle type" });

  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  expect(
    await screen.findAllByText("Choose the vehicle type."),
  ).not.toHaveLength(0);

  fireEvent.change(screen.getByLabelText("Vehicle type"), {
    target: { value: "SCOOTER" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  await screen.findByText(
    "This draft changed. Reload the saved revision before continuing.",
  );
  expect(
    (screen.getByLabelText("Vehicle type") as HTMLSelectElement).value,
  ).toBe("SCOOTER");

  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Reload saved draft" }));
  await screen.findByRole("heading", { name: "Model & variant" });
  fireEvent.click(screen.getByRole("button", { name: "1. Vehicle type" }));
  await waitFor(() =>
    expect(
      (screen.getByLabelText("Vehicle type") as HTMLSelectElement).value,
    ).toBe("CAR"),
  );
});

it("requires revision-bound seller declaration, renders private preview and submits for moderation", async () => {
  const ready = completeListing();
  const submitted: SellerListing = {
    ...ready,
    version: 3,
    status: "PENDING_REVIEW",
  };
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation((path, method = "GET") => {
      if (path === "/seller/listings") return Promise.resolve(list([ready]));
      if (path === `/media/${assetId}/read-url`)
        return Promise.resolve(
          envelope({
            readUrl: "http://127.0.0.1:4100/synthetic-preview.webp",
            expiresInSeconds: 60,
          }),
        );
      if (path === `/listings/${id}/submit` && method === "POST")
        return Promise.resolve(envelope(submitted));
      return Promise.resolve(envelope(ready));
    });
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open draft" }));
  await screen.findByRole("heading", { name: "Seller & privacy" });

  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  expect(
    await screen.findAllByText(
      "Confirm the seller declaration before continuing.",
    ),
  ).not.toHaveLength(0);

  fireEvent.click(
    screen.getByLabelText(/I am authorized to offer this vehicle/),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  await screen.findByText("Private preview · Demo data");
  expect(
    (
      await screen.findByRole("img", { name: "DEMO scooter side profile" })
    ).getAttribute("referrerpolicy"),
  ).toBe("no-referrer");

  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  await screen.findByRole("heading", { name: "Submit" });
  fireEvent.click(
    screen.getByRole("button", { name: "Submit for moderation" }),
  );
  await screen.findByText(
    "Submitted for moderation. Editing is paused until a decision.",
  );
  expect(request).toHaveBeenCalledWith(`/listings/${id}/submit`, "POST", {
    version: 2,
    sellerDeclaration: true,
  });
});

it("does not call a real listing demo data in the private preview", async () => {
  const real: SellerListing = {
    ...completeListing(),
    slug: `ev-${id}`,
  };
  const request = vi.fn<SellerRequest>().mockImplementation((path) => {
    if (path === "/seller/listings") return Promise.resolve(list([real]));
    if (path === `/media/${assetId}/read-url`)
      return Promise.resolve(
        envelope({
          readUrl: "http://127.0.0.1:4100/synthetic-preview.webp",
          expiresInSeconds: 60,
        }),
      );
    return Promise.resolve(envelope(real));
  });
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open draft" }));
  fireEvent.click(
    await screen.findByLabelText(/I am authorized to offer this vehicle/),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  await screen.findByRole("heading", { name: "Private preview", level: 3 });
  expect(screen.queryByText(/demo data/i)).toBeNull();
});

it.each([
  ["Mark as sold", "Yes, it is sold", "MARK_SOLD", "SOLD"],
  ["Take down", "Yes, take it down", "ARCHIVE", "ARCHIVED"],
] as const)(
  "asks before '%s' and sends the listing's version",
  async (label, confirmLabel, action, status) => {
    const live: SellerListing = { ...completeListing(), status: "PUBLISHED" };
    let current = live;
    const request = vi
      .fn<SellerRequest>()
      .mockImplementation((path, method = "GET") => {
        if (path === `/listings/${id}/status` && method === "POST") {
          current = { ...live, status, version: 3 };
          return Promise.resolve(envelope(current));
        }
        return Promise.resolve(list([current]));
      });
    render(<SellWorkspace request={request} />);
    fireEvent.click(await screen.findByRole("button", { name: label }));
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: confirmLabel }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(`/listings/${id}/status`, "POST", {
        action,
        version: 2,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: label })).toBeNull(),
    );
  },
);

it("offers no actions on a sold listing", async () => {
  const sold: SellerListing = { ...completeListing(), status: "SOLD" };
  const request = vi.fn<SellerRequest>().mockResolvedValue(list([sold]));
  render(<SellWorkspace request={request} />);
  await screen.findByText(/^Sold/);
  expect(screen.queryByRole("button", { name: /Edit|Open|Take down/ })).toBe(
    null,
  );
});

it("offers only approved dealers and creates the draft for the chosen one", async () => {
  const dealer = (dealerId: string, displayName: string, status: string) => ({
    dealerId,
    displayName,
    legalName: null,
    city: "DEMO City",
    status,
    reviewReason: null,
    verification: null,
    role: "STAFF",
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          envelope([
            dealer(brandId, "DEMO Approved", "APPROVED"),
            dealer(modelId, "DEMO Waiting", "PENDING"),
          ]),
        ),
      ),
  );
  const request = vi
    .fn()
    .mockImplementation(async (path: string) =>
      path === "/listings" ? envelope(blankListing()) : list([]),
    );
  render(<SellWorkspace request={request} />);
  const select = await screen.findByLabelText("Sell as");
  expect(screen.queryByRole("option", { name: "DEMO Waiting" })).toBeNull();
  fireEvent.change(select, { target: { value: brandId } });
  const start = screen.getByRole("button", { name: "Start a draft" });
  await waitFor(() => expect(start).toHaveProperty("disabled", false));
  fireEvent.click(start);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("/listings", "POST", {
      dealerId: brandId,
    }),
  );
});

it("moves focus to the step on open and back to the list on return", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(envelope([]))),
  );
  const request = vi
    .fn()
    .mockImplementation(async (path: string) =>
      path === "/listings" ? envelope(blankListing()) : list([]),
    );
  render(<SellWorkspace request={request} />);
  const start = await screen.findByRole("button", { name: "Start a draft" });
  await waitFor(() => expect(start).toHaveProperty("disabled", false));
  fireEvent.click(start);
  const step = await screen.findByRole("heading", { name: "Vehicle type" });
  await waitFor(() => expect(document.activeElement).toBe(step));
  fireEvent.click(screen.getByRole("button", { name: "Your drafts" }));
  const list_ = await screen.findByRole("heading", { name: "Your listings" });
  await waitFor(() => expect(document.activeElement).toBe(list_));
});

it("leaves focus alone when the page loads on a draft", async () => {
  const request = vi
    .fn()
    .mockImplementation(async (path: string) =>
      path === `/listings/${id}` ? envelope(blankListing()) : list([]),
    );
  render(<SellWorkspace request={request} initialDraftId={id} />);
  await screen.findByRole("heading", { name: "Vehicle type" });
  expect(document.activeElement).toBe(document.body);
});

it("keeps the declaration ticked when the city is still being saved", async () => {
  let row = completeListing();
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation((path, method = "GET", body) => {
      if (path === "/seller/listings") return Promise.resolve(list([row]));
      if (method === "PATCH") {
        const { fields } = body as Pick<SellerListing, "fields">;
        row = { ...row, version: row.version + 1, fields };
      }
      return Promise.resolve(envelope(row));
    });
  render(<SellWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open draft" }));
  await screen.findByRole("heading", { name: "Seller & privacy" });
  const box = screen.getByLabelText<HTMLInputElement>(
    /I am authorized to offer this vehicle/,
  );

  fireEvent.change(screen.getByLabelText(/Vehicle city/), {
    target: { value: "DEMO Town" },
  });
  fireEvent.click(box);
  await waitFor(() => expect(row.version).toBe(3));
  await waitFor(() => expect(box.checked).toBe(true));

  // A later edit still needs a fresh confirmation.
  fireEvent.change(screen.getByLabelText(/Vehicle city/), {
    target: { value: "DEMO Village" },
  });
  await waitFor(() => expect(row.version).toBe(4), { timeout: 3000 });
  await waitFor(() => expect(box.checked).toBe(false));
});

const noDealers = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(envelope([]))),
  );

it("has focus on the new step as soon as a draft opens", async () => {
  noDealers();
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation(async (path) =>
      path === "/listings" ? envelope(blankListing()) : list([]),
    );
  render(<SellWorkspace request={request} />);
  const start = await screen.findByRole("button", { name: "Start a draft" });
  await waitFor(() => expect(start).toHaveProperty("disabled", false));
  const step = () => screen.queryByRole("heading", { name: "Vehicle type" });
  const seen = focusWhen(step);
  fireEvent.click(start);
  expect(await seen).toBe(step());
});

it.each([
  ["the list", undefined, "Your listings"],
  ["a linked draft", id, "Vehicle type"],
])(
  "keeps focus off the page body after retrying %s",
  async (_, draftId, title) => {
    noDealers();
    const request = vi
      .fn<SellerRequest>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (path) =>
        path === `/listings/${id}` ? envelope(blankListing()) : list([]),
      );
    render(<SellWorkspace request={request} initialDraftId={draftId} />);
    const retry = await screen.findByRole("button", { name: "Retry drafts" });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    const heading = await screen.findByRole("heading", { name: title });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  },
);

it("moves focus to the step when a failed save is retried", async () => {
  noDealers();
  const saved = blankListing();
  saved.fields.preferredVehicleType = "SCOOTER";
  saved.version = 2;
  const request = vi
    .fn<SellerRequest>()
    .mockImplementation(async (path, method = "GET") => {
      if (path === "/seller/listings") return list([]);
      if (method === "POST") return envelope(blankListing());
      return envelope(saved);
    });
  render(<SellWorkspace request={request} />);
  await screen.findByText("No drafts yet");
  fireEvent.click(screen.getByRole("button", { name: "Start a draft" }));
  const step = await screen.findByRole("heading", { name: "Vehicle type" });
  request.mockRejectedValueOnce(new Error("offline"));
  fireEvent.change(screen.getByLabelText("Vehicle type"), {
    target: { value: "SCOOTER" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  const retry = await screen.findByRole("button", { name: "Retry save" });
  retry.focus();
  fireEvent.click(retry);
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Retry save" })).toBeNull(),
  );
  expect(document.activeElement).toBe(step);
});
