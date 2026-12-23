import { once } from "node:events";
import { expect, it } from "vitest";
import { createFoundationQueue } from "./foundation.js";
import { RedisReadinessCheck } from "./redis.check.js";

it("fails readiness promptly when Redis is down", async () => {
  // Nothing listens on port 1. Wait for the refusal, so this is an outage and
  // not just a connection that has not finished yet.
  const queue = createFoundationQueue("redis://127.0.0.1:1");
  try {
    await once(queue, "error");
    const before = Date.now();
    await expect(new RedisReadinessCheck(queue).check()).rejects.toThrow(
      "Redis is not ready",
    );
    expect(Date.now() - before).toBeLessThan(500);
  } finally {
    await queue.close();
  }
});
