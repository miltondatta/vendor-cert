-- CreateTable
CREATE TABLE "_backend_foundation_check" (
    "id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "_backend_foundation_check_pkey" PRIMARY KEY ("id")
);

