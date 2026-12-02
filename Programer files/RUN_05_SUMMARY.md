# Kiosk Tamar — סיכום ביצוע: ריצה 5 (הזמנות וסטטיסטיקה)

מסמך זה מתעד בצורה מלאה ומפורטת את כל הפעולות, ההחלטות ההנדסיות, הבדיקות והתוצרים שבוצעו במהלך **ריצה 5: הזמנות וסטטיסטיקה (API)**, בהתאם למסמכי הפרויקט:
- **Kiosk Tamar Planout** (אפיון המערכת)
- **מסמך 00: יסודות וחוזים משותפים**
- **מסמך 05: ריצה 5 — הזמנות וסטטיסטיקה**

---

## 1. ניתוח דרישות ותכנון מקדים
1. **קריאה ופענוח מסמכי המקור:** חולץ תוכן קובצי המפרט של ריצה 5 (`KioskTamar_05_ריצה_הזמנות_וסטטיסטיקה.docx`), מסמך 00 ומסמך Planout.
2. **הגדרת גבולות גזרה (Scope):**
   - **בתוך ההיקף:**
     * `OrderService`: יצירת הזמנה אטומית עם הורדת מלאי ללא מכירת יתר, אימות כל חוקי ההזמנה והשוברים, תמחור בצד השרת, ניהול רשימות הזמנות לתלמיד ולמנהל, ומעברי סטטוס אטומיים כולל החזרת מלאי בביטול.
     * `StatsService`: חישוב מדדי ביצועים יומיים (14 ימים אחרונים), תמונת מצב להיום, ו-5 המוצרים המובילים (7 ימים אחרונים).
     * 5 נקודות קצה ב-Route Handlers.
     * בדיקות יחידה ובדיקות אינטגרציה מלאות כולל בדיקות מקביליות.
   - **מחוץ להיקף:**
     * ממשקי משתמש ומסכים (ריצות 7 ו-8).
     * צליל, רטט ו-Polling בצד הלקוח.
     * שינוי `max_open_orders` דרך API.
3. **עקרונות הנדסיים ובטיחותיים שנשמרו בקפדנות:**
   - **אין "בדיקה ואז הורדה" (`SELECT` ואז `UPDATE`):** הורדת מלאי מתבצעת אך ורק באמצעות `updateMany` מותנה (`stock_status: 'LIMITED', stock_count: { gte: needed }`) בתוך טרנזקציה לאחר נעילת שורות המוצרים בסדר `product_id` עולה (`FOR UPDATE`) למניעת Deadlocks ומניעת מכירת יתר.
   - **נעילת שורת המשתמש (`FOR UPDATE`):** מונעת מעקף של מגבלת `max_open_orders` בבקשות מקביליות של אותו תלמיד.
   - **תמחור בשרת בלבד:** כל מחיר, תוספת וסכום מחושבים מתוך ה-DB באמצעות `OrderPricing.priceOrder`, והסכמה דוחה כל שדה מחיר מהלקוח.
   - **שמירה על אינווריאנט השורות (סעיף 7.5 במסמך 00):** לשורות-בת של עסקית `unit_price_agorot = 0`, `line_total_agorot = 0` ו-`payment_method = null`; `Orders.total_agorot` שווה במדויק לסכום `line_total_agorot` של השורות הראשיות בלבד.
   - **אין שימוש ב-`$queryRawUnsafe` או בבניית SQL ממחרוזות:** רק Tagged Templates (`$queryRaw` עם פרמטרים ו-`Prisma.join`).

---

## 2. שירות ההזמנות (`lib/services/OrderService.ts`)

### אלגוריתם יצירת הזמנה (`createOrder`)
1. **שלב א — מצב קיוסק:** קריאה ל-`kiosk.getOrderingSettings(now)`. אם הקיוסק סגור -> `409 KIOSK_CLOSED`.
2. **שלב ב — טעינת נתונים ממוטבת:** שליפת כל המוצרים, הקטגוריות, שיוכי התוספות (`ProductToppings`), רכיבי העסקיות (`ComboComponents` + `fixed_product`) והתוספות בשאילתות אצווה (ללא N+1).
3. **שלב ג — אימות מלא לפי סדר השורות (בדיקות 1–17):**
   - אימות קיום וארכוב מוצר (`400 INVALID_ORDER` / `409 ITEM_UNAVAILABLE`).
   - מוצר `SINGLE`: מניעת שליחת `components`, אכיפת `accepts_voucher` (`400 VOUCHER_NOT_ALLOWED` עם `lineIndexes`), אימות קיום ושיוך תוספות ומותרות קטגוריה (`allowedToppingKinds`), זמינות תוספות (`is_available`), וזמינות מוצר (`isSingleAvailable`).
   - מוצר `COMBO`: מניעת תוספות ברמת השורה הראשית, איסור שובר (`400 VOUCHER_NOT_ALLOWED`), בדיקת רכיבים וסטטוס `IN_STOCK`, התאמה מדויקת לקבוצת ה-`componentId` של העסקית, אימות כל רכיב `FIXED` (התאמת `productId`, זמינות, ותוספות המוצר הקבוע) וכל רכיב `CHOICE` (קיום `productId`, שיוך לקטגוריית הבחירה, היעדר תוספות, וזמינות).
   - מבנה שגיאת `ITEM_UNAVAILABLE`: עבור מוצר לא זמין מוחזרים `productIds: [P]` וכל אינדקסי השורות (`lineIndexes`) שבהן הוא מופיע; עבור תוספת לא זמינה `productIds: []` וכל ה-`lineIndexes` שבהן נבחרה.
