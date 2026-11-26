import { isAbsolute } from "node:path";
import { z } from "zod";

export const localEmailEnvSchema = z
  .discriminatedUnion("LOCAL_EMAIL_AUTH_ENABLED", [
    z.object({ LOCAL_EMAIL_AUTH_ENABLED: z.literal("false") }),
    z.object({
      LOCAL_EMAIL_AUTH_ENABLED: z.literal("true"),
      NODE_ENV: z.literal("development"),
      API_HOST: z.literal("127.0.0.1"),
      LOCAL_EMAIL_AUTH_SECRET: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
      LOCAL_EMAIL_AUTH_INBOX: z.string().min(1).refine(isAbsolute),
    }),
  ])
  .transform((config) =>
    config.LOCAL_EMAIL_AUTH_ENABLED === "false"
      ? { mode: "disabled" as const }
      : {
          mode: "local" as const,
          secret: config.LOCAL_EMAIL_AUTH_SECRET,
          inbox: config.LOCAL_EMAIL_AUTH_INBOX,
        },
  );

export type LocalEmailConfig = z.infer<typeof localEmailEnvSchema>;
