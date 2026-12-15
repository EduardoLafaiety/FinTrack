-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "Flow" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "Kind" AS ENUM ('INCOME', 'EXPENSE', 'TRANSFER');

-- CreateEnum
CREATE TYPE "Frequency" AS ENUM ('WEEKLY', 'MONTHLY', 'YEARLY');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "hash" CHAR(64) NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "type" "AccountType" NOT NULL,
    "initialBalance" BIGINT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "userId" UUID NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "type" "Flow" NOT NULL,
    "icon" VARCHAR(40) NOT NULL,
    "color" CHAR(7) NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "userId" UUID NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entry" (
    "id" UUID NOT NULL,
    "type" "Kind" NOT NULL,
    "description" VARCHAR(160) NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "destinationId" UUID,
    "categoryId" UUID,
    "recurrenceId" UUID,
    "occurrenceDate" DATE,

    CONSTRAINT "Entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "limit" BIGINT NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recurrence" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "type" "Flow" NOT NULL,
    "description" VARCHAR(160) NOT NULL,
    "amount" BIGINT NOT NULL,
    "frequency" "Frequency" NOT NULL,
    "nextDate" DATE NOT NULL,
    "referenceDate" DATE NOT NULL,
    "lastConfirmedDate" DATE,
    "paused" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Recurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Account_userId_id_key" ON "Account"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Account_userId_name_key" ON "Account"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_id_key" ON "Category"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_type_name_key" ON "Category"("userId", "type", "name");

-- CreateIndex
CREATE INDEX "Entry_userId_date_createdAt_id_idx" ON "Entry"("userId", "date" DESC, "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Entry_userId_accountId_date_idx" ON "Entry"("userId", "accountId", "date");

-- CreateIndex
CREATE INDEX "Entry_userId_destinationId_date_idx" ON "Entry"("userId", "destinationId", "date");

-- CreateIndex
CREATE INDEX "Entry_userId_categoryId_date_idx" ON "Entry"("userId", "categoryId", "date");

-- CreateIndex
CREATE INDEX "Entry_userId_type_date_idx" ON "Entry"("userId", "type", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Entry_userId_recurrenceId_occurrenceDate_key" ON "Entry"("userId", "recurrenceId", "occurrenceDate");

-- CreateIndex
CREATE INDEX "Budget_userId_categoryId_idx" ON "Budget"("userId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Budget_userId_month_categoryId_key" ON "Budget"("userId", "month", "categoryId");

-- CreateIndex
CREATE INDEX "Recurrence_userId_paused_nextDate_idx" ON "Recurrence"("userId", "paused", "nextDate");

-- CreateIndex
CREATE INDEX "Recurrence_userId_categoryId_idx" ON "Recurrence"("userId", "categoryId");

-- CreateIndex
CREATE INDEX "Recurrence_userId_accountId_idx" ON "Recurrence"("userId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "Recurrence_userId_id_key" ON "Recurrence"("userId", "id");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_accountId_fkey" FOREIGN KEY ("userId", "accountId") REFERENCES "Account"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_destinationId_fkey" FOREIGN KEY ("userId", "destinationId") REFERENCES "Account"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_recurrenceId_fkey" FOREIGN KEY ("userId", "recurrenceId") REFERENCES "Recurrence"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_userId_accountId_fkey" FOREIGN KEY ("userId", "accountId") REFERENCES "Account"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Invariantes financeiras que extrapolam os tipos do Prisma.
ALTER TABLE "Entry"
  ADD CONSTRAINT positive_amount CHECK (amount > 0),
  ADD CONSTRAINT valid_entry CHECK (
    (type = 'TRANSFER' AND "destinationId" IS NOT NULL
       AND "destinationId" <> "accountId" AND "categoryId" IS NULL)
    OR (type IN ('INCOME', 'EXPENSE') AND "destinationId" IS NULL
       AND "categoryId" IS NOT NULL AND length(trim(description)) > 0)
  ),
  ADD CONSTRAINT valid_occurrence CHECK (("recurrenceId" IS NULL) = ("occurrenceDate" IS NULL));

ALTER TABLE "Budget"
  ADD CONSTRAINT positive_limit CHECK ("limit" > 0),
  ADD CONSTRAINT valid_month CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

ALTER TABLE "Recurrence"
  ADD CONSTRAINT positive_amount CHECK (amount > 0),
  ADD CONSTRAINT due_after_confirmation CHECK ("nextDate" > "lastConfirmedDate");
