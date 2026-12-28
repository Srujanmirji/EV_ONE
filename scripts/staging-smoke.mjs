#!/usr/bin/env node
// Read-only smoke checks for a deployed (or local production-mode) EVONE.
// Sends GET requests only, signs in nowhere and prints paths, never hosts.
//
//   node scripts/staging-smoke.mjs <webUrl> <apiUrl> [--enabled=AUTH,NAME,...]
//
// Without --enabled every workspace and sign-in must answer 404 (runbook
// section 5). After section 7, list AUTH and the flags you set, by the names in
// apps/api/.env.example. Exit code: 0 all passed, 1 a check failed, 2 usage.
// If Vercel Deployment Protection is on, set VERCEL_AUTOMATION_BYPASS_SECRET.

const ID = "00000000-0000-4000-8000-000000000000";
const MISSING = "smoke-no-such-record";

// Per flag: web pages, the API route behind them, and the web gateway.
const WORKSPACES = {
  ACCOUNT_ENABLED: [["/account"], "me/consents", "/account/api/consents"],
  ARTICLE_EDITOR_ENABLED: [
    ["/admin/articles"],
    "admin/articles",
    "/admin/articles/api",
  ],
  AUDIT_ADMIN_ENABLED: [
    ["/admin/audit"],
    "admin/audit-events",
    "/admin/audit/api",
  ],
  CART_ENABLED: [["/cart"], "cart", "/cart/api"],
  CATALOGUE_EDITOR_ENABLED: [
    ["/admin/catalogue"],
    "admin/catalogue/drafts",
    "/admin/catalogue/api/drafts",
  ],
  CHARGING_ENABLED: [
    ["/admin/charger-reports"],
    "admin/charger-reports",
    "/admin/charger-reports/api",
  ],
  CHECKOUT_ENABLED: [
    ["/checkout", "/orders", "/admin/orders"],
    "orders",
    "/checkout/api/orders",
  ],
  DEALERS_ENABLED: [
    ["/dealer", "/admin/dealers"],
    "dealer/me",
    "/dealer/api/me",
  ],
  DELETION_ADMIN_ENABLED: [
    ["/admin/deletion-requests"],
    "admin/deletion-requests",
    "/admin/deletion-requests/api",
  ],
  ENQUIRIES_ENABLED: [
    ["/saved", "/seller/enquiries"],
    "me/favourites",
    "/saved/api",
  ],
  FINANCE_LEADS_ENABLED: [
    ["/admin/finance"],
    "admin/finance-leads",
    "/admin/finance/api",
  ],
  LISTING_REVIEW_ENABLED: [
    ["/admin/listings", "/admin/listing-reports"],
    "admin/listings",
    "/admin/listings/api",
  ],
  // /sell is public either way (it says "not open yet" while off).
  LOCAL_SELL_ENABLED: [[], "seller/listings", "/sell/api/seller/listings"],
  PRODUCT_ADMIN_ENABLED: [
    ["/admin/products"],
    "admin/products",
    "/admin/products/api/products",
  ],
  VERIFICATION_ADMIN_ENABLED: [
    ["/admin/verifications"],
    "admin/verifications",
    "/admin/verifications/api/verifications",
  ],
};

const PUBLIC_PAGES = [
  "/",
  "/used-evs",
  "/evs",
  "/accessories",
  "/news",
  "/calculator",
  "/compare",
  "/sell",
  "/charging",
  "/finance",
  "/terms",
  "/privacy",
  "/support",
];

// The pilot sells nothing, so these cannot be listed in --enabled.
const STAYS_OFF = ["CART_ENABLED", "CHECKOUT_ENABLED"];

// Public pages that must say so while their flag is off. The workspace checks
// below cannot see a web flag that is on while sign-in is off.
const SAYS_OFF = {
  "/charging": [
    "CHARGING_ENABLED",
    "Charging station data is not available yet.",
  ],
  "/finance": [
    "FINANCE_LEADS_ENABLED",
    "Loan and insurance services are not offered.",
  ],
};

function usage(message) {
  console.error(
    `${message}\nUsage: node scripts/staging-smoke.mjs <webUrl> <apiUrl> [--enabled=AUTH,NAME,...]`,
  );
  process.exit(2);
}

