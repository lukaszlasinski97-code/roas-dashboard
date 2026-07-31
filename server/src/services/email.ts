import nodemailer from "nodemailer";
import { env } from "../env";
import { logger } from "../utils/logger";

const transporter = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    })
  : null;

export async function sendMail(to: string, subject: string, html: string) {
  if (!transporter) {
    logger.warn({ to, subject }, "SMTP nieskonfigurowany — pomijam wysyłkę e-maila (ustaw SMTP_HOST w .env)");
    return;
  }
  try {
    await transporter.sendMail({ from: env.smtp.from, to, subject, html });
  } catch (err) {
    logger.error({ err, to, subject }, "Nie udało się wysłać e-maila");
  }
}

export function newLeadEmail(params: { leadName: string; brandName: string; formName: string; leadUrl: string }) {
  return {
    subject: `Nowy lead: ${params.leadName} (${params.brandName})`,
    html: `
      <p>Nowy lead z formularza <strong>${params.formName}</strong> (${params.brandName}).</p>
      <p><strong>${params.leadName}</strong></p>
      <p>Świeże leady konwertują najlepiej — odezwij się jak najszybciej.</p>
      <p><a href="${params.leadUrl}">Otwórz lead w panelu</a></p>
    `,
  };
}
