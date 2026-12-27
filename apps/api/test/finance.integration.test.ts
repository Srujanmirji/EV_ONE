import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AccountExportResponse,
  AdminFinanceLeadListResponse,
  AdminFinanceLeadResponse,
  ErrorEnvelope,
  financeConsentText,
  FinanceLeadListResponse,
  FinanceLeadResponse,
  FinancePartnerListResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  MAX_ATTEMPTS,
  partnerAdapters,
  sweepFinance,
  type LeadMessage,
} from "../src/finance/dispatch.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string;
const users: Record<string, string> = {};
const partners: Record<string, string> = {};
const subject = (actor: string) => `finance_${run}_${actor}`;
const email: Record<string, string> = {};

const call = (method: string, path: string, actor?: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      ...(actor ? sessionHeaders(subject(actor)) : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

async function makeUser(name: string, role: "USER" | "ADMIN" = "USER") {
  await seedSessions(db, subject(name));
  email[name] = (
    await db.authUser.findUniqueOrThrow({ where: { id: subject(name) } })
  ).email;
  users[name] = (
    await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(name),
        status: "ACTIVE",
        roles: { create: { role, scopeType: "GLOBAL" } },
      },
    })
  ).id;
}

const partner = async (
  name: string,
  data: {
    status?: "APPROVED" | "PENDING" | "SUSPENDED";
    purposes?: ("LOAN" | "INSURANCE")[];
  } = {},
) => {
  partners[name] = (
    await db.financePartner.create({
      data: {
        name: `DEMO ${run} ${name}`,
        adapter: "fake",
        status: data.status ?? "APPROVED",
        purposes: data.purposes ?? ["LOAN", "INSURANCE"],
      },
    })
  ).id;
};

const loan = (...names: string[]) => ({
  contactName: "Synthetic Person",
  contactPhone: "9000000001",
  city: "Testville",
  loanAmountPaise: 50_000_000,
  tenureMonths: 36,
  consentVersion: "finance-draft-1",
  consents: names.map((name) => ({
    partnerId: partners[name]!,
    consent: true,
  })),
});

const submit = async (actor: string, ...names: string[]) => {
  const res = await call("POST", "/finance/leads/loan", actor, loan(...names));
  expect(res.status).toBe(200);
  return FinanceLeadResponse.parse(await res.json()).data;
};
const stored = (leadId: string) =>
  db.financeLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { consents: true, events: { orderBy: { createdAt: "asc" } } },
  });
const events = async (leadId: string, type: string) =>
  (await stored(leadId)).events.filter((event) => event.type === type);
const due = (leadId: string) =>
  db.financeConsent.updateMany({
    where: { leadId },
    data: { nextAttemptAt: new Date(0) },
  });
/** Runs the sweep and returns what reached the partner for these leads. */
async function sweep(fail = false) {
  const received: LeadMessage[] = [];
  await sweepFinance(db, {
    fake: (lead) => {
      received.push(lead);
      return fail
        ? Promise.reject(new Error("partner down"))
        : Promise.resolve();
    },
  });
  return received;
}
const sentFor = async (
  lead: { consents: { id: string }[] },
  fail?: boolean,
) => {
  const ids = new Set(lead.consents.map((c) => c.id));
  return (await sweep(fail)).filter((m) => ids.has(m.idempotencyKey));
};

beforeAll(async () => {
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      FINANCE_LEADS_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  await makeUser("boss", "ADMIN");
  await makeUser("staff", "ADMIN");
  await makeUser("other", "ADMIN");
  await partner("alpha");
  await partner("beta");
  await partner("pending", { status: "PENDING" });
  await partner("insurer", { purposes: ["INSURANCE"] });
});
afterAll(async () => {
  // Events are append-only; leave the leads, but nothing left to send.
  await db.financePartner.updateMany({
    where: { id: { in: Object.values(partners) } },
    data: { status: "SUSPENDED" },
  });
  await app.close();
});

