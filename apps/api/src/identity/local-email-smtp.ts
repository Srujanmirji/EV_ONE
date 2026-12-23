import nodemailer from "nodemailer";
import type { LocalEmailSmtp } from "./local-email-config.js";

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
        subject: "Your EVONE sign-in code",
        text: `Your EVONE sign-in code is ${otp}. It expires in five minutes.\n\nIf you did not request this code, ignore this message.`,
      });
      if (result.accepted.length !== 1) throw new Error();
    } catch {
      throw new Error("Email delivery is unavailable");
    }
  };
}