4. **שלב ד — תמחור בשרת:** חישוב סכומי שורות, מזומן ושוברים באמצעות `OrderPricing.priceOrder`.
5. **שלב ה — חישוב דרישות מלאי:** צבירת כמויות נדרשות לפי `product_id` (שורה בודדת ורכיבי עסקית).
6. **שלב ו–ז — טרנזקציה אטומית וניסיון חוזר בהתנגשות קוד:**
   - תמיכה ב-Hook הבדיקות `beforeTransaction` וב-`generateCode`.
   - בתוך `$transaction({ maxWait: 5000, timeout: 15000 })`:
     * `SELECT user_id FROM "Users" WHERE user_id = ${userId} FOR UPDATE`
     * בדיקת ספירת הזמנות פתוחות (`PENDING` / `READY`) מול `maxOpenOrders` (`409 TOO_MANY_OPEN_ORDERS`).
     * `SELECT ... FROM "Products" WHERE product_id IN (...) ORDER BY product_id FOR UPDATE` ואימות אי-ארכוב ואי-העברה ל-`OUT_OF_STOCK`.
     * הורדת מלאי מותנית לכל מוצר `LIMITED` בסדר `product_id` עולה (`updateMany` עם `stock_count: { gte: need }`).
     * יצירת `Orders`, שורות `OrderItems` (ראשיות ושורות-בת) וצילומי `OrderItemToppings`.
   - `isOrderCodeConflict(err)`: מזהה התנגשות ייחודיות על `order_code` הן בפורמט `meta.target` והן בפורמט `DriverAdapter` (`meta.driverAdapterError.cause.constraint.fields`), ומנסה מחדש עד `ORDER_CODE_MAX_ATTEMPTS` (5). לאחר 5 כישלונות נזרק `Error` רגיל (שה-`route()` ממיר ל-`500 INTERNAL`).

### רשימות הזמנות ומחזור חיים
- **`getMyOrders(userId)`**: שתי שאילתות יעילות עם `include` מקונן — הזמנות פתוחות מהחדשה לישנה, ועד `MY_ORDERS_CLOSED_LIMIT` (10) הזמנות סגורות אחרונות לפי `closed_at` יורד.
- **`getOpenOrders()`**: כל ההזמנות הפתוחות (`PENDING` / `READY`) מהישנה לחדשה, כולל `{ id, fullName }` של התלמיד.
- **`updateStatus(orderId, to, now?)`**:
  - מעבר אטומי לפי `OrderStatusMachine.requiredCurrent(to)` עם `tx.orders.updateMany`.
  - אם `count === 0`: מבדיל בין `404 NOT_FOUND` (הזמנה לא קיימת) ל-`409 ORDER_ALREADY_UPDATED` (מעבר לא חוקי או עודכן ממכשיר אחר).
  - בעת מעבר ל-`CANCELED`: צבירת כמויות כל שורות ההזמנה לפי `product_id` בסדר עולה והחזרת מלאי אך ורק למוצרים שעדיין במצב `LIMITED`.

---

## 3. שירות הסטטיסטיקה (`lib/services/StatsService.ts`)

- **`getStats(now?)`**:
  - מריץ במקביל שתי שאילתות `$queryRaw` פרמטריות לחלוטין על הזמנות `PAID` בלבד:
    1. **יומי (14 ימים, לפי אזור זמן `Asia/Jerusalem`):** כמות הזמנות, שוברים, מזומן באגורות וממוצע דקות הכנה (`ready_at - created_at`).
    2. **5 המוצרים המובילים (7 ימים, שורות ראשיות `parent_item_id IS NULL` בלבד):** דירוג לפי יחידות והכנסה באגורות.
  - שימוש בהמרות `::int` ו-`::float8` והמרה ל-`Number(...)` כדי להבטיח טיפוסי `number` רגילים ב-JSON (ללא `BigInt` או `Decimal`).
  - בניית שורת `today` עם אפסים ו-`avgPrepMinutes: null` כשאין הזמנות ששולמו היום.

---

## 4. רישום שירותים ומימוש 5 נקודות הקצה (`Route Handlers`)

השירותים `orders` ו-`stats` נרשמו ב-`lib/services/index.ts`.
כל נקודות הקצה הוגדרו עם `export const dynamic = 'force-dynamic'`, עטופות ב-`route()`, ומכילות אך ורק אימות הרשאה, ולידציית קלט וקריאה בודדת לשירות:

