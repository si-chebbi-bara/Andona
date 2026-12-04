-- AlterTable: the admin can deactivate an official course (hidden from users, not deleted)
ALTER TABLE "courses" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
