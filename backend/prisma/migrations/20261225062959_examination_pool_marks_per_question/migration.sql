/*
  Warnings:

  - Added the required column `marks_per_question` to the `examination_question_pools` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "examination_question_pools" ADD COLUMN     "marks_per_question" DECIMAL(6,2) NOT NULL;
