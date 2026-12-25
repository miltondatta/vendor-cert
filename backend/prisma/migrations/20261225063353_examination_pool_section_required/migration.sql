/*
  Warnings:

  - Made the column `section_id` on table `examination_question_pools` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE "examination_question_pools" DROP CONSTRAINT "examination_question_pools_section_id_fkey";

-- AlterTable
ALTER TABLE "examination_question_pools" ALTER COLUMN "section_id" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "examination_question_pools" ADD CONSTRAINT "examination_question_pools_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "examination_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
