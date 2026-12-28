import { createHash } from "node:crypto";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import type { DbClient, Prisma } from "@evone/db";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import { logEvent, reportError } from "../observability/telemetry.js";
import { paymentEntity, refundEntity, verifyWebhook } from "./provider.js";
import { applyCapture, applyRefund } from "./transitions.js";

// The event name is read first: only handled events need a particular shape.
const envelope = z.object({
  event: z.string().min(1).max(64),
  payload: z.unknown(),
});
const paymentPayload = z.object({
  payment: z.object({ entity: paymentEntity }),
});
const refundPayload = z.object({
  refund: z.object({ entity: refundEntity }),
});

type Apply = (tx: Prisma.TransactionClient) => Promise<string>;
const outcome =
  (value: string): Apply =>
  () =>
    Promise.resolve(value);

/** Reads only the fields that are checked. */
function handler({ event, payload }: z.infer<typeof envelope>): Apply {
  if (event === "payment.captured" || event === "order.paid") {
    const read = paymentPayload.safeParse(payload);
    if (!read.success) return outcome("UNREADABLE");
    return (tx) => applyCapture(tx, read.data.payment.entity);
  }
  if (event === "refund.processed" || event === "refund.failed") {
    const read = refundPayload.safeParse(payload);
    if (!read.success) return outcome("UNREADABLE");
    const status = event === "refund.processed" ? "processed" : "failed";
    return (tx) => applyRefund(tx, { ...read.data.refund.entity, status });
  }
  return outcome("IGNORED");
}

/**
 * Null when the body is not an event at all. It is still acknowledged: Razorpay
 * retries any other answer and then disables the webhook for every order.
 */
function parse(body: Buffer) {
  try {
    return envelope.parse(JSON.parse(body.toString("utf8")));
  } catch {
    return null;
  }
}

@Injectable()
export class WebhookService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async receive(
    requestId: string,
    body: Buffer | undefined,
    signature: string | undefined,
    eventId: string | undefined,
  ) {
    const secret = this.config.payments?.PAYMENT_WEBHOOK_SECRET;
    if (!secret) throw new NotFoundException();
    if (!body || !signature || !verifyWebhook(body, signature, secret))
      throw new BadRequestException("Invalid signature");
    if (!eventId || eventId.length > 64)
      throw new BadRequestException("Missing event id");
    const event = parse(body);
    const type = event?.event ?? "unreadable";
    const apply = event ? handler(event) : outcome("UNREADABLE");
    // The signed body is the replay key; the event id header is not signed.
    const bodyDigest = createHash("sha256").update(body).digest("hex");
    try {
      const outcome = await this.db.$transaction(async (tx) => {
        const { count } = await tx.paymentEvent.createMany({
          data: [{ bodyDigest, eventId, type, outcome: "RECEIVED" }],
          skipDuplicates: true,
        });
        if (!count) return "DUPLICATE";
        // Same transaction: a failure here forgets the delivery, so it retries.
        const result = await apply(tx);
        await tx.paymentEvent.update({
          where: { bodyDigest },
          data: { outcome: result },
        });
        return result;
      });
      logEvent("info", "payment.webhook", { requestId });
      if (
        /MISMATCH|EXTRA|AFTER_CLOSE|UNKNOWN|UNREADABLE|REFUND_FAILED/.test(
          outcome,
        )
      )
        reportError("payment.needs_review", { requestId });
    } catch {
      reportError("payment.webhook_failed", { requestId });
      throw new ServiceUnavailableException();
    }
    return { data: { received: true as const }, meta: { requestId } };
  }
}
