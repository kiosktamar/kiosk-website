-- =========================================================================
-- Kiosk Tamar: מבנה מסד הנתונים המלא (PostgreSQL)
--
-- הקובץ מציג את המצב הסופי אחרי כל המיגרציות, לצורכי הגשה ובדיקה.
-- מקור האמת הוא תיקיית prisma/migrations. אין להריץ קובץ זה על מסד קיים.
--
-- 10 טבלאות, 12 מפתחות זרים, View אחד.
-- טבלאות מקשרות (רבים-לרבים):
--   ProductToppings    מוצרים <-> תוספות        מפתח ראשי מורכב
--   OrderItemToppings  שורות הזמנה <-> תוספות   מפתח ראשי מורכב
--   OrderItems         הזמנות <-> מוצרים        עם כמות, מחיר ואמצעי תשלום
-- =========================================================================

CREATE TYPE "Role" AS ENUM ('STUDENT', 'ADMIN');
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'READY', 'PAID', 'CANCELED');
CREATE TYPE "StockStatus" AS ENUM ('IN_STOCK', 'LIMITED', 'OUT_OF_STOCK');
CREATE TYPE "ProductType" AS ENUM ('SINGLE', 'COMBO');
CREATE TYPE "ToppingKind" AS ENUM ('TOPPING', 'SAUCE');
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'VOUCHER');

-- משתמשים: תלמידים ומנהל. הסיסמה נשמרת רק כ-Hash של bcrypt
CREATE TABLE "Users" (
    "user_id"            SERIAL PRIMARY KEY,
    "phone"              VARCHAR(10)    NOT NULL,
    "full_name"          VARCHAR(40)    NOT NULL,
    "password_hash"      VARCHAR(60)    NOT NULL,
    "role"               "Role"         NOT NULL DEFAULT 'STUDENT',
    "is_active"          BOOLEAN        NOT NULL DEFAULT true,
    "token_version"      INTEGER        NOT NULL DEFAULT 0,
    "failed_login_count" INTEGER        NOT NULL DEFAULT 0,
    "locked_until"       TIMESTAMPTZ(6),
    "created_at"         TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT users_phone_format    CHECK (phone ~ '^05[0-9]{8}$'),
    CONSTRAINT users_counters_nonneg CHECK (token_version >= 0 AND failed_login_count >= 0)
);

-- קטגוריות התפריט. is_archived: נמחקה על ידי המנהל ונשמרת רק עבור היסטוריית ההזמנות
CREATE TABLE "Categories" (
    "category_id"     SERIAL PRIMARY KEY,
    "name"            VARCHAR(30) NOT NULL,
    "sort_order"      INTEGER     NOT NULL DEFAULT 0,
    "allows_toppings" BOOLEAN     NOT NULL,
    "allows_sauces"   BOOLEAN     NOT NULL,
    "is_archived"     BOOLEAN     NOT NULL DEFAULT false
);

