import { z } from "zod";

const off = z.object({ EMAIL_NOTICES_ENABLED: z.literal("false") });
const on = z
  .object({
    EMAIL_NOTICES_ENABLED: z.literal("true"),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/\S+$/),
    NOTICE_SMTP_HOST: z.hostname(),
    NOTICE_SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    NOTICE_SMTP_TLS: z.enum(["starttls", "implicit", "loopback"]),
    NOTICE_SMTP_FROM: z.email().max(254),
    NOTICE_SMTP_USER: z.string().min(1).max(254).optional(),
    NOTICE_SMTP_PASSWORD: z.string().min(1).max(4096).optional(),
  })
  .superRefine((config, context) => {
    const fail = (path: string) =>
      context.addIssue({ code: "custom", path: [path] });
    const loopback = config.NOTICE_SMTP_TLS === "loopback";
    // Plain-text SMTP is only for a test server on this machine.
    if (loopback && config.NOTICE_SMTP_HOST !== "127.0.0.1")
      fail("NOTICE_SMTP_HOST");
    for (const key of ["NOTICE_SMTP_USER", "NOTICE_SMTP_PASSWORD"] as const)
      if (loopback === Boolean(config[key])) fail(key);
  });

const schema = z.discriminatedUnion("EMAIL_NOTICES_ENABLED", [off, on]);
export type NoticeConfig = Extract<
  z.infer<typeof schema>,
  { EMAIL_NOTICES_ENABLED: "true" }
>;

/** Null means email notices are off, which is the default. */
export function loadNoticeConfig(env: NodeJS.ProcessEnv): NoticeConfig | null {
  const result = schema.safeParse({
    ...env,
    EMAIL_NOTICES_ENABLED: env.EMAIL_NOTICES_ENABLED ?? "false",
  });
  if (!result.success)
    // Names only: a value may be a password.
    throw new Error(
      `Invalid email notice configuration: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  return result.data.EMAIL_NOTICES_ENABLED === "true" ? result.data : null;
}
