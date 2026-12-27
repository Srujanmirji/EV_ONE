import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "./site-header";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const links = () => {
  const html = renderToStaticMarkup(<SiteHeader />);
  return {
    saved: html.includes('href="/saved"'),
    person: /aria-label="Your account"[^>]*href="([^"]+)"/.exec(html)?.[1],
  };
};

const signInOn = () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("AUTH_ENABLED", "true");
  vi.stubEnv("AUTH_PUBLIC_ORIGIN", "https://demo.example");
};

describe("header links only to pages that exist", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("shows neither icon when everything is off", () => {
    vi.stubEnv("ENQUIRIES_ENABLED", "false");
    vi.stubEnv("ACCOUNT_ENABLED", "false");
    expect(links()).toEqual({ saved: false, person: undefined });
  });

  it("needs sign-in as well as the feature flag", () => {
    vi.stubEnv("ENQUIRIES_ENABLED", "true");
    vi.stubEnv("ACCOUNT_ENABLED", "true");
    expect(links()).toEqual({ saved: false, person: undefined });
  });

  it("links the person icon to sign-in when there is no account page", () => {
    signInOn();
    expect(links()).toEqual({ saved: false, person: "/login" });
  });

  it("shows saved listings and the account page once they are on", () => {
    signInOn();
    vi.stubEnv("ENQUIRIES_ENABLED", "true");
    vi.stubEnv("ACCOUNT_ENABLED", "true");
    expect(links()).toEqual({ saved: true, person: "/account" });
  });
});
