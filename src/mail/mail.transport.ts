import {
  FileMailTransport,
  ResendTransport,
  SmtpTransport,
  type MailTransport,
} from '@nestjs/mail';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is required when MAIL_TRANSPORT is "${process.env.MAIL_TRANSPORT}"`,
    );
  }
  return value;
}

/** File transport in development; SMTP or Resend when those env vars are set. */
export function mailTransport(): MailTransport {
  switch (process.env.MAIL_TRANSPORT ?? 'file') {
    case 'file':
      return new FileMailTransport({
        directory: process.env.MAIL_DIRECTORY ?? 'var/mail',
      });
    case 'smtp':
      return new SmtpTransport({
        url: required('SMTP_URL'),
        pool: true,
      });
    case 'resend':
      return new ResendTransport({ apiKey: required('RESEND_API_KEY') });
    default:
      throw new Error(
        `MAIL_TRANSPORT must be "file", "smtp" or "resend" (got "${process.env.MAIL_TRANSPORT}")`,
      );
  }
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function appLink(path: string, token: string) {
  const base = process.env.APP_LINK_BASE ?? 'goingweb://';
  const prefix = base.endsWith('://')
    ? base
    : `${base.replace(/\/+$/, '')}/`;
  return `${prefix}${path}?token=${encodeURIComponent(token)}`;
}
