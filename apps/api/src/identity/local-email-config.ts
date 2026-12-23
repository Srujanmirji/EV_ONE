import { isAbsolute } from "node:path";
import { httpsOrigin, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { z } from "zod";

const secretValue = z.string().regex(/^[A-Za-z0-9_-]{43,128}$/);

const enabled = {
  LOCAL_EMAIL_AUTH_ENABLED: z.literal("true"),
  NODE_ENV: z.literal("development"),
  API_HOST: z.literal("127.0.0.1"),
  LOCAL_EMAIL_AUTH_SECRET: secretValue,
};

const smtp = z
  .object({
    ...enabled,
    LOCAL_EMAIL_AUTH_TRANSPORT: z.literal("smtp"),
    LOCAL_EMAIL_SMTP_HOST: z.hostname(),
    LOCAL_EMAIL_SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    LOCAL_EMAIL_SMTP_TLS: z.enum(["starttls", "implicit", "loopback"]),
    LOCAL_EMAIL_SMTP_FROM: z.email().max(254),
    LOCAL_EMAIL_SMTP_TEST_RECIPIENT: z.email().max(254),
    LOCAL_EMAIL_SMTP_USER: z.string().min(1).max(254).optional(),
    LOCAL_EMAIL_SMTP_PASSWORD: z.string().min(1).max(4096).optional(),
  })
  .superRefine((config, context) => {
    if (config.LOCAL_EMAIL_SMTP_TLS === "loopback") {
      if (config.LOCAL_EMAIL_SMTP_HOST !== "127.0.0.1")
        context.addIssue({
          code: "custom",
          path: ["LOCAL_EMAIL_SMTP_HOST"],
          message: "Loopback SMTP requires IPv4 loopback",
        });
      for (const key of [
        "LOCAL_EMAIL_SMTP_FROM",
        "LOCAL_EMAIL_SMTP_TEST_RECIPIENT",
      ] as const) {
        if (!config[key].toLowerCase().endsWith("@example.test"))
          context.addIssue({
            code: "custom",
            path: [key],
            message: "Loopback SMTP requires a synthetic address",
          });
      }
      for (const key of [
        "LOCAL_EMAIL_SMTP_USER",
        "LOCAL_EMAIL_SMTP_PASSWORD",
      ] as const) {
        if (config[key] !== undefined)
          context.addIssue({
            code: "custom",
            path: [key],
            message: "Loopback SMTP refuses credentials",
          });
      }
      return;
    }

    for (const key of [
      "LOCAL_EMAIL_SMTP_USER",
      "LOCAL_EMAIL_SMTP_PASSWORD",
    ] as const) {
      if (!config[key])
        context.addIssue({
          code: "custom",
          path: [key],
          message: "External SMTP requires authentication",
        });
    }
  });

export const localEmailEnvSchema = z
  .discriminatedUnion("LOCAL_EMAIL_AUTH_ENABLED", [
    z.object({ LOCAL_EMAIL_AUTH_ENABLED: z.literal("false") }),
    z.discriminatedUnion("LOCAL_EMAIL_AUTH_TRANSPORT", [
      z.object({
        ...enabled,
        LOCAL_EMAIL_AUTH_TRANSPORT: z.literal("capture"),
        LOCAL_EMAIL_AUTH_INBOX: z.string().min(1).refine(isAbsolute),
      }),
      smtp,
    ]),
  ])
  .transform((config) => {
    if (config.LOCAL_EMAIL_AUTH_ENABLED === "false")
      return { mode: "disabled" as const };
    const secret = config.LOCAL_EMAIL_AUTH_SECRET;
    if (config.LOCAL_EMAIL_AUTH_TRANSPORT === "capture")
      return {
        mode: "local" as const,
        origin: LOCAL_EMAIL_ORIGIN,
        secret,
        delivery: {
          kind: "capture" as const,
          inbox: config.LOCAL_EMAIL_AUTH_INBOX,
        },
      };
    return {
      mode: "local" as const,
      origin: LOCAL_EMAIL_ORIGIN,
      secret,
      delivery: {
        kind: "smtp" as const,
        host: config.LOCAL_EMAIL_SMTP_HOST,
        port: config.LOCAL_EMAIL_SMTP_PORT,
        tls: config.LOCAL_EMAIL_SMTP_TLS,
        from: config.LOCAL_EMAIL_SMTP_FROM,
        recipient: config.LOCAL_EMAIL_SMTP_TEST_RECIPIENT.toLowerCase(),
        user: config.LOCAL_EMAIL_SMTP_USER,
        password: config.LOCAL_EMAIL_SMTP_PASSWORD,
      },
    };
  });

/** Production sign-in. Selected only by AUTH_ENABLED=true; TLS SMTP with credentials. */
export const productionAuthEnvSchema = z
  .object({
    AUTH_ENABLED: z.literal("true"),
    NODE_ENV: z.literal("production"),
    AUTH_PUBLIC_ORIGIN: z
      .string()
      .refine((value) => httpsOrigin(value) !== null),
    AUTH_SECRET: secretValue,
    AUTH_PROXY_SECRET: secretValue,
    AUTH_SMTP_HOST: z.hostname(),
    AUTH_SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    AUTH_SMTP_TLS: z.enum(["starttls", "implicit"]),
    AUTH_SMTP_FROM: z.email().max(254),
    AUTH_SMTP_USER: z.string().min(1).max(254),
    AUTH_SMTP_PASSWORD: z.string().min(1).max(4096),
  })
  .transform((config) => ({
    mode: "production" as const,
    origin: config.AUTH_PUBLIC_ORIGIN,
    secret: config.AUTH_SECRET,
    proxySecret: config.AUTH_PROXY_SECRET,
    delivery: {
      kind: "smtp" as const,
      host: config.AUTH_SMTP_HOST,
      port: config.AUTH_SMTP_PORT,
      tls: config.AUTH_SMTP_TLS,
      from: config.AUTH_SMTP_FROM,
      recipient: undefined,
      user: config.AUTH_SMTP_USER,
      password: config.AUTH_SMTP_PASSWORD,
    },
  }));

export type LocalEmailConfig =
  z.infer<typeof localEmailEnvSchema> | z.infer<typeof productionAuthEnvSchema>;
export type LocalEmailSmtp = Extract<
  Extract<LocalEmailConfig, { mode: "local" | "production" }>["delivery"],
  { kind: "smtp" }
>;
