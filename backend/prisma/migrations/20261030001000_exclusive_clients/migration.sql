ALTER TABLE "Shipment" ADD COLUMN "recipientCarrierId" UUID, ADD COLUMN "requestCompanyName" VARCHAR(160);
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_recipientCarrierId_fkey" FOREIGN KEY ("recipientCarrierId") REFERENCES "CarrierProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Shipment_recipientCarrierId_status_pickupDate_idx" ON "Shipment"("recipientCarrierId", "status", "pickupDate");
CREATE TABLE "CarrierClient" (
  "id" UUID NOT NULL,
  "carrierProfileId" UUID NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "companyName" VARCHAR(160) NOT NULL,
  "clientId" UUID,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CarrierClient_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CarrierClient_carrierProfileId_fkey" FOREIGN KEY ("carrierProfileId") REFERENCES "CarrierProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CarrierClient_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CarrierClient_clientId_key" ON "CarrierClient"("clientId");
CREATE UNIQUE INDEX "CarrierClient_carrierProfileId_email_key" ON "CarrierClient"("carrierProfileId", "email");
CREATE INDEX "CarrierClient_email_idx" ON "CarrierClient"("email");
