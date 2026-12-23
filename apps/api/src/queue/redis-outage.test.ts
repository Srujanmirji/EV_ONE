import { expect, it } from "vitest";
import { createFoundationQueue } from "./foundation.js";
import { RedisReadinessCheck } from "./redis.check.js";

it("fails readiness promptly when Redis is down", async () => {
  const queue = createFoundationQueue("redis://127.0.0.1:1");
  try {
    await expect(new RedisReadinessCheck(queue).check()).rejects.toThrow(
      "Redis is not ready",
    );
  } finally {
    await queue.close();
  }
});
