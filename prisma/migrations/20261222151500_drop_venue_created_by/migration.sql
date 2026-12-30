ALTER TABLE "Venue" DROP CONSTRAINT "Venue_createdById_fkey";

DROP INDEX "Venue_createdById_idx";

ALTER TABLE "Venue" DROP COLUMN "createdById";
