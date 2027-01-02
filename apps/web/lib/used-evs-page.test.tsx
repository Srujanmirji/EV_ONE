// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Page from "../app/used-evs/(list)/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("keeps what was entered in the form when the filters are refused", async () => {
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4000");
  vi.stubGlobal("fetch", async () =>
    Response.json({
      data: [
        {
          id: "7f088e6e-32fd-4086-af08-0aef72dabef2",
          slug: "demo-motors",
          name: "DEMO Motors",
          vehicleTypes: ["CAR"],
          isDemo: true,
        },
      ],
      meta: { requestId: "7f088e6e-32fd-4086-af08-0aef72dabef2" },
    }),
  );
  render(
    await Page({
      searchParams: Promise.resolve({
        brandSlug: "demo-motors",
        modelSlug: "demo-hatch",
        city: "DEMO Pune",
        minPriceInr: "900000",
        maxPriceInr: "5 lakh",
        sort: "YEAR_DESC",
      }),
    }),
  );

  expect(screen.getByText("These filters are not valid")).toBeTruthy();
  // jsdom gives <search> no role, so it is found by its label.
  const form = screen.getByLabelText("Listing filters");
  expect(
    Object.fromEntries(new FormData(form.querySelector("form")!)),
  ).toMatchObject({
    brandSlug: "demo-motors",
    modelSlug: "demo-hatch",
    city: "DEMO Pune",
    minPriceInr: "900000",
    maxPriceInr: "5 lakh",
    sort: "YEAR_DESC",
  });
});
