import { z } from "zod";
import { SettingsError } from "../queue/config.js";
import { RULES } from "./draft-rules.js";

const secret = z.string().min(32).max(256);
const provider = z.discriminatedUnion("PAYMENT_PROVIDER", [
  z.object({
    PAYMENT_PROVIDER: z.literal("fake"),
    PAYMENT_WEBHOOK_SECRET: secret,
  }),
  z.object({
    PAYMENT_PROVIDER: z.literal("razorpay"),
    PAYMENT_WEBHOOK_SECRET: secret,
    RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/),
    RAZORPAY_KEY_SECRET: z.string().min(8).max(256),
  }),
]);

export type PaymentConfig = z.infer<typeof provider>;

/**
 * Production accepts only a live Razorpay key and approved rules: a fake or
 * test provider would let anyone "pay" for goods. Elsewhere only test keys.
 */
export const paymentEnvSchema = (production: boolean) =>
  provider.superRefine((config, context) => {
    const fail = (path: string) =>
      context.addIssue({ code: "custom", path: [path] });
    const live =
      config.PAYMENT_PROVIDER === "razorpay" &&
      config.RAZORPAY_KEY_ID.startsWith("rzp_live_");
    if (config.PAYMENT_PROVIDER === "razorpay" && live !== production)
      fail("RAZORPAY_KEY_ID");
    if (production && config.PAYMENT_PROVIDER !== "razorpay")
      fail("PAYMENT_PROVIDER");
    if (production && RULES.status !== "APPROVED") fail("CHECKOUT_ENABLED");
  });

/**
 * For the worker. Null when there is no provider to ask: holds then expire
 * unasked, even with checkout on, so stock is never left held. A broken
 * setting is an error only with checkout on.
 */
export function workerPayments(env: NodeJS.ProcessEnv): PaymentConfig | null {
  if (!env.PAYMENT_PROVIDER) return null;
  const read = paymentEnvSchema(env.NODE_ENV === "production").safeParse(env);
  if (read.success) return read.data;
  if (env.CHECKOUT_ENABLED === "true")
    throw new SettingsError("payment", read.error.issues);
  return null;
}
