CREATE TABLE "Appointment" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Appointment_startAt_slot_check" CHECK (EXTRACT(SECOND FROM "startAt") = 0 AND EXTRACT(MINUTE FROM "startAt") IN (0, 30)),
  CONSTRAINT "Appointment_endAt_slot_check" CHECK (EXTRACT(SECOND FROM "endAt") = 0 AND "endAt" = "startAt" + INTERVAL '30 minutes')
);
CREATE INDEX "Appointment_clientId_userId_startAt_idx" ON "Appointment"("clientId", "userId", "startAt");
CREATE INDEX "Appointment_clientId_startAt_idx" ON "Appointment"("clientId", "startAt");
-- Prisma cannot represent partial unique indexes; preserve this SQL index in future migrations.
CREATE UNIQUE INDEX "Appointment_clientId_startAt_active_key" ON "Appointment"("clientId", "startAt") WHERE "status" <> 'CANCELLED';
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
