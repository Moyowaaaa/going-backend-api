import type { INestApplication } from '@nestjs/common';
import express from 'express';
import type { IncomingMessage, ServerResponse } from 'http';

type RawBodyRequest = IncomingMessage & { rawBody?: Buffer };

const PAYSTACK_WEBHOOK_PATH = '/webhooks/paystack';

function capturePaystackBody(
  req: IncomingMessage,
  _res: ServerResponse,
  buf: Buffer,
): void {
  const url = (req as { originalUrl?: string }).originalUrl ?? req.url ?? '';

  if (url.split('?')[0] === PAYSTACK_WEBHOOK_PATH) {
    (req as RawBodyRequest).rawBody = Buffer.from(buf);
  }
}

/**
 * Paystack signs the exact bytes it POSTs. Nest's default JSON parser throws
 * those bytes away, so capture them before parsing for the webhook route only.
 */
export function configureRawBody(app: INestApplication): void {
  // Cover and gallery uploads arrive as base64 JSON. One 5 MB photo encodes
  // to a little under 7 MB, so the default 100 KB parser would refuse it.
  app.use(express.json({ limit: '8mb', verify: capturePaystackBody }));
  app.use(express.urlencoded({ extended: true, verify: capturePaystackBody }));
}
