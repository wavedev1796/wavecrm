CREATE TYPE "DealChannel" AS ENUM ('WHATSAPP', 'PHONE', 'EMAIL', 'WEB', 'SOCIAL', 'REFERRAL', 'IN_PERSON', 'OTHER');
CREATE TYPE "DealPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "DealType" AS ENUM ('NEW_BUSINESS', 'EXISTING_CLIENT');
ALTER TYPE "ActivityType" ADD VALUE 'WHATSAPP';

ALTER TABLE "Deal"
    ALTER COLUMN "value" DROP NOT NULL,
    ADD COLUMN "channel" "DealChannel",
    ADD COLUMN "contactedAt" TIMESTAMP(3),
    ADD COLUMN "channelDetail" VARCHAR(120),
    ADD COLUMN "description" TEXT,
    ADD COLUMN "priority" "DealPriority" NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN "dealType" "DealType";

CREATE INDEX "Deal_status_closedAt_ownerId_idx" ON "Deal"("status", "closedAt", "ownerId");
CREATE INDEX "Deal_channel_idx" ON "Deal"("channel");
CREATE INDEX "Deal_priority_idx" ON "Deal"("priority");