| שיטה | נתיב | קובץ | הרשאה | שירות | תשובה |
|---|---|---|---|---|---|
| `POST` | `/api/orders` | `app/api/orders/route.ts` | תלמיד | `services.orders.createOrder` | `201 CreateOrderResponse` |
| `GET` | `/api/orders/mine` | `app/api/orders/mine/route.ts` | תלמיד | `services.orders.getMyOrders` | `200 MyOrdersResponse` |
| `GET` | `/api/admin/orders` | `app/api/admin/orders/route.ts` | מנהל | `services.orders.getOpenOrders` | `200 AdminOrdersResponse` |
| `PATCH` | `/api/admin/orders/:id/status` | `app/api/admin/orders/[id]/status/route.ts` | מנהל | `services.orders.updateStatus` | `200 UpdateOrderStatusResponse` |
| `GET` | `/api/admin/stats` | `app/api/admin/stats/route.ts` | מנהל | `services.stats.getStats` | `200 StatsResponse` |

---

## 5. מערך הבדיקות (יחידה ואינטגרציה)

### בדיקות יחידה (`lib/services/OrderService.test.ts`)
- **3 בדיקות** לזיהוי שגיאות `P2002` על `order_code` (`isOrderCodeConflict`), הן עבור `meta.target` והן עבור `meta.driverAdapterError`.

### בדיקות אינטגרציה (`tests/integration/orders/`) — 29 בדיקות המכסות את כל תרחישי פרק 5 (1–29 כולל 14א):
1. **`create-order.test.ts` (11 בדיקות):** קיוסק סגור, הזמנת מזומן וצילומי מחיר/שם, שובר + תוספת בתשלום (`voucherCount=2, cashDue=400, total=5400`), דחיית שובר למוצר לא מורשה עם `lineIndexes`, עסקית עם 3 שורות-בת מאופסות מחיר ותוספות משויכות לרכיבים (`3700`), דחיות עסקית ורכיבי בחירה/קבוע, שגיאות תוספת משויכת וזמינה (`חסה`), מוצר אזל במספר שורות עם `lineIndexes: [0, 2]`, חריגות כמות (`ORDER_TOO_LARGE`, `VALIDATION_ERROR`), ודחיית שדות מחיר מזויפים.
2. **`concurrency.test.ts` (7 בדיקות):** הורדת מלאי משולבת (בודד + עסקית), מניעת מכירת יתר ב-`Promise.all` (מלאי 1 לשני תלמידים במקביל: בדיוק אחד 201 ואחד 409, סוף 0), Rollback מלא במלאי חסר, שינוי מלאי מקבילי דרך `beforeTransaction` (14א), התנגשות `order_code` עם חזרה וזריקת `Error` רגיל אחרי 5 ניסיונות (15), אכיפת מגבלת הזמנות פתוחות (2) וחידוש לאחר `PAID`, ואכיפת המגבלה במקביליות תחת נעילת שורת המשתמש.
3. **`lifecycle-and-lists.test.ts` (9 בדיקות):** הפרדת הזמנות בין תלמידים, הגבלת `recentClosed` ל-10 מהחדשה לישנה, רשימת המנהל מהישנה לחדשה עם פרטי תלמיד, הרשאות מלאות (403/401), מעברי `PENDING -> READY -> PAID`, דחיית `PENDING -> PAID` (`409 ORDER_ALREADY_UPDATED`), תחרות שני מכשירי צוות על `READY`, החזרת מלאי `LIMITED` בביטול ואי-שינוי מוצר `IN_STOCK`, ו-`404` למזהה לא קיים.
4. **`stats.test.ts` (2 בדיקות):** חישוב סטטיסטיקה יומית (14 יום, `PAID` בלבד, התעלמות מ-`CANCELED` ומלפני 20 יום), שורת היום, דירוג 5 המוצרים המובילים (7 ימים, עסקית נספרת כשורה ראשית אחת ללא שורות-הבת, החזרת `number` רגילים), ומצב ריק.

---

## 6. תוצאות אימות איכות (Quality Gates)

1. **`npm test` (בדיקות יחידה):** **105 מתוך 105 בדיקות עברו** (16 קבצים).
2. **`npm run typecheck`:** עבר עם **0 שגיאות**.
3. **`npm run lint`:** עבר עם **0 שגיאות ו-0 אזהרות** (`eslint . --max-warnings=0`).
4. **`npx dotenv -e .env.test -- vitest run tests/integration/orders/`:** **29 מתוך 29 בדיקות האינטגרציה של ריצה 5 עברו בהצלחה מלאה**.
5. **בדיקות אבטחה וסגנון קוד:** 0 מופעים של `$queryRawUnsafe` או `console.log` בקוד המקור, וב-Route Handlers אין לוגיקה עסקית.
6. **`npm run build`:** בניית הייצור והידור כל 5 נקודות הקצה החדשות כ-Dynamic Routes עברו בהצלחה.
