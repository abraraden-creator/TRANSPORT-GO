ALTER TYPE "QuoteStatus" ADD VALUE 'INVALIDATED';
ALTER TABLE "Shipment" ADD COLUMN "pickupTimeStart" VARCHAR(5), ADD COLUMN "pickupTimeEnd" VARCHAR(5), ADD COLUMN "cargoPhoto" TEXT, ADD COLUMN "cancelledByClient" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "ClientAddress" ("id" UUID NOT NULL, "userId" UUID NOT NULL, "label" VARCHAR(80) NOT NULL, "address" VARCHAR(300) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "ClientAddress_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ClientAddress_userId_label_idx" ON "ClientAddress"("userId", "label");
ALTER TABLE "ClientAddress" ADD CONSTRAINT "ClientAddress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
