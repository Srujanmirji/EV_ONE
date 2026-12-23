import nodemailer from "nodemailer";
import { resendMailer } from "../email/resend.js";
import type { NoticeConfig } from "./config.js";

export interface Notice {
  to: string;
  subject: string;
  text: string;
  /** Stable per notice, so a redelivery after a crash is recognisably the same mail. */
  id: string;
}
export type SendNotice = (notice: Notice) => Promise<void>;

export function noticeSender(
  config: NoticeConfig,
  request?: typeof fetch,
): SendNotice {
  if (config.NOTICE_EMAIL_TRANSPORT === "smtp") return smtpSender(config);
  const send = resendMailer(
    {
      apiKey: config.NOTICE_RESEND_API_KEY,
      from: config.NOTICE_RESEND_FROM,
    },
    request,
  );
  return ({ id, ...mail }) => send({ ...mail, idempotencyKey: id });
}

function smtpSender(
  config: Extract<NoticeConfig, { NOTICE_EMAIL_TRANSPORT: "smtp" }>,
): SendNotice {
  const tls = config.NOTICE_SMTP_TLS;
  const transport = nodemailer.createTransport({
    host: config.NOTICE_SMTP_HOST,
    port: config.NOTICE_SMTP_PORT,
    secure: tls === "implicit",
    requireTLS: tls === "starttls",
    ignoreTLS: tls === "loopback",
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    ...(config.NOTICE_SMTP_USER && config.NOTICE_SMTP_PASSWORD
      ? {
          auth: {
            user: config.NOTICE_SMTP_USER,
            pass: config.NOTICE_SMTP_PASSWORD,
          },
        }
      : {}),
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 3000,
    dnsTimeout: 3000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });
  const domain = config.NOTICE_SMTP_FROM.split("@")[1]!;
  return async ({ to, subject, text, id }) => {
    try {
      // A test server must never be handed a real person's address.
      if (tls === "loopback" && !to.toLowerCase().endsWith("@example.test"))
        throw new Error();
      const result = await transport.sendMail({
        from: config.NOTICE_SMTP_FROM,
        to: { name: "", address: to },
        subject,
        text,
        messageId: `<${id}@${domain}>`,
      });
      if (result.accepted.length !== 1) throw new Error();
    } catch {
      // SMTP errors quote addresses; this one is safe to log or store.
      throw new Error("Email delivery is unavailable");
    }
  };
}
