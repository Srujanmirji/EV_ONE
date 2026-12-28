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
import { listingValues } from "@/lib/sell/values";
import { VehiclePicker } from "./vehicle-picker";

afterEach(cleanup);

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";

it("keeps focus in the picker when the catalogue is retried", async () => {
  const listing = {
    id,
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
    canonical: { brandId: id, modelSlug: "" },
  } as unknown as SellerListing;
  const page = {
    data: [],
    page: { nextCursor: null, hasMore: false },
    meta: { requestId: id },
  };
  let down = true;
  const request = vi.fn(async (path: string) => {
    if (path === "/brands") return { data: [], meta: { requestId: id } };
    if (down) throw new Error("offline");
    return page;
  });
  render(
    <VehiclePicker
      listing={listing}
      values={listingValues(listing)}
      change={() => {}}
      request={request}
    />,
  );
  const retry = await screen.findByRole("button", { name: "Retry catalogue" });
  down = false;
  retry.focus();
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(document.activeElement).toBe(screen.getByLabelText("Brand"));
});
