# Going API

NestJS API for Going, a Nigeria-first event ticketing app. Buyers browse events, pay, and hold tickets. Organizers draft, publish, and check guests in at the door.

The mobile client lives in `going-mobile-app`.

## Setup

```bash
pnpm install
cp .env.example .env
```

Fill `.env` with a Postgres `DATABASE_URL` and a long `JWT_SECRET`. Local mail writes `.eml` files to `var/mail` when `MAIL_TRANSPORT=file`.

```bash
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm run start:dev
```

The process listens on `PORT` (default `5000`). Swagger is served at `/docs`.

## What the API covers

- Auth: register, login, refresh rotation, password reset, email verification
- Events: drafts, publish, cancel, complete, cover and gallery images
- Tickets: ticket types, checkout, issued passes, door check-in by `qrToken`
- Payments: Paystack or Flutterwave, plus a local `mock` provider
- Notifications: in-app inbox and Expo push

Draft events are visible only to the organizer. Venues are place snapshots from the map search and are not edited after they are stored.

## Tests

```bash
pnpm test
pnpm run test:e2e
```

## Production notes

- Set `MAIL_TRANSPORT` to `smtp` or `resend` and a real `MAIL_FROM`
- Set `PUBLIC_BASE_URL` so image URLs are absolute
- Register payment webhooks and keep provider secrets out of the client
- Auth routes allow 10 requests per minute per IP; other routes allow 100
- To send traces and errors to NestJS Observe, run `npx @nestjs/observe link`
