ALTER TABLE "Call"
  ADD COLUMN "reply" TEXT,
  ADD COLUMN "conversationId" TEXT,
  ADD COLUMN "userId" TEXT;

ALTER TABLE "Call"
  ADD CONSTRAINT "Call_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE
  ON UPDATE CASCADE;

CREATE INDEX "Call_clientId_userId_createdAt_idx"
  ON "Call"("clientId", "userId", "createdAt");

CREATE INDEX "Call_conversationId_idx"
  ON "Call"("conversationId");
