import { z } from "zod";

export const redisUrl = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    ["redis:", "rediss:"].includes(url.protocol) &&
    Boolean(url.hostname) &&
    !url.search &&
    !url.hash &&
    /^\/(\d+)?$/.test(url.pathname || "/")
  );
}, "must be a redis:// or rediss:// URL with an optional database number");

/** A refused setting, naming variables as ConfigError does: never a value. */
export class SettingsError extends Error {
  readonly invalidKeys: string[];
  constructor(what: string, issues: z.core.$ZodIssue[]) {
    const keys = [...new Set(issues.map((issue) => String(issue.path[0])))];
    super(`Invalid ${what} configuration: ${keys.join(", ")}`);
    this.name = "SettingsError";
    this.invalidKeys = keys;
  }
}

export const workerConfigSchema = z.object({
  REDIS_URL: redisUrl,
  /** Without it the worker runs no database jobs. */
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\/\S+$/)
    .optional(),
  WORKER_HEALTH_HOST: z.union([z.ipv4(), z.ipv6()]).default("127.0.0.1"),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(4010),
});

export function loadWorkerConfig(env: NodeJS.ProcessEnv) {
  const result = workerConfigSchema.safeParse(env);
  if (!result.success) throw new SettingsError("worker", result.error.issues);
  return result.data;
}
