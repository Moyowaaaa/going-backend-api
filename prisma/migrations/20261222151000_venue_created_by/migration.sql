ALTER TABLE "Venue" ADD COLUMN "createdById" TEXT;

CREATE INDEX "Venue_createdById_idx" ON "Venue"("createdById");

ALTER TABLE "Venue" ADD CONSTRAINT "Venue_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
