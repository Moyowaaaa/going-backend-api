CREATE TYPE "NotificationType" AS ENUM ('ORDER_CONFIRMED', 'ORDER_EXPIRED', 'ORDER_CANCELLED', 'PAYMENT_FAILED', 'EVENT_REMINDER');

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "dedupeKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Notification" ("id", "userId", "type", "title", "body", "data", "dedupeKey")
SELECT
    gen_random_uuid(),
    "userId",
    'ORDER_CONFIRMED',
    'Order confirmed',
    'Your order is confirmed and your tickets are ready in My Tickets.',
    jsonb_build_object('orderId', "id"),
    'ORDER_CONFIRMED:' || "id"
FROM "Order"
WHERE "status" = 'PAID'
ON CONFLICT ("dedupeKey") DO NOTHING;