const args = process.argv.slice(2);
const options = args.filter((a) => a.startsWith("--"));
const positional = args.filter((a) => !a.startsWith("--"));
if (positional.length !== 2) usage("Two URLs are required.");
const enabled = new Set();
for (const option of options) {
  if (!option.startsWith("--enabled=")) usage(`Unknown option ${option}`);
  for (const name of option.slice(10).split(",").filter(Boolean)) {
    if (name !== "AUTH" && (!WORKSPACES[name] || STAYS_OFF.includes(name)))
      usage(`Cannot expect ${name} to be enabled.`);
    enabled.add(name);
  }
}
if (enabled.size && !enabled.has("AUTH"))
  usage("Workspaces need sign-in: add AUTH to --enabled.");

const [web, api] = positional.map((value) => {
  const url = URL.parse(value);
  if (!url || !/^https?:$/.test(url.protocol) || url.href !== `${url.origin}/`)
    usage("Each URL must be a bare http(s) origin.");
  return url;
});
const loopback = (url) => ["127.0.0.1", "localhost"].includes(url.hostname);
const hosted = !loopback(web);

let failed = 0;
let passed = 0;
function check(label, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `  (${detail})` : ""}`,
  );
}

async function get(base, path) {
  const headers = {};
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (base === web && bypass) headers["x-vercel-protection-bypass"] = bypass;
  try {
    const response = await fetch(new URL(path, base), {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    return {
      status: response.status,
      headers: response.headers,
      body: await response.text(),
    };
  } catch (error) {
    // The cause code only: messages can carry the host name.
    const why = error.cause?.code ?? error.name;
    return { status: 0, headers: new Headers(), body: "", why };
  }
}
const got = (r) => (r.status ? `got ${r.status}` : `no response: ${r.why}`);
const json = (r) => {
  try {
    return JSON.parse(r.body);
  } catch {
    return null;
  }
};
async function expect(base, path, statuses, label) {
  const response = await get(base, path);
  check(
    `${label} ${path} -> ${statuses.join("/")}`,
    statuses.includes(response.status),
    got(response),
  );
  return response;
}

console.log("Transport");
for (const [name, url] of [
  ["web", web],
  ["api", api],
])
  check(
    `${name} uses https (or is loopback)`,
    url.protocol === "https:" || loopback(url),
  );

// Stop early rather than printing a hundred failures for one cause.
const home = await get(web, "/");
if (home.status !== 200 || !home.body.includes("EVONE")) {
  check(
    "web / is an EVONE page",
    false,
    `${got(home)}; if this is Vercel Deployment Protection, set VERCEL_AUTOMATION_BYPASS_SECRET`,
  );
  process.exit(1);
}
if (hosted) {
  const plain = new URL(web);
  plain.protocol = "http:";
  const redirect = await get(plain, "/");
  check(
    "web redirects http to https",
    [301, 308].includes(redirect.status) &&
      redirect.headers.get("location")?.startsWith("https://"),
    got(redirect),
  );
}

console.log("\nAPI health");
const live = await expect(api, "/api/v1/health/live", [200], "api");
check("liveness reports ok", json(live)?.data?.status === "ok");
const ready = await expect(api, "/api/v1/health/ready", [200], "api");
const report = json(ready)?.data;
check(
  "readiness reports ready and not draining",
  report?.status === "ready" && report?.draining === false,
  JSON.stringify(report),
);
check(
  "health responses are not cached",
  [live, ready].every((r) => r.headers.get("cache-control") === "no-store"),
);
check("api sends no x-powered-by", !ready.headers.has("x-powered-by"));
console.log("INFO  the API sets no security headers of its own (evidence 70)");

console.log("\nWeb security headers");
const header = (name) => home.headers.get(name) ?? "";
const csp = header("content-security-policy");
for (const directive of [
  "default-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
])
  check(`CSP has ${directive}`, csp.includes(directive));
check("CSP has no 'unsafe-eval' or ws:", !/unsafe-eval|\bws:/.test(csp));
if (hosted) {
  // Both depend on PUBLIC_WEB_URL being set when the web app was BUILT.
  check("CSP upgrades insecure requests", csp.includes("upgrade-insecure"));
  check("CSP allows no loopback source", !/127\.0\.0\.1|localhost/.test(csp));
}
for (const [name, ok] of [
  ["x-content-type-options", (v) => v === "nosniff"],
  ["x-frame-options", (v) => v === "DENY"],
  ["referrer-policy", (v) => v === "strict-origin-when-cross-origin"],
  ["permissions-policy", (v) => v.includes("camera=()")],
  ["cross-origin-opener-policy", (v) => v === "same-origin"],
  [
    "strict-transport-security",
    (v) => Number(/max-age=(\d+)/.exec(v)?.[1]) >= 31536000,
  ],
])
  check(name, ok(header(name)), `value: ${header(name) || "missing"}`);
check("web sends no x-powered-by", !home.headers.has("x-powered-by"));

console.log("\nPublic pages: 200, noindex, no outage state");
const noindex = (html) =>
  /<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html);
const signIn = enabled.has("AUTH");
for (const path of PUBLIC_PAGES) {
  const page = path === "/" ? home : await expect(web, path, [200], "page");
  check(`${path} is noindex`, noindex(page.body));
  check(
    `${path} shows no outage message`,
    !/unavailable right now|We could not load/i.test(page.body),
  );
  const [flag, words] = SAYS_OFF[path] ?? [];
  if (flag && !enabled.has(flag))
    check(`${path} says it is not available`, page.body.includes(words));
}
const robots = await expect(web, "/robots.txt", [200], "file");
check("robots.txt disallows everything", /^Disallow: \/$/m.test(robots.body));
const sitemap = await expect(web, "/sitemap.xml", [200], "file");
const locations = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)];
check(
  "sitemap URLs use this web origin (PUBLIC_WEB_URL)",
  locations.length > 0 &&
    locations.every(([, loc]) => loc.startsWith(`${web.origin}/`)),
);
const canonical = /<link rel="canonical" href="([^"]+)"/.exec(
  (await get(web, "/evs")).body,
)?.[1];
check(
  "canonical URL uses this web origin",
  canonical?.startsWith(`${web.origin}/`),
);

console.log("\nUnknown records are real 404s (also proves web reaches API)");
for (const path of [
  `/used-evs/${MISSING}`,
  `/accessories/${MISSING}`,
  `/news/${MISSING}`,
  `/evs/${MISSING}/${MISSING}`,
  `/sellers/${ID}`,
  `/dealers/${ID}`,
  `/${MISSING}`,
])
  await expect(web, path, [404], "page");

console.log("\nPublic API reads");
for (const path of ["brands", "models", "listings", "products", "articles"]) {
  const response = await expect(api, `/api/v1/${path}`, [200], "api");
  // Demo rows are hidden only when the API runs with NODE_ENV=production.
  check(
    `${path} returns no demo records`,
    !response.body.includes('"isDemo":true'),
  );
}

console.log(`\nSign-in (expected ${signIn ? "ON" : "OFF"})`);
await expect(web, "/login", [signIn ? 200 : 404], "page");
const session = await expect(
  web,
  "/auth/email/session",
  [signIn ? 200 : 404],
  "web",
);
if (signIn)
  check(
    "anonymous session is not signed in",
    json(session)?.authenticated === false,
  );
// Never reachable directly: unrouted when off, needs the proxy secret when on.
await expect(api, "/api/v1/dev/email-auth/session", [401, 403, 404], "api");

console.log("\nPrivate routes without a session");
for (const path of ["auth/session", `media/${ID}/read-url`])
  await expect(api, `/api/v1/${path}`, [401], "api");
for (const [flag, [pages, route, gateway]] of Object.entries(WORKSPACES)) {
  const on = enabled.has(flag);
  console.log(`-- ${flag} (expected ${on ? "ON" : "OFF"})`);
  // 401 also proves the API has the flag: an unset one answers 404.
  await expect(api, `/api/v1/${route}`, [on ? 401 : 404], "api");
  await expect(web, gateway, on ? [401] : [404], "gateway");
  for (const path of pages) {
    const page = await expect(web, path, [on ? 200 : 404], "page");
    if (on) check(`${path} is noindex`, noindex(page.body));
  }
}

console.log(
  `\n${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`,
);
process.exitCode = failed ? 1 : 0;
