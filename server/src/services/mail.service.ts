import nodemailer from 'nodemailer';
import { env } from '../config/env';

/** Sends an email when SMTP is configured (EMAIL_USER); otherwise does nothing. */
export async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  if (!env.EMAIL_USER) return false;
  try {
    const transporter = nodemailer.createTransport({
      host: env.EMAIL_HOST,
      port: parseInt(env.EMAIL_PORT),
      auth: { user: env.EMAIL_USER, pass: env.EMAIL_PASS },
    });
    await transporter.sendMail({ from: env.EMAIL_FROM, to, subject, html });
    return true;
  } catch (err) {
    console.warn(`⚠️  Failed to send email "${subject}":`, (err as Error).message);
    return false;
  }
}

/** Escape user-provided text (trip names, people's names) before putting it in an email. */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
