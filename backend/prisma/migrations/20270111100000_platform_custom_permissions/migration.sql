-- CreateEnum
CREATE TYPE "permission_type" AS ENUM ('system', 'custom');

-- AlterTable
ALTER TABLE "permissions" ADD COLUMN     "type" "permission_type" NOT NULL DEFAULT 'system',
ADD COLUMN     "action_type" TEXT,
ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "deleted_at" TIMESTAMP(3);
