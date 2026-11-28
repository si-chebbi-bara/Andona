-- CreateTable
CREATE TABLE "global_usage" (
    "day" DATE NOT NULL,
    "aiRequests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "global_usage_pkey" PRIMARY KEY ("day")
);
