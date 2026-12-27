import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ArticleDocument,
  PublicArticleListResponse,
  PublicArticleResponse,
} from "@evone/contracts";
import { articleDocument } from "./fixtures/article-document.js";
import { db, run, startApi } from "./support.js";

let app: INestApplication;
let get: (path: string) => Promise<Response>;
let owner: string, reviewer: string;

/** A published row, set up directly: the editorial routes are tested elsewhere. */
async function publish(
  document: Partial<ArticleDocument> = {},
  row: Record<string, unknown> = {},
) {
  const doc = { ...articleDocument(`${run}-${randomUUID()}`), ...document };
  await db.article.create({
    data: {
      ownerId: owner,
      reviewerId: reviewer,
      slug: doc.slug,
      document: doc,
      status: "PUBLISHED",
      reviewedAt: new Date(),
      publishedAt: new Date(),
      ...row,
    },
  });
  return doc.slug;
}

async function list(query: Record<string, string>) {
  const response = await get(`/articles?${new URLSearchParams(query)}`);
  expect(response.status).toBe(200);
  return PublicArticleListResponse.parse(await response.json()).data;
}
const slugs = async (query: Record<string, string>) =>
  (await list(query)).items.map((item) => item.slug);

beforeAll(async () => {
  ({ app, get } = await startApi());
  const user = async () =>
    (
      await db.user.create({
        data: {
          authIssuer: "test",
          authProviderId: `${run}_${randomUUID()}`,
          status: "ACTIVE",
        },
      })
    ).id;
  owner = await user();
  reviewer = await user();
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

describe("public correction note", () => {
  it("shows the approved note with its date, never a pending one", async () => {
    const correctedAt = new Date("2026-12-20T00:00:00.000Z");
    const own = articleDocument(`${run}-corrected`);
    const slug = await publish(own, {
      correctedAt,
      correctedNote: "DEMO approved note",
      correction: own,
      correctionStatus: "IN_REVIEW",
      correctionNote: "DEMO pending note",
    });
    const text = await (await get(`/articles/${slug}`)).text();
    expect(text).not.toContain("DEMO pending note");
    const { data } = PublicArticleResponse.parse(JSON.parse(text));
    expect(data.correctionNote).toBe("DEMO approved note");
    expect(data.correctedAt).toBe(correctedAt.toISOString());
  });

  it("has no note on an uncorrected article", async () => {
    const slug = await publish();
    const { data } = PublicArticleResponse.parse(
      await (await get(`/articles/${slug}`)).json(),
    );
    expect(data.correctionNote).toBeNull();
  });
});

describe("public article search", () => {
  it("matches published titles and summaries only, ignoring case", async () => {
    const title = await publish({ title: `DEMO ${run} Zebra title` });
    const summary = await publish({ summary: `DEMO ${run} zebra summary` });
    await publish({ body: `DEMO ${run} zebra body only` });
    const draft = articleDocument(`${run}-draft`);
    await db.article.create({
      data: {
        ownerId: owner,
        slug: draft.slug,
        document: { ...draft, title: `DEMO ${run} zebra draft` },
      },
    });
    expect((await slugs({ q: `${run} ZEBRA` })).sort()).toEqual(
      [title, summary].sort(),
    );
  });

  it("treats wildcard characters literally", async () => {
    const percent = await publish({ title: `DEMO ${run} 100% claim` });
    const under = await publish({ title: `DEMO ${run} a_b claim` });
    const slash = await publish({ title: `DEMO ${run} c\\d claim` });
    await publish({ title: `DEMO ${run} 100 axb cd claim` });
    expect(await slugs({ q: `${run} 100%` })).toEqual([percent]);
    expect(await slugs({ q: `${run} a_b` })).toEqual([under]);
    expect(await slugs({ q: `${run} c\\d` })).toEqual([slash]);
    expect(await slugs({ q: `${run} %` })).toEqual([]);
    expect(await slugs({ q: `${run} _` })).toEqual([]);
  });

  it("keeps the search and category across cursor pages", async () => {
    const q = `${run}-paged`;
    const wanted: string[] = [];
    for (let i = 0; i < 14; i++) {
      wanted.push(await publish({ summary: `DEMO ${q}`, category: "NEWS" }));
      await publish({ summary: `DEMO ${q}`, category: "OPINION" });
      await publish({ category: "NEWS" });
    }
    const first = await list({ q, category: "NEWS" });
    const second = await list({
      q,
      category: "NEWS",
      cursor: first.nextCursor!,
    });
    expect(first.items).toHaveLength(12);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((item) => item.slug)).toEqual(
      wanted.reverse(),
    );
  });
});
