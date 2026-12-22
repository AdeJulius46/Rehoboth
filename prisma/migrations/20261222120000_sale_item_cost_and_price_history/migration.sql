-- All or nothing: if any statement fails, nothing in this migration is applied.
BEGIN;

-- Record each sale line's cost at the moment of sale, so a later cost price
-- change never rewrites past profit.
--
-- Left nullable on purpose: during a deploy this migration runs before the new
-- code is live, and the old code (which doesn't know this column) must still be
-- able to save sales. Reports fall back to the product's cost price for any
-- line without one.
ALTER TABLE "SaleItem" ADD COLUMN "unitCost" DECIMAL(12,2);

-- No product's cost price had been changed before this migration, so each
-- product's current cost price is exactly what its past sales cost.
UPDATE "SaleItem" AS si
SET "unitCost" = p."costPrice"
FROM "Product" AS p
WHERE si."productId" = p."id" AND si."unitCost" IS NULL;

-- CreateTable
CREATE TABLE "ProductPriceChange" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "oldCostPrice" DECIMAL(12,2) NOT NULL,
    "newCostPrice" DECIMAL(12,2) NOT NULL,
    "oldSellingPrice" DECIMAL(12,2) NOT NULL,
    "newSellingPrice" DECIMAL(12,2) NOT NULL,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductPriceChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductPriceChange_productId_createdAt_idx" ON "ProductPriceChange"("productId", "createdAt");

-- AddForeignKey
ALTER TABLE "ProductPriceChange" ADD CONSTRAINT "ProductPriceChange_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPriceChange" ADD CONSTRAINT "ProductPriceChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
