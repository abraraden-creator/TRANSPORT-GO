CREATE TABLE "ShipmentBilling" (
  "shipmentId" UUID NOT NULL,
  "companyName" VARCHAR(160) NOT NULL,
  "companyKey" VARCHAR(160) NOT NULL,
  "month" VARCHAR(7) NOT NULL,
  "dueDate" DATE NOT NULL,
  "paidAt" DATE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShipmentBilling_pkey" PRIMARY KEY ("shipmentId"),
  CONSTRAINT "ShipmentBilling_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ShipmentBilling_companyKey_month_idx" ON "ShipmentBilling"("companyKey", "month");
