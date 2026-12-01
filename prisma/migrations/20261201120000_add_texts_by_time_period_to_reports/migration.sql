-- AlterTable
-- Nullable column with a constant default: metadata-only change in Postgres 11+, no table rewrite.
ALTER TABLE "Reports" ADD COLUMN "textsByTimePeriod" JSONB DEFAULT '{}';
