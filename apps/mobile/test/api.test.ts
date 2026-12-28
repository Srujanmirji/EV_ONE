import {
  listListings,
  listProducts,
  NotFoundError,
  getArticle,
} from "../src/lib/api";

const original = globalThis.fetch;
const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = "http://api.test/";
});
afterEach(() => {
  globalThis.fetch = original;
});

function mockFetch(respond: () => Promise<Response>) {
  const mock = jest.fn((request: Request, init?: RequestInit) => {
    void request;
    void init;
    return respond();
  });
  globalThis.fetch = mock as unknown as typeof fetch;
  return mock;
}

it("calls the versioned API with an abort signal and pages by cursor", async () => {
  const mock = mockFetch(() =>
    json({ data: [], page: { nextCursor: "next", hasMore: true }, meta: {} }),
  );
  await expect(listListings({ city: "Pune" }, "abc")).resolves.toEqual({
    items: [],
    next: "next",
  });
  const [request, init] = mock.mock.calls[0]!;
  expect(request.url).toBe(
    "http://api.test/api/v1/listings?city=Pune&cursor=abc&limit=12",
  );
  expect(init?.signal).toBeDefined();
});

it("never sends cookies or an Origin header", async () => {
  const mock = mockFetch(() =>
    json({
      data: { products: [], nextCursor: null, categories: [], vehicles: [] },
      meta: {},
    }),
  );
  await listProducts({});
  const [request] = mock.mock.calls[0]!;
  expect(request.headers.get("cookie")).toBeNull();
  expect(request.headers.get("origin")).toBeNull();
});

it("turns failures into words for the screen", async () => {
  mockFetch(() => json({ error: { code: "NOT_FOUND" } }, 404));
  await expect(getArticle("x")).rejects.toBeInstanceOf(NotFoundError);
  mockFetch(() => json({ error: {} }, 429));
  await expect(getArticle("x")).rejects.toThrow("Too many requests");
  mockFetch(() => json({ error: {} }, 500));
  await expect(getArticle("x")).rejects.toThrow("could not load");
  mockFetch(() => Promise.reject(new TypeError("offline")));
  await expect(getArticle("x")).rejects.toThrow("Could not reach EVONE");
  delete process.env.EXPO_PUBLIC_API_URL;
  await expect(getArticle("x")).rejects.toThrow("no API address");
});

it("aborts a request the API never answers", async () => {
  jest.useFakeTimers();
  globalThis.fetch = ((_: Request, init: RequestInit) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () =>
        reject(new Error("aborted")),
      );
    })) as typeof fetch;
  const pending = expect(getArticle("x")).rejects.toThrow("Could not reach");
  await jest.advanceTimersByTimeAsync(8000);
  await pending;
  jest.useRealTimers();
});

it("aborts a response whose headers arrive but whose body stalls", async () => {
  jest.useFakeTimers();
  globalThis.fetch = ((_: Request, init: RequestInit) => {
    const stalled = () =>
      new Promise<never>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      text: stalled,
      json: stalled,
    });
  }) as unknown as typeof fetch;
  const pending = expect(getArticle("x")).rejects.toThrow("Could not reach");
  await jest.advanceTimersByTimeAsync(8000);
  await pending;
  jest.useRealTimers();
});
