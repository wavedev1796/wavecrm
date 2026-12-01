CREATE TABLE "SalesGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SalesGoal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SalesGoal_amount_month_check" CHECK ("amount" >= 0 AND "month" BETWEEN 1 AND 12)
);

CREATE UNIQUE INDEX "SalesGoal_userId_year_month_key" ON "SalesGoal"("userId", "year", "month");
CREATE INDEX "SalesGoal_year_month_idx" ON "SalesGoal"("year", "month");

ALTER TABLE "SalesGoal" ADD CONSTRAINT "SalesGoal_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesGoal" ADD CONSTRAINT "SalesGoal_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
