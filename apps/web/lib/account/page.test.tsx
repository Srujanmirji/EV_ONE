import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import AccountPage from "../../app/account/page";

vi.mock("./config", () => ({ accountEnabled: () => true }));
vi.mock("../../components/account/account", () => ({
  AccountSession: ({ links }: { links: { href: string; label: string }[] }) =>
    links.map((link) => `${link.label}: ${link.href}`).join(", "),
}));

afterEach(() => vi.unstubAllEnvs());

// /orders answers 404 while checkout is off.
it.each([
  ["true", true],
  ["false", false],
])("with CHECKOUT_ENABLED=%s, links to orders: %s", (flag, linked) => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
  vi.stubEnv("CHECKOUT_ENABLED", flag);
  const html = renderToStaticMarkup(<AccountPage />);
  expect(html.includes("Your orders: /orders")).toBe(linked);
});
