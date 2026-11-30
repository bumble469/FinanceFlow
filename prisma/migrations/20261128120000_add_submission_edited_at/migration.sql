-- AlterTable: track when a task submission was last edited
ALTER TABLE "task_submissions" ADD COLUMN "editedAt" TIMESTAMP(3);
