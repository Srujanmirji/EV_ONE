import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ArticleAdminListResponse,
  ArticleResponse,
  PublicArticleListResponse,
  PublicArticleResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";
import { articleDocument } from "./fixtures/article-document.js";

let app: INestApplication, base: string;
const subject = (actor: string) => `${run}_article_${actor}`;
const call = (path: string, method = "GET", body?: unknown, actor = "editor") =>
  fetch(base + path, {
    method,
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
async function ok(response: Response) {
  expect(response.status).toBe(200);
  return ArticleResponse.parse(await response.json()).data;
}
const create = async (document = articleDocument(randomUUID())) =>
  ok(await call("/admin/articles", "POST", { document }));
const act = (
  id: string,
  action: string,
  body: unknown,
  actor: string = "editor",
) => call(`/admin/articles/${id}/${action}`, "POST", body, actor);
const approve = (version: number) => ({
  version,
  decision: "APPROVE",
  reviewedSources: true,
});
const note = "DEMO corrected the headline.";
const submitCorrection = (id: string, version: number, actor = "editor") =>
  act(id, "submit", { version, correctionNote: note }, actor);
const stored = (id: string) => db.article.findUniqueOrThrow({ where: { id } });
async function publish(actor = "editor") {
  const draft = await ok(
    await call(
      "/admin/articles",
      "POST",
      { document: articleDocument(randomUUID()) },
      actor,
    ),
  );
  await ok(await act(draft.id, "submit", { version: 1 }, actor));
  await ok(await act(draft.id, "review", approve(2), "admin"));
  return draft;
}
async function list(query: string, actor: string) {
  const response = await call(
    `/admin/articles${query}`,
    "GET",
    undefined,
    actor,
  );
  expect(response.status).toBe(200);
  return ArticleAdminListResponse.parse(await response.json()).data;
}
const publicStatus = async (slug: string) =>
  (await fetch(`${base}/articles/${slug}`)).status;

beforeAll(async () => {
  const actors = [
    ["editor", "EDITOR"],
    ["other", "EDITOR"],
    ["admin", "ADMIN"],
    ["user", "USER"],
  ] as const;
  await seedSessions(db, ...actors.map(([actor]) => subject(actor)));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const [actor, role] of actors)
    await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(actor),
        status: "ACTIVE",
        roles: { create: { role, scopeType: "GLOBAL" } },
      },
    });
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