describe("submitting a request", () => {
  it("lists only approved partners for the purpose", async () => {
    const res = await call("GET", "/finance/partners?purpose=LOAN");
    const ids = FinancePartnerListResponse.parse(await res.json()).data.map(
      (p) => p.id,
    );
    expect(ids).toContain(partners.alpha);
    expect(ids).not.toContain(partners.pending);
    expect(ids).not.toContain(partners.insurer);
  });

  it("needs a signed-in person and a literal consent per partner", async () => {
    await makeUser("strict");
    expect(
      (await call("POST", "/finance/leads/loan", undefined, loan("alpha")))
        .status,
    ).toBe(401);
    for (const consents of [
      [],
      [{ partnerId: partners.alpha }],
      [{ partnerId: partners.alpha, consent: false }],
    ]) {
      const res = await call("POST", "/finance/leads/loan", "strict", {
        ...loan(),
        consents,
      });
      expect(res.status).toBe(400);
    }
    for (const name of ["pending", "insurer"]) {
      const res = await call(
        "POST",
        "/finance/leads/loan",
        "strict",
        loan(name),
      );
      expect(res.status).toBe(409);
    }
    expect(
      await db.financeLead.count({ where: { userId: users.strict! } }),
    ).toBe(0);
  });

  it("logs one consent per partner and purpose, and refuses a duplicate", async () => {
    await makeUser("logger");
    const lead = await submit("logger", "alpha", "beta");
    expect(lead.consents.map((c) => c.status)).toEqual(["QUEUED", "QUEUED"]);
    const row = await stored(lead.id);
    expect(row.consents.every((c) => c.purpose === "LOAN")).toBe(true);
    expect(await events(lead.id, "CONSENT_GRANTED")).toHaveLength(2);
    const again = await call(
      "POST",
      "/finance/leads/loan",
      "logger",
      loan("alpha"),
    );
    expect(again.status).toBe(409);
    await expect(
      db.financeConsent.update({
        where: { id: lead.consents[0]!.id },
        data: { consentVersion: "changed" },
      }),
    ).rejects.toThrow();
    await expect(
      db.financeEvent.deleteMany({ where: { leadId: lead.id } }),
    ).rejects.toThrow();
  });

  it("takes insurance requests separately", async () => {
    await makeUser("insured");
    const { loanAmountPaise, tenureMonths, ...contact } = loan("insurer");
    void loanAmountPaise;
    void tenureMonths;
    const res = await call("POST", "/finance/leads/insurance", "insured", {
      ...contact,
      vehicle: "Synthetic scooter",
    });
    expect(res.status).toBe(200);
    const { data } = FinanceLeadResponse.parse(await res.json());
    expect(data.purpose).toBe("INSURANCE");
    expect(await stored(data.id)).toMatchObject({
      vehicle: "Synthetic scooter",
      loanAmountPaise: null,
    });
  });
});

