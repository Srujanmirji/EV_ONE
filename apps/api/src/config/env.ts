import {
  paymentEnvSchema,
  type PaymentConfig,
} from "../checkout/payment-config.js";
import { loadFeatures, type Features } from "../common/features.js";
import { mediaEnvSchema, type MediaConfig } from "../media/config.js";
import { z } from "zod";
import {
  localEmailEnvSchema,
  productionAuthEnvSchema,
  type LocalEmailConfig,
} from "../identity/local-email-config.js";
import { sentryDsn } from "../observability/config.js";
import { redisUrl } from "../queue/config.js";

const port = z.coerce.number().int().min(1).max(65535);

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  API_HOST: z.string().min(1).default("127.0.0.1"),
  API_PORT: port.default(4000),
  /** Proxies in front of the API whose X-Forwarded-For entry is believed. */
  API_TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).optional(),
  REDIS_URL: redisUrl,
  SENTRY_DSN: sentryDsn.optional(),
  /** PostgreSQL connection string. Contains a password: never log it. */
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\/\S+$/, "must be a postgres:// URL"),
  /** Upper bound for one readiness dependency check, in milliseconds. */
  API_READINESS_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(30000)
    .default(2000),
});

export type ApiConfig = z.infer<typeof envSchema> & {
  media: MediaConfig;
  localEmail: LocalEmailConfig;
  features: Features;
  /**
   * Always set when CHECKOUT_ENABLED is. Also set with checkout off if the
   * configuration is complete, so payments in flight can still report.
   */
  payments?: PaymentConfig;
};

/**
 * Raised when startup configuration is invalid. The message names the
 * offending variables and the rule they broke, never their values, so it is
 * safe to print even when a secret is malformed.
 */
export class ConfigError extends Error {
  constructor(
    readonly invalidKeys: string[],
    details: string[],
  ) {
    super(
      `Invalid API configuration:\n${details.map((d) => `  - ${d}`).join("\n")}`,
    );
    this.name = "ConfigError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const result = envSchema.safeParse(env);
  const media = mediaEnvSchema.safeParse({
    ...env,
    MEDIA_MODE: env.MEDIA_MODE ?? "disabled",
    NODE_ENV: env.NODE_ENV ?? "development",
    API_HOST: env.API_HOST ?? "127.0.0.1",
  });
  const authSchema =
    env.AUTH_ENABLED === "true" ? productionAuthEnvSchema : localEmailEnvSchema;
  const localEmail = authSchema.safeParse({
    ...env,
    LOCAL_EMAIL_AUTH_ENABLED: env.LOCAL_EMAIL_AUTH_ENABLED ?? "false",
    LOCAL_EMAIL_AUTH_TRANSPORT: env.LOCAL_EMAIL_AUTH_TRANSPORT ?? "capture",
    NODE_ENV: env.NODE_ENV ?? "development",
    API_HOST: env.API_HOST ?? "127.0.0.1",
    AUTH_EMAIL_TRANSPORT: env.AUTH_EMAIL_TRANSPORT ?? "smtp",
  });
  // With checkout off a stray or unusable value is ignored, not an error.
  const read = paymentEnvSchema(env.NODE_ENV === "production").safeParse(env);
  const payments =
    env.CHECKOUT_ENABLED === "true" || read.success ? read : null;
  if (
    result.success &&
    media.success &&
    localEmail.success &&
    payments?.success !== false
  )
    return {
      ...(payments ? { payments: payments.data } : {}),
      ...result.data,
      media: media.data,
      localEmail: localEmail.data,
      features: loadFeatures(env, result.data.NODE_ENV),
    };
  const issues = [
    ...(result.error?.issues ?? []),
    ...(media.error?.issues ?? []),
    ...(localEmail.error?.issues ?? []),
    ...(payments?.error?.issues ?? []),
  ];
  const keys = [...new Set(issues.map((i) => String(i.path[0])))];
  const details = issues.map(
    (issue) => `${issue.path.join(".")}: ${issue.code}`,
  );
  throw new ConfigError(keys, details);
}