describe("article workflow", () => {
  it("publishes only after a different admin approves, then unpublishes", async () => {
    const draft = await create();
    const { id } = draft;
    const slug = draft.document.slug;
    expect(await publicStatus(slug)).toBe(404);

    expect((await act(id, "submit", { version: 1 })).status).toBe(200);
    expect((await act(id, "review", approve(2))).status).toBe(403);
    expect(await publicStatus(slug)).toBe(404);
    const published = await ok(await act(id, "review", approve(2), "admin"));
    expect(published.status).toBe("PUBLISHED");

    const detail = PublicArticleResponse.parse(
      await (await fetch(`${base}/articles/${slug}`)).json(),
    ).data;
    expect(detail.body).toBe(draft.document.body);
    expect(detail.citations).toEqual(draft.document.citations);
    expect(detail.isDemo).toBe(true);
    const list = PublicArticleListResponse.parse(
      await (await fetch(`${base}/articles?category=GUIDE`)).json(),
    ).data;
    expect(list.items.map((item) => item.slug)).toContain(slug);

    // Published text is frozen in the service and in the database.
    await expect(
      db.article.update({
        where: { id },
        data: { document: { ...draft.document, title: "DEMO tampered" } },
      }),
    ).rejects.toThrow();

    const unpublish = { version: 3, reason: "DEMO correction needed." };
    expect((await act(id, "unpublish", unpublish, "other")).status).toBe(404);
    const withdrawn = await ok(await act(id, "unpublish", unpublish, "admin"));
    expect(withdrawn.status).toBe("DRAFT");
    expect(withdrawn.publishedAt).toBeNull();
    expect(await publicStatus(slug)).toBe(404);
    expect(withdrawn.revisions.map((r) => r.action)).toEqual([
      "UNPUBLISH",
      "APPROVE",
      "SUBMIT",
      "SAVE",
    ]);
    await expect(
      db.articleRevision.deleteMany({ where: { articleId: id } }),
    ).rejects.toThrow();
  });

  it("keeps revision history and returns rejections to the owner", async () => {
    const draft = await create();
    const changed = { ...draft.document, title: "DEMO second title" };
    const path = `/admin/articles/${draft.id}`;
    await ok(await call(path, "PATCH", { version: 1, document: changed }));
    expect(
      (await call(path, "PATCH", { version: 1, document: changed })).status,
    ).toBe(409);
    await ok(await act(draft.id, "submit", { version: 2 }));
    const rejected = await ok(
      await act(
        draft.id,
        "review",
        {
          version: 3,
          decision: "REJECT",
          reason: "DEMO needs a better source.",
          reviewedSources: false,
        },
        "admin",
      ),
    );
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.reviewReason).toBe("DEMO needs a better source.");
    expect(rejected.revisions.at(-1)!.document.title).toBe(
      draft.document.title,
    );
  });

  it("refuses uncited submission, duplicate slugs and other people", async () => {
    const document = { ...articleDocument(randomUUID()), citations: [] };
    const draft = await create(document);
    expect((await act(draft.id, "submit", { version: 1 })).status).toBe(409);
    expect((await call("/admin/articles", "POST", { document })).status).toBe(
      409,
    );
    expect(
      (await call(`/admin/articles/${draft.id}`, "GET", undefined, "other"))
        .status,
    ).toBe(404);
    expect(
      (await call("/admin/articles", "GET", undefined, "user")).status,
    ).toBe(403);
    expect((await fetch(`${base}/admin/articles`)).status).toBe(401);
  });

  it("corrects a published article without taking it offline", async () => {
    const draft = await create();
    const { id } = draft;
    const slug = draft.document.slug;
    const path = `/admin/articles/${id}`;
    await ok(await act(id, "submit", { version: 1 }));
    await ok(await act(id, "review", approve(2), "admin"));
    const live = async () =>
      PublicArticleResponse.parse(
        await (await fetch(`${base}/articles/${slug}`)).json(),
      ).data;
    expect((await live()).correctedAt).toBeNull();

    const fixed = { ...draft.document, title: "DEMO corrected title" };
    const save = (version: number, document = fixed) =>
      call(path, "PATCH", { version, document });
    expect((await save(3, { ...fixed, slug: `${slug}-new` })).status).toBe(409);
    // An unchanged correction cannot be submitted.
    await ok(await save(3, draft.document));
    expect((await submitCorrection(id, 4)).status).toBe(409);
    const saved = await ok(await save(4));
    expect(saved.status).toBe("PUBLISHED");
    expect(saved.correction?.status).toBe("DRAFT");
    expect((await live()).title).toBe(draft.document.title);
    expect((await act(id, "review", approve(5), "admin")).status).toBe(409);

    await ok(await submitCorrection(id, 5));
    expect((await save(6)).status).toBe(409);
    expect((await act(id, "review", approve(6))).status).toBe(403);
    // The database refuses to skip the review too.
    await expect(
      db.article.update({ where: { id }, data: { document: fixed } }),
    ).rejects.toThrow();
    const rejected = await ok(
      await act(
        id,
        "review",
        {
          version: 6,
          decision: "REJECT",
          reason: "DEMO check the source.",
          reviewedSources: false,
        },
        "admin",
      ),
    );
    expect(rejected.correction).toMatchObject({
      status: "REJECTED",
      reason: "DEMO check the source.",
    });
    expect((await live()).title).toBe(draft.document.title);

    await ok(await save(7));
    await ok(await submitCorrection(id, 8));
    const approved = await ok(await act(id, "review", approve(9), "admin"));
    expect(approved.correction).toBeNull();
    expect(approved.correctedAt).not.toBeNull();
    expect(approved.revisions[0]).toMatchObject({
      action: "APPROVE",
      isCorrection: true,
    });
    const after = await live();
    expect(after.title).toBe("DEMO corrected title");
    expect(after.correctedAt).toBe(approved.correctedAt);
    expect(after.publishedAt).toBe(approved.publishedAt);

    await ok(await save(10, { ...fixed, title: "DEMO abandoned" }));
    expect(
      (await act(id, "discard-correction", { version: 11 }, "other")).status,
    ).toBe(404);
    const discarded = await ok(
      await act(id, "discard-correction", { version: 11 }),
    );
    expect(discarded.correction).toBeNull();
    expect((await live()).title).toBe("DEMO corrected title");
  });

  it("needs a correction note and publishes it only on approval", async () => {
    const { id, document } = await publish();
    const path = `/admin/articles/${id}`;
    const fixed = { ...document, title: "DEMO noted title" };
    const save = async (version: number, title = fixed.title) =>
      ok(
        await call(path, "PATCH", {
          version,
          document: { ...fixed, title },
        }),
      );
    await save(3);
    expect((await act(id, "submit", { version: 4 })).status).toBe(409);
    expect(
      (await act(id, "submit", { version: 4, correctionNote: " " })).status,
    ).toBe(400);
    const submitted = await ok(await submitCorrection(id, 4));
    expect(submitted.correctionNote).toBe(note);
    const before = await fetch(`${base}/articles/${document.slug}`);
    expect(await before.text()).not.toContain(note);
    expect((await stored(id)).correctedNote).toBeNull();

    const approved = await ok(await act(id, "review", approve(5), "admin"));
    expect(approved.correctionNote).toBeUndefined();
    expect(await stored(id)).toMatchObject({
      correctionNote: null,
      correctedNote: note,
    });

    // Kept on the revisions, so a later correction cannot erase it.
    expect(
      approved.revisions.slice(0, 2).map((r) => [r.action, r.reason]),
    ).toEqual([
      ["APPROVE", note],
      ["SUBMIT", note],
    ]);

    // Discarding drops the pending note, not the already published one.
    await save(6, "DEMO abandoned");
    await ok(await submitCorrection(id, 7));
    await ok(
      await act(
        id,
        "review",
        {
          version: 8,
          decision: "REJECT",
          reason: "DEMO check the source.",
          reviewedSources: false,
        },
        "admin",
      ),
    );
    expect((await stored(id)).correctionNote).toBe(note);
    await ok(await act(id, "discard-correction", { version: 9 }));
    expect(await stored(id)).toMatchObject({
      correctionNote: null,
      correctedNote: note,
    });

    await save(10, "DEMO pending again");
    await ok(await submitCorrection(id, 11));
    await ok(
      await act(
        id,
        "unpublish",
        { version: 12, reason: "DEMO withdrawn for a check." },
        "admin",
      ),
    );
    expect(await stored(id)).toMatchObject({
      correctionNote: null,
      correctedNote: null,
    });
  });

  it("finds submitted articles and corrections, and pages in order", async () => {
    const draft = await ok(
      await call(
        "/admin/articles",
        "POST",
        { document: articleDocument(randomUUID()) },
        "other",
      ),
    );
    await ok(await act(draft.id, "submit", { version: 1 }, "other"));
    const live = await publish("other");
    await ok(
      await call(
        `/admin/articles/${live.id}`,
        "PATCH",
        {
          version: 3,
          document: { ...live.document, title: "DEMO queued correction" },
        },
        "other",
      ),
    );
    await ok(await submitCorrection(live.id, 4, "other"));

    const queue = await list("?status=IN_REVIEW", "other");
    expect(queue.items.map((item) => item.id)).toEqual([live.id, draft.id]);
    const others = await list("?status=IN_REVIEW", "editor");
    expect(others.items.map((item) => item.id)).not.toContain(live.id);

    const { ownerId } = await stored(draft.id);
    const createdAt = new Date("2020-01-01T00:00:00Z");
    const tied = Array.from({ length: 22 }, () => {
      const document = articleDocument(randomUUID());
      return {
        id: randomUUID(),
        ownerId,
        slug: document.slug,
        document,
        isDemo: true,
        createdAt,
      };
    });
    await db.article.createMany({ data: tied });
    const first = await list("?status=DRAFT", "other");
    expect(first.items).toHaveLength(20);
    const second = await list(
      `?status=DRAFT&cursor=${first.nextCursor}`,
      "other",
    );
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((item) => item.id)).toEqual(
      tied
        .map((row) => row.id)
        .sort()
        .reverse(),
    );
  });

  it("skips no article when the cursor one leaves the queue", async () => {
    const queued = [];
    for (let index = 0; index < 22; index++) {
      const draft = await ok(
        await call(
          "/admin/articles",
          "POST",
          { document: articleDocument(randomUUID()) },
          "other",
        ),
      );
      await ok(await act(draft.id, "submit", { version: 1 }, "other"));
      queued.push(draft.id);
    }
    const first = await list("?status=IN_REVIEW", "other");
    expect(first.items).toHaveLength(20);
    // Reviewed by someone else while page one is on screen.
    await ok(await act(first.nextCursor!, "review", approve(2), "admin"));
    const second = await list(
      `?status=IN_REVIEW&cursor=${first.nextCursor}`,
      "other",
    );
    const seen = [...first.items, ...second.items].map((item) => item.id);
    expect(queued.filter((id) => !seen.includes(id))).toEqual([]);
  });

  it("hides demo articles in production", async () => {
    const draft = await create();
    await ok(await act(draft.id, "submit", { version: 1 }));
    await ok(await act(draft.id, "review", approve(2), "admin"));
    const production = await createApp({
      db,
      config: loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: databaseUrl,
        REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
      }),
    });
    await production.listen(0, "127.0.0.1");
    try {
      const url = `${await production.getUrl()}/${API_PREFIX}/articles`;
      expect((await fetch(`${url}/${draft.document.slug}`)).status).toBe(404);
      const list = PublicArticleListResponse.parse(
        await (await fetch(url)).json(),
      ).data;
      expect(list.items.every((item) => !item.isDemo)).toBe(true);
    } finally {
      await production.close();
    }
  });
});
