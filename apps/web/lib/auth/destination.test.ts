import { expect, it } from "vitest";
import { destinationLabel, loginHref, parseDestination } from "./destination";

it("accepts a listing page and the workspace paths", () => {
  for (const path of [
    "/used-evs/demo-listing-1",
    `/used-evs/${"a".repeat(160)}`,
    "/account",
    "/saved",
    "/admin/audit",
    "/admin/listing-reports",
  ])
    expect(parseDestination(path)).toBe(path);
});

it("rejects everything else", () => {
  for (const value of [
    "//evil.example",
    "https://evil.example/used-evs/demo",
    "//evil.example/used-evs/demo",
    "/\\evil.example",
    "\\\\evil.example",
    "/used-evs\\demo",
    "/used-evs/demo\\..",
    "/used-evs/%2F%2Fevil.example",
    "/used-evs/demo%2fadmin",
    "%2Fused-evs%2Fdemo",
    "/used-evs/demo?next=//evil.example",
    "/used-evs/demo#top",
    "/used-evs/../admin",
    "/used-evs/demo/",
    "/used-evs/Demo",
    "/used-evs/demo\n",
    "/used-evs/",
    "/used-evs",
    `/used-evs/${"a".repeat(161)}`,
    "/account?x=1",
    "constructor",
    "__proto__",
    "",
    ["/account"],
    undefined,
    null,
  ])
    expect(parseDestination(value), JSON.stringify(value)).toBeUndefined();
});

it("keeps a report's listing through sign-in, and nothing else", () => {
  const linked =
    "/admin/listings?listing=27b7105e-4772-4827-b8a8-04b481e98d0f" as const;
  expect(parseDestination(linked)).toBe(linked);
  expect(destinationLabel(linked)).toBe("Continue to listing review");
  for (const bad of [
    "/admin/listings?listing=",
    "/admin/listings?listing=abc",
    `${linked}&next=//evil.example`,
    `${linked}#top`,
    `${linked}\n`,
    "/admin/listings?x=27b7105e-4772-4827-b8a8-04b481e98d0f",
  ])
    expect(parseDestination(bad), bad).toBeUndefined();
});

it("names each destination and links to sign-in with it", () => {
  expect(destinationLabel("/used-evs/demo")).toBe("Continue to the listing");
  expect(destinationLabel("/admin/audit")).toBe("Continue to audit log");
  expect(destinationLabel("/admin/listing-reports")).toBe(
    "Continue to listing reports",
  );
  expect(loginHref("/used-evs/demo")).toEqual({
    pathname: "/login",
    query: { next: "/used-evs/demo" },
  });
  expect(loginHref(undefined)).toBe("/login");
});

it("returns to a charging station, and to nothing else under it", () => {
  const station = parseDestination("/charging/demo-one")!;
  expect(station).toBe("/charging/demo-one");
  expect(destinationLabel(station)).toBe("Continue to the station");
  for (const value of [
    "/charging",
    "/charging/",
    "/charging/demo-one/reports",
    "/charging/demo-one?next=//evil.example",
    "/charging/DEMO",
    "/charging/..",
    `/charging/${"a".repeat(65)}`,
  ])
    expect(parseDestination(value), value).toBeUndefined();
});
