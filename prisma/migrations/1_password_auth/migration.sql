-- Add password-only authentication and remove the OTP login table.
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LoginAttempt_employeeId_key" ON "LoginAttempt"("employeeId");

DROP TABLE IF EXISTS "OtpCode";