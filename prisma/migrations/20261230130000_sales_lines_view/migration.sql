-- View: one row per top-level line of a paid order, with its product and category.
-- Combo child lines (parent_item_id IS NOT NULL) are excluded because their price is in the parent.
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
