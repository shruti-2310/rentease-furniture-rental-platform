import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Email adapter. MAIL_DRIVER=console (default) logs emails instead of sending;
 * MAIL_DRIVER=smtp sends via Nodemailer. Email failures never break the request.
 */
let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transporter;
}

export const sentMailForTests: MailMessage[] = [];

/** Last 50 messages, kept only for the E2E suite (E2E_TEST_HOOKS=true) so it can open email links. */
export const recentMailForE2E: MailMessage[] = [];

export async function sendMail(msg: MailMessage): Promise<void> {
  try {
    if (env.isTest) {
      sentMailForTests.push(msg);
      return;
    }
    if (env.E2E_TEST_HOOKS === 'true') {
      recentMailForE2E.push(msg);
      if (recentMailForE2E.length > 50) recentMailForE2E.shift();
    }
    if (env.MAIL_DRIVER === 'console') {
      logger.info({ to: msg.to, subject: msg.subject }, `[mail:console] ${msg.text.slice(0, 300)}`);
      return;
    }
    await getTransporter().sendMail({ from: env.MAIL_FROM, ...msg });
  } catch (err) {
    logger.error({ err, to: msg.to, subject: msg.subject }, 'Failed to send email');
  }
}
