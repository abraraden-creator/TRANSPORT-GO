-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- Création du type énuméré
CREATE TYPE "Role" AS ENUM ('CLIENT', 'CARRIER', 'ADMIN');

-- Création du type énuméré
CREATE TYPE "VehicleType" AS ENUM ('VAN', 'TRUCK_SMALL', 'TRUCK_MEDIUM', 'TRUCK_LARGE', 'SEMI_TRAILER');

-- Création du type énuméré
CREATE TYPE "ShipmentStatus" AS ENUM ('PENDING', 'QUOTED', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED');

-- Création du type énuméré
CREATE TYPE "QuoteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- Création du type énuméré
CREATE TYPE "Platform" AS ENUM ('WEB', 'ANDROID', 'IOS');

-- Création de la table
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" VARCHAR(100) NOT NULL,
    "lastName" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CLIENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "CarrierProfile" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "companyName" VARCHAR(160) NOT NULL,
    "licenseNumber" VARCHAR(100) NOT NULL,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CarrierProfile_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "Vehicle" (
    "id" UUID NOT NULL,
    "carrierProfileId" UUID NOT NULL,
    "type" "VehicleType" NOT NULL,
    "plateNumber" VARCHAR(30) NOT NULL,
    "capacityKg" DOUBLE PRECISION NOT NULL,
    "volumeM3" DOUBLE PRECISION NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "Shipment" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "pickupAddress" VARCHAR(300) NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "dropoffAddress" VARCHAR(300) NOT NULL,
    "dropoffLat" DOUBLE PRECISION NOT NULL,
    "dropoffLng" DOUBLE PRECISION NOT NULL,
    "pickupDate" TIMESTAMP(3) NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL,
    "volumeM3" DOUBLE PRECISION NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'PENDING',
    "acceptedQuoteId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "Quote" (
    "id" UUID NOT NULL,
    "shipmentId" UUID NOT NULL,
    "carrierId" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'DJF',
    "message" VARCHAR(2000),
    "status" "QuoteStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "Review" (
    "id" UUID NOT NULL,
    "shipmentId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "targetId" UUID NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" VARCHAR(2000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- Création de la table
CREATE TABLE "DeviceToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "token" VARCHAR(2048) NOT NULL,
    "platform" "Platform" NOT NULL,

    CONSTRAINT "DeviceToken_pkey" PRIMARY KEY ("id")
);

-- Création de l'index
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- Création de l'index
CREATE INDEX "User_role_createdAt_idx" ON "User"("role", "createdAt");

-- Création de l'index
CREATE UNIQUE INDEX "CarrierProfile_userId_key" ON "CarrierProfile"("userId");

-- Création de l'index
CREATE INDEX "CarrierProfile_isVerified_idx" ON "CarrierProfile"("isVerified");

-- Création de l'index
CREATE UNIQUE INDEX "Vehicle_plateNumber_key" ON "Vehicle"("plateNumber");

-- Création de l'index
CREATE INDEX "Vehicle_carrierProfileId_isActive_idx" ON "Vehicle"("carrierProfileId", "isActive");

-- Création de l'index
CREATE UNIQUE INDEX "Shipment_acceptedQuoteId_key" ON "Shipment"("acceptedQuoteId");

-- Création de l'index
CREATE INDEX "Shipment_clientId_createdAt_idx" ON "Shipment"("clientId", "createdAt");

-- Création de l'index
CREATE INDEX "Shipment_status_pickupDate_idx" ON "Shipment"("status", "pickupDate");

-- Création de l'index
CREATE INDEX "Quote_carrierId_status_idx" ON "Quote"("carrierId", "status");

-- Création de l'index
CREATE INDEX "Quote_vehicleId_idx" ON "Quote"("vehicleId");

-- Création de l'index
CREATE UNIQUE INDEX "Quote_shipmentId_carrierId_key" ON "Quote"("shipmentId", "carrierId");

-- Création de l'index
CREATE INDEX "Review_targetId_createdAt_idx" ON "Review"("targetId", "createdAt");

-- Création de l'index
CREATE INDEX "Review_authorId_idx" ON "Review"("authorId");

-- Création de l'index
CREATE UNIQUE INDEX "Review_shipmentId_authorId_key" ON "Review"("shipmentId", "authorId");

-- Création de l'index
CREATE UNIQUE INDEX "DeviceToken_token_key" ON "DeviceToken"("token");

-- Création de l'index
CREATE INDEX "DeviceToken_userId_idx" ON "DeviceToken"("userId");

-- Ajout de la clé étrangère
ALTER TABLE "CarrierProfile" ADD CONSTRAINT "CarrierProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_carrierProfileId_fkey" FOREIGN KEY ("carrierProfileId") REFERENCES "CarrierProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_acceptedQuoteId_fkey" FOREIGN KEY ("acceptedQuoteId") REFERENCES "Quote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "CarrierProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Review" ADD CONSTRAINT "Review_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Review" ADD CONSTRAINT "Review_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "Review" ADD CONSTRAINT "Review_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajout de la clé étrangère
ALTER TABLE "DeviceToken" ADD CONSTRAINT "DeviceToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Garanties métier indépendantes de la validation applicative.
ALTER TABLE "Review" ADD CONSTRAINT "Review_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "Review" ADD CONSTRAINT "Review_distinct_users_check" CHECK ("authorId" <> "targetId");
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_capacity_check"
  CHECK ("capacityKg" > 0 AND "capacityKg" < 'Infinity'::float8 AND "volumeM3" > 0 AND "volumeM3" < 'Infinity'::float8);
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_dimensions_check"
  CHECK ("weightKg" > 0 AND "weightKg" < 'Infinity'::float8 AND "volumeM3" > 0 AND "volumeM3" < 'Infinity'::float8);
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_coordinates_check"
  CHECK ("pickupLat" BETWEEN -90 AND 90 AND "dropoffLat" BETWEEN -90 AND 90
    AND "pickupLng" BETWEEN -180 AND 180 AND "dropoffLng" BETWEEN -180 AND 180);
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_price_check" CHECK ("price" > 0 AND "price" < 'Infinity'::numeric);
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