describe("dispatch", () => {
  it("sends once to an approved partner, keyed on the consent", async () => {
    await makeUser("sender");
    const lead = await submit("sender", "alpha");
    const [message] = await sentFor(lead);
    expect(message).toMatchObject({
      contactPhone: "9000000001",
      loanAmountPaise: 50_000_000,
    });
    expect(await sentFor(lead)).toEqual([]);
    expect((await stored(lead.id)).consents[0]).toMatchObject({
      status: "SENT",
      attempts: 1,
    });
    expect(await events(lead.id, "DISPATCH_SENT")).toHaveLength(1);
  });

  it("backs off and audits each retry until it succeeds", async () => {
    await makeUser("retry");
    const lead = await submit("retry", "alpha");
    expect(await sentFor(lead, true)).toHaveLength(1);
    // Not due yet.
    expect(await sentFor(lead, true)).toEqual([]);
    await due(lead.id);
    await sentFor(lead, true);
    await due(lead.id);
    await sentFor(lead);
    expect((await stored(lead.id)).consents[0]).toMatchObject({
      status: "SENT",
      attempts: 3,
    });
    const log = (await stored(lead.id)).events
      .filter((e) => e.type.startsWith("DISPATCH"))
      .map((e) => [e.type, e.attempt]);
    expect(log).toEqual([
      ["DISPATCH_FAILED", 1],
      ["DISPATCH_FAILED", 2],
      ["DISPATCH_SENT", 3],
    ]);
  });

  it("gives up after the last attempt", async () => {
    await makeUser("dead");
    const lead = await submit("dead", "alpha");
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await due(lead.id);
      expect(await sentFor(lead, true)).toHaveLength(1);
    }
    await due(lead.id);
    expect(await sentFor(lead)).toEqual([]);
    expect((await stored(lead.id)).consents[0]!.status).toBe("FAILED");
    expect(await events(lead.id, "DISPATCH_FAILED")).toHaveLength(MAX_ATTEMPTS);
  });

  it("holds a request while the partner is not approved", async () => {
    await makeUser("held");
    await partner("flaky");
    const lead = await submit("held", "flaky");
    const set = (status: "APPROVED" | "SUSPENDED") =>
      db.financePartner.update({
        where: { id: partners.flaky! },
        data: { status },
      });
    await set("SUSPENDED");
    expect(await sentFor(lead)).toEqual([]);
    await set("APPROVED");
    expect(await sentFor(lead)).toHaveLength(1);
  });

  it("fails a request its partner no longer accepts", async () => {
    await makeUser("dropped");
    await partner("narrow");
    const lead = await submit("dropped", "narrow");
    await db.financePartner.update({
      where: { id: partners.narrow! },
      data: { purposes: ["INSURANCE"] },
    });
    expect(await sentFor(lead)).toEqual([]);
    expect((await stored(lead.id)).consents[0]!.status).toBe("FAILED");
    expect(await events(lead.id, "DISPATCH_FAILED")).toHaveLength(1);
  });

  it("never sends after a withdrawal, a deletion request, or in production", async () => {
    await makeUser("leaver");
    const withdrawn = await submit("leaver", "alpha");
    const kept = await submit("leaver", "beta");
    expect(partnerAdapters("production")).toEqual({});
    await sweepFinance(db, partnerAdapters("production"));
    expect((await stored(kept.id)).consents[0]!.status).toBe("QUEUED");

    const id = withdrawn.consents[0]!.id;
    const res = await call(
      "POST",
      `/me/finance-leads/consents/${id}/withdraw`,
      "leaver",
    );
    expect(res.status).toBe(200);
    expect(await sentFor(withdrawn)).toEqual([]);

    await call("POST", "/me/delete-request", "leaver");
    expect(await sentFor(kept)).toEqual([]);
    const blocked = await call(
      "POST",
      "/finance/leads/loan",
      "leaver",
      loan("alpha"),
    );
    expect(blocked.status).toBe(409);
  });
});

describe("withdrawal, export and deletion", () => {
  it("keeps the record, erases the contact details, and is the owner's only", async () => {
    await makeUser("owner");
    await makeUser("stranger");
    const lead = await submit("owner", "alpha", "beta");
    const [first, second] = lead.consents;
    const withdraw = (id: string, actor: string) =>
      call("POST", `/me/finance-leads/consents/${id}/withdraw`, actor);
    expect((await withdraw(first!.id, "stranger")).status).toBe(404);
    await withdraw(first!.id, "owner");
    expect((await stored(lead.id)).contactPhone).toBe("9000000001");
    await withdraw(second!.id, "owner");
    const res = await withdraw(second!.id, "owner");
    const { data } = FinanceLeadListResponse.parse(await res.json());
    expect(data[0]!.consents.every((c) => c.status === "CANCELLED")).toBe(true);
    expect(await stored(lead.id)).toMatchObject({
      contactName: null,
      contactPhone: null,
      city: null,
      loanAmountPaise: null,
    });
    expect(await events(lead.id, "CONSENT_WITHDRAWN")).toHaveLength(2);
    expect(await events(lead.id, "ERASED")).toHaveLength(1);
  });

  it("exports the person's requests and erases them when deletion completes", async () => {
    await makeUser("gone");
    const lead = await submit("gone", "alpha");
    await sentFor(lead);
    const exported = async () =>
      AccountExportResponse.parse(
        await (await call("GET", "/me/export", "gone")).json(),
      ).data.financeLeads;
    expect(await exported()).toMatchObject([
      { contactPhone: "9000000001", loanAmountPaise: "50000000" },
    ]);
    await call("POST", "/me/delete-request", "gone");
    const request = await db.accountDeletionRequest.findFirstOrThrow({
      where: { userId: users.gone! },
    });
    const res = await call(
      "POST",
      `/admin/deletion-requests/${request.id}/status`,
      "boss",
      { status: "COMPLETED" },
    );
    expect(res.status).toBe(200);
    expect(await exported()).toMatchObject([
      { contactPhone: null, consents: [{ status: "SENT" }] },
    ]);
    expect((await stored(lead.id)).consents[0]!.revokedAt).not.toBeNull();
  });
});

