ALTER TABLE "CarrierClient" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "CarrierClient" ADD COLUMN "nameKey" VARCHAR(160);
CREATE UNIQUE INDEX "CarrierClient_carrierProfileId_nameKey_key" ON "CarrierClient"("carrierProfileId", "nameKey");
