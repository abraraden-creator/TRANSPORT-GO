-- Keep existing locations; new address-only requests have no invented GPS location.
ALTER TABLE "Shipment"
  ALTER COLUMN "pickupLat" DROP NOT NULL,
  ALTER COLUMN "pickupLng" DROP NOT NULL,
  ALTER COLUMN "dropoffLat" DROP NOT NULL,
  ALTER COLUMN "dropoffLng" DROP NOT NULL;