describe("my requests", () => {
  it("keeps a request with an open consent listed behind 100 newer ones", async () => {
    await makeUser("busy");
    const open = await submit("busy", "alpha");
    // Backdated, so the staff queue in later tests is not filled with these.
    await db.financeLead.update({
      where: { id: open.id },
      data: { createdAt: new Date("2000-01-01") },
    });
    await db.financeLead.createMany({
      data: Array.from({ length: 100 }, () => ({
        userId: users.busy!,
        purpose: "LOAN" as const,
        createdAt: new Date("2001-01-01"),
        erasedAt: new Date(),
      })),
    });
    const res = await call("GET", "/me/finance-leads", "busy");
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: { id: string }[] };
    expect(data.map((lead) => lead.id)).toContain(open.id);
  });
});

describe("the agreed wording (EV-059)", () => {
  const mine = async (actor: string) =>
    FinanceLeadListResponse.parse(
      await (await call("GET", "/me/finance-leads", actor)).json(),
    ).data;

  it("still shows what was agreed after the partner is renamed", async () => {
    await makeUser("reader");
    await partner("renamed");
    const before = `DEMO ${run} renamed`;
    const agreed = financeConsentText("LOAN", before);
    const lead = await submit("reader", "renamed");
    expect(lead.consents[0]!.consentText).toBe(agreed);

    await db.financePartner.update({
      where: { id: partners.renamed! },
      data: { name: `DEMO ${run} new name` },
    });
    const [after] = (await mine("reader"))[0]!.consents;
    expect(after).toMatchObject({
      partnerName: `DEMO ${run} new name`,
      consentText: agreed,
    });
    const withdrawn = await call(
      "POST",
      `/me/finance-leads/consents/${after!.id}/withdraw`,
      "reader",
    );
    expect(
      FinanceLeadListResponse.parse(await withdrawn.json()).data[0]!
        .consents[0],
    ).toMatchObject({ consentText: agreed });
    await expect(
      db.financeConsent.update({
        where: { id: after!.id },
        data: { consentText: "DEMO other wording" },
      }),
    ).rejects.toThrow();
  });

  it("is written by the server, never taken from the client", async () => {
    await makeUser("forger");
    const body = loan("alpha");
    for (const forged of [
      { ...body, consentText: "DEMO forged" },
      {
        ...body,
        consents: [{ ...body.consents[0]!, consentText: "DEMO forged" }],
      },
    ]) {
      const res = await call("POST", "/finance/leads/loan", "forger", forged);
      expect(res.status).toBe(400);
    }
    const { loanAmountPaise, tenureMonths, ...contact } = loan("insurer");
    void loanAmountPaise;
    void tenureMonths;
    const res = await call("POST", "/finance/leads/insurance", "forger", {
      ...contact,
      vehicle: "Synthetic scooter",
    });
    expect(
      FinanceLeadResponse.parse(await res.json()).data.consents[0]!.consentText,
    ).toBe(financeConsentText("INSURANCE", `DEMO ${run} insurer`));
  });

  it("reports no wording for a consent stored without one", async () => {
    await makeUser("early");
    const { id } = await db.financeLead.create({
      data: { userId: users.early!, purpose: "LOAN" },
    });
    await db.financeConsent.create({
      data: {
        leadId: id,
        purpose: "LOAN",
        partnerId: partners.alpha!,
        consentVersion: "finance-draft-1",
        status: "CANCELLED",
      },
    });
    expect((await mine("early"))[0]!.consents[0]!.consentText).toBeNull();
  });

  it("is not part of the staff view", async () => {
    await makeUser("private");
    const lead = await submit("private", "beta");
    const assigned = await call(
      "POST",
      `/admin/finance-leads/${lead.id}/assign`,
      "boss",
      { assigneeEmail: email.staff },
    );
    expect(assigned.status).toBe(200);
    expect(await assigned.text()).not.toContain("consentText");
    const list = await call("GET", "/admin/finance-leads", "staff");
    expect(list.status).toBe(200);
    const text = await list.text();
    expect(text).toContain(lead.id);
    expect(text).not.toContain("consentText");
  });
});

