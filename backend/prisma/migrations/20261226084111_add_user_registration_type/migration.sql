-- CreateEnum
CREATE TYPE "registration_type" AS ENUM ('candidate', 'company_academy');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "registration_type" "registration_type";
