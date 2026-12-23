import nodemailer from "nodemailer";
import { resendMailer } from "../email/resend.js";
import type { LocalEmailResend, LocalEmailSmtp } from "./local-email-config.js";

const codeMail = (otp: string) => ({
  subject: "Your EVONE sign-in code",
  text: `Your EVONE sign-in code is ${otp}. It expires in five minutes.\n\nIf you did not request this code, ignore this message.`,
});

export function resendCodeDelivery(
  config: LocalEmailResend,
  request?: typeof fetch,
) {
  const send = resendMailer(config, request);
  // No idempotency key: every code is a different message.
  return ({ email, otp }: { email: string; otp: string }) =>
    send({ to: email, ...codeMail(otp) });
}

export function smtpCodeDelivery(config: LocalEmailSmtp) {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.tls === "implicit",
    requireTLS: config.tls === "starttls",
    ignoreTLS: config.tls === "loopback",
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    ...(config.user && config.password
      ? { auth: { user: config.user, pass: config.password } }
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
  return async ({ email, otp }: { email: string; otp: string }) => {
    if (config.recipient && email !== config.recipient)
      throw new Error("Email delivery is unavailable");
    try {
      const result = await transport.sendMail({
        from: config.from,
        to: email,
        ...codeMail(otp),
      });
      if (result.accepted.length !== 1) throw new Error();
    } catch {
      throw new Error("Email delivery is unavailable");
    }
  };
}