describe("staff queue", () => {
  const assign = (id: string, assignee: string | null, actor = "boss") =>
    call("POST", `/admin/finance-leads/${id}/assign`, actor, {
      assigneeEmail: assignee === null ? null : email[assignee],
    });
  const seen = async (id: string, actor: string) => {
    const res = await call("GET", "/admin/finance-leads", actor);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const { data } = AdminFinanceLeadListResponse.parse(JSON.parse(text));
    return { item: data.items.find((i) => i.id === id)!, text };
  };

  it("shows contact details to the assigned admin alone, and logs it", async () => {
    await makeUser("client");
    const lead = await submit("client", "alpha");
    for (const actor of ["boss", "staff"]) {
      const { item } = await seen(lead.id, actor);
      expect(item.contact).toBeNull();
    }
    const assigned = AdminFinanceLeadResponse.parse(
      await (await assign(lead.id, "staff")).json(),
    ).data;
    expect(assigned).toMatchObject({
      assignment: "SOMEONE_ELSE",
      contact: null,
    });
    expect((await seen(lead.id, "staff")).item.contact?.phone).toBe(
      "9000000001",
    );
    expect((await seen(lead.id, "other")).item.contact).toBeNull();
    const reads = await events(lead.id, "PII_READ");
    expect(reads.map((e) => e.actorUserId)).toEqual([users.staff]);
    expect((await events(lead.id, "ASSIGNED"))[0]).toMatchObject({
      actorUserId: users.boss,
      assigneeId: users.staff,
    });

    await assign(lead.id, null);
    expect((await seen(lead.id, "staff")).item.contact).toBeNull();
  });

  it("refuses non-admins, self-assignment and unknown assignees", async () => {
    await makeUser("member");
    const lead = await submit("member", "beta");
    expect((await call("GET", "/admin/finance-leads", "member")).status).toBe(
      403,
    );
    expect((await call("GET", "/admin/finance-leads")).status).toBe(401);
    expect((await assign(lead.id, "staff", "member")).status).toBe(403);
    expect((await assign(lead.id, "boss")).status).toBe(403);
    expect((await assign(lead.id, "member")).status).toBe(409);
    expect((await stored(lead.id)).assigneeId).toBeNull();
  });

  it("drops access as soon as the assignee loses the role", async () => {
    await makeUser("temp", "ADMIN");
    await makeUser("subject");
    const lead = await submit("subject", "beta");
    await assign(lead.id, "temp");
    expect((await seen(lead.id, "temp")).item.contact).not.toBeNull();
    await db.roleAssignment.updateMany({
      where: { userId: users.temp! },
      data: { active: false },
    });
    const res = await call("GET", "/admin/finance-leads", "temp");
    expect(res.status).toBe(403);
    expect(ErrorEnvelope.parse(await res.json()).error.message).toBe(
      "Admin permission required",
    );
  });
});

it("lists no partner in production, even an approved fake one", async () => {
  const production = await createApp({
    db,
    config: loadConfig({
      NODE_ENV: "production",
      FINANCE_LEADS_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await production.listen(0, "127.0.0.1");
  const res = await fetch(
    `${await production.getUrl()}/${API_PREFIX}/finance/partners?purpose=LOAN`,
  );
  expect(await res.json()).toMatchObject({ data: [] });
  await production.close();
});

it("logs no contact details when the database fails", async () => {
  await makeUser("boom");
  const lines: string[] = [];
  const spies = (["log", "warn", "error"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((line) => {
      lines.push(String(line));
    }),
  );
  const failing = vi
    .spyOn(db, "$transaction")
    .mockRejectedValueOnce(new Error("9000000001"));
  const res = await call("POST", "/finance/leads/loan", "boom", loan("alpha"));
  failing.mockRestore();
  spies.forEach((spy) => spy.mockRestore());
  expect(res.status).toBe(503);
  expect(await res.text()).not.toContain("9000000001");
  expect(lines.join("\n")).not.toContain("9000000001");
});