-- מוצרים בודדים ועסקיות
CREATE TABLE "Products" (
    "product_id"      SERIAL PRIMARY KEY,
    "category_id"     INTEGER        NOT NULL,
    "name"            VARCHAR(40)    NOT NULL,
    "description"     VARCHAR(150),
    "price_agorot"    INTEGER        NOT NULL,
    "product_type"    "ProductType"  NOT NULL DEFAULT 'SINGLE',
    "accepts_voucher" BOOLEAN        NOT NULL DEFAULT false,
    "stock_status"    "StockStatus"  NOT NULL DEFAULT 'IN_STOCK',
    "stock_count"     INTEGER,
    "is_archived"     BOOLEAN        NOT NULL DEFAULT false,
    "sort_order"      INTEGER        NOT NULL DEFAULT 0,
    "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Products_category_id_fkey" FOREIGN KEY ("category_id")
        REFERENCES "Categories" ("category_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT products_price_nonneg       CHECK (price_agorot >= 0),
    CONSTRAINT products_stock_count_nonneg CHECK (stock_count >= 0),
    CONSTRAINT products_limited_has_count  CHECK ((stock_status = 'LIMITED') = (stock_count IS NOT NULL)),
    CONSTRAINT products_combo_no_voucher   CHECK (NOT (product_type = 'COMBO' AND accepts_voucher)),
    CONSTRAINT products_combo_not_limited  CHECK (product_type = 'SINGLE' OR stock_status <> 'LIMITED')
);

-- תוספות ורטבים
CREATE TABLE "Toppings" (
    "topping_id"         SERIAL PRIMARY KEY,
    "name"               VARCHAR(30)   NOT NULL,
    "kind"               "ToppingKind" NOT NULL,
    "extra_price_agorot" INTEGER       NOT NULL DEFAULT 0,
    "is_available"       BOOLEAN       NOT NULL DEFAULT true,
    "sort_order"         INTEGER       NOT NULL DEFAULT 0,
    "is_archived"        BOOLEAN       NOT NULL DEFAULT false,
    CONSTRAINT toppings_extra_nonneg CHECK (extra_price_agorot >= 0)
);

-- טבלה מקשרת: אילו תוספות אפשר לבחור לכל מוצר
CREATE TABLE "ProductToppings" (
    "product_id" INTEGER NOT NULL,
    "topping_id" INTEGER NOT NULL,
    CONSTRAINT "ProductToppings_pkey" PRIMARY KEY ("product_id", "topping_id"),
    CONSTRAINT "ProductToppings_product_id_fkey" FOREIGN KEY ("product_id")
        REFERENCES "Products" ("product_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductToppings_topping_id_fkey" FOREIGN KEY ("topping_id")
        REFERENCES "Toppings" ("topping_id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- רכיבי עסקית: מוצר קבוע, או בחירה מקטגוריה
CREATE TABLE "ComboComponents" (
    "component_id"       SERIAL PRIMARY KEY,
    "combo_id"           INTEGER     NOT NULL,
    "slot_label"         VARCHAR(20) NOT NULL,
    "fixed_product_id"   INTEGER,
    "choice_category_id" INTEGER,
    "sort_order"         INTEGER     NOT NULL,
    CONSTRAINT "ComboComponents_combo_id_fkey" FOREIGN KEY ("combo_id")
        REFERENCES "Products" ("product_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComboComponents_fixed_product_id_fkey" FOREIGN KEY ("fixed_product_id")
        REFERENCES "Products" ("product_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ComboComponents_choice_category_id_fkey" FOREIGN KEY ("choice_category_id")
        REFERENCES "Categories" ("category_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT combo_component_exactly_one
        CHECK ((fixed_product_id IS NULL) <> (choice_category_id IS NULL))
);

-- הגדרות הקיוסק: שורה אחת בלבד
CREATE TABLE "KioskSettings" (
    "id"              INTEGER PRIMARY KEY DEFAULT 1,
    "is_open"         BOOLEAN        NOT NULL DEFAULT false,
    "closes_at"       TIMESTAMPTZ(6),
    "max_open_orders" INTEGER        NOT NULL DEFAULT 2,
    "updated_at"      TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT kiosk_single_row            CHECK (id = 1),
    CONSTRAINT kiosk_max_open_orders_range CHECK (max_open_orders BETWEEN 1 AND 5)
);

-- הזמנות
CREATE TABLE "Orders" (
    "order_id"        SERIAL PRIMARY KEY,
    "order_code"      CHAR(4)        NOT NULL,
    "user_id"         INTEGER        NOT NULL,
    "status"          "OrderStatus"  NOT NULL DEFAULT 'PENDING',
    "total_agorot"    INTEGER        NOT NULL,
    "cash_due_agorot" INTEGER        NOT NULL,
    "voucher_count"   INTEGER        NOT NULL,
    "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at"        TIMESTAMPTZ(6),
    "closed_at"       TIMESTAMPTZ(6),
    CONSTRAINT "Orders_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "Users" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT orders_amounts_nonneg
        CHECK (total_agorot >= 0 AND cash_due_agorot >= 0 AND voucher_count >= 0),
    CONSTRAINT orders_closed_at_matches_status
        CHECK ((status IN ('PAID', 'CANCELED')) = (closed_at IS NOT NULL))
);

-- טבלה מקשרת: המוצרים שבכל הזמנה. השם והמחיר נשמרים כפי שהיו ברגע ההזמנה
CREATE TABLE "OrderItems" (
    "order_item_id"     SERIAL PRIMARY KEY,
    "order_id"          INTEGER     NOT NULL,
    "parent_item_id"    INTEGER,
    "product_id"        INTEGER     NOT NULL,
    "product_name"      VARCHAR(40) NOT NULL,
    "unit_price_agorot" INTEGER     NOT NULL,
    "quantity"          INTEGER     NOT NULL,
    "payment_method"    "PaymentMethod",
    "line_total_agorot" INTEGER     NOT NULL,
    CONSTRAINT "OrderItems_order_id_fkey" FOREIGN KEY ("order_id")
        REFERENCES "Orders" ("order_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItems_parent_item_id_fkey" FOREIGN KEY ("parent_item_id")
        REFERENCES "OrderItems" ("order_item_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItems_product_id_fkey" FOREIGN KEY ("product_id")
        REFERENCES "Products" ("product_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT order_items_amounts
        CHECK (unit_price_agorot >= 0 AND line_total_agorot >= 0 AND quantity > 0),
    CONSTRAINT order_items_payment_on_top_level
        CHECK ((parent_item_id IS NULL) = (payment_method IS NOT NULL))
);

-- טבלה מקשרת: התוספות שנבחרו לכל שורת הזמנה
CREATE TABLE "OrderItemToppings" (
    "order_item_id"      INTEGER     NOT NULL,
    "topping_id"         INTEGER     NOT NULL,
    "topping_name"       VARCHAR(30) NOT NULL,
    "extra_price_agorot" INTEGER     NOT NULL,
    CONSTRAINT "OrderItemToppings_pkey" PRIMARY KEY ("order_item_id", "topping_id"),
    CONSTRAINT "OrderItemToppings_order_item_id_fkey" FOREIGN KEY ("order_item_id")
        REFERENCES "OrderItems" ("order_item_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItemToppings_topping_id_fkey" FOREIGN KEY ("topping_id")
        REFERENCES "Toppings" ("topping_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT order_item_toppings_extra_nonneg CHECK (extra_price_agorot >= 0)
);

-- שמות ייחודיים רק בין הפריטים הפעילים, כדי שפריט שנמחק לא יחסום פריט חדש באותו שם
CREATE UNIQUE INDEX "Categories_name_key" ON "Categories" ("name") WHERE (NOT is_archived);
CREATE UNIQUE INDEX "Products_category_id_name_key" ON "Products" ("category_id", "name") WHERE (NOT is_archived);
CREATE UNIQUE INDEX "Toppings_kind_name_key" ON "Toppings" ("kind", "name") WHERE (NOT is_archived);
CREATE UNIQUE INDEX "Users_phone_key" ON "Users" ("phone");
CREATE UNIQUE INDEX "Orders_order_code_key" ON "Orders" ("order_code");

CREATE INDEX "ComboComponents_combo_id_idx" ON "ComboComponents" ("combo_id");
CREATE INDEX "Orders_status_created_at_idx" ON "Orders" ("status", "created_at");
CREATE INDEX "Orders_user_id_status_idx" ON "Orders" ("user_id", "status");
CREATE INDEX "OrderItems_order_id_idx" ON "OrderItems" ("order_id");
CREATE INDEX "OrderItems_parent_item_id_idx" ON "OrderItems" ("parent_item_id");

-- שורות המכירה של הזמנות ששולמו, עם המוצר והקטגוריה. בסיס לדוח המכירות
CREATE VIEW "SalesLines" AS
SELECT o.order_id,
       o.user_id,
       o.created_at,
       p.product_id,
       p.name AS product_name,
       c.category_id,
       c.name AS category_name,
       oi.quantity,
       oi.line_total_agorot
FROM "OrderItems" oi
JOIN "Orders" o     ON o.order_id = oi.order_id
JOIN "Products" p   ON p.product_id = oi.product_id
JOIN "Categories" c ON c.category_id = p.category_id
WHERE o.status = 'PAID'
  AND oi.parent_item_id IS NULL;
