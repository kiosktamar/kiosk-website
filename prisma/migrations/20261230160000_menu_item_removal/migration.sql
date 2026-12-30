-- Lets the manager remove categories and toppings that appear in past orders, as products already could.
-- A removed row stays only for the order history (is_archived = true).
ALTER TABLE "Categories" ADD COLUMN "is_archived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Toppings" ADD COLUMN "is_archived" BOOLEAN NOT NULL DEFAULT false;

-- Names are unique among active rows only, so a removed item does not block a new one with its name.
DROP INDEX "Categories_name_key";
DROP INDEX "Products_category_id_name_key";
DROP INDEX "Toppings_kind_name_key";
CREATE UNIQUE INDEX "Categories_name_key" ON "Categories"("name") WHERE (NOT is_archived);
CREATE UNIQUE INDEX "Products_category_id_name_key" ON "Products"("category_id", "name") WHERE (NOT is_archived);
CREATE UNIQUE INDEX "Toppings_kind_name_key" ON "Toppings"("kind", "name") WHERE (NOT is_archived);
