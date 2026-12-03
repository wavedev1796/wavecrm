-- CRM-105 (Sprint 6): visto bueno del ADMIN sobre la cotización aceptada. Aditiva: las existentes quedan sin aprobación.
-- CreateEnum
CREATE TYPE "WinApprovalStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN "approvalNote" TEXT,
ADD COLUMN "approvalStatus" "WinApprovalStatus",
ADD COLUMN "approvedAt" TIMESTAMP(3),
ADD COLUMN "approvedById" TEXT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
