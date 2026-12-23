import { afterEach, expect, it, vi } from "vitest";
import { resendCodeDelivery } from "../identity/local-email-smtp.js";
import { noticeSender } from "../notices/sender.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const apiKey = "re_synthetic_sentinel";
const email = "buyer@example.test";
const code = () =>
  resendCodeDelivery(
    { kind: "resend", apiKey, from: "signin@example.com" },
    fake,
  );
const notice = () =>
  noticeSender(
    {
      EMAIL_NOTICES_ENABLED: "true",
      DATABASE_URL: "postgresql://synthetic@127.0.0.1:5432/synthetic",
      NOTICE_EMAIL_TRANSPORT: "resend",
      NOTICE_RESEND_API_KEY: apiKey,
      NOTICE_RESEND_FROM: "notices@example.com",
    },
    fake,
  );
const mail = { to: email, subject: "Subject", text: "Body", id: "enquiry-1" };

const fake = vi.fn<typeof fetch>();
const respond = (status: number, body: unknown) =>
  fake.mockReset().mockResolvedValue(Response.json(body, { status }));
const request = () => {
  const [url, init] = fake.mock.calls[0]!;
  return {
    url,
    init: init!,
    headers: new Headers(init!.headers),
    body: JSON.parse(init!.body as string) as Record<string, unknown>,
  };
};

it("posts a sign-in code to Resend without an idempotency key", async () => {
  respond(200, { id: "synthetic" });
  await code()({ email, otp: "123456" });
  const { url, init, headers, body } = request();
  expect(url).toBe("https://api.resend.com/emails");
  expect(init).toMatchObject({ method: "POST", redirect: "error" });
  expect(Object.fromEntries(headers)).toEqual({
    authorization: `Bearer ${apiKey}`,
    "content-type": "application/json",
    "user-agent": "evone-api",
  });
  expect(body).toEqual({
    from: "signin@example.com",
    to: [email],
    subject: "Your EVONE sign-in code",
    text: expect.stringContaining("123456") as string,
  });
});

it("posts a notice with its stable id as the idempotency key", async () => {
  respond(200, { id: "synthetic" });
  await notice()(mail);
  expect(request().headers.get("idempotency-key")).toBe("enquiry-1");
  expect(request().body).toEqual({
    from: "notices@example.com",
    to: [email],
    subject: "Subject",
    text: "Body",
  });
});

// Resend's error bodies quote addresses; none of it may travel further.
const echo = { name: "validation_error", message: `${apiKey} ${email} 123456` };
it.each([400, 401, 403, 409, 422, 429, 500, 503])(
  "fails without detail on status %i",
  async (status) => {
    const logs = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    for (const send of [
      () => code()({ email, otp: "123456" }),
      () => notice()(mail),
    ]) {
      respond(status, echo);
      const error = (await send().catch((thrown: unknown) => thrown)) as Error;
      expect(error.message).toBe("Email delivery is unavailable");
      expect(error.cause).toBeUndefined();
      expect(fake).toHaveBeenCalledTimes(1);
    }
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  },
);

it.each([
  ["a network error", () => Promise.reject(new Error(`${apiKey} ${email}`))],
  ["a reply without an id", () => Promise.resolve(Response.json({}))],
  ["a reply that is not JSON", () => Promise.resolve(new Response("<html>"))],
])("fails without detail on %s", async (_name, reply) => {
  fake.mockReset().mockImplementation(reply);
  await expect(notice()(mail)).rejects.toThrow(
    /^Email delivery is unavailable$/,
  );
});

it("gives up on a hung request before the web server does", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
    return AbortSignal.abort();
  });
  fake.mockReset().mockImplementation((_url, init) => {
    init!.signal!.throwIfAborted();
    return Promise.resolve(Response.json({ id: "synthetic" }));
  });
  await expect(code()({ email, otp: "123456" })).rejects.toThrow(
    /^Email delivery is unavailable$/,
  );
  // apps/web aborts the send request after 14 seconds.
  expect(timeout.mock.calls[0]![0]).toBeLessThan(14_000);
});
