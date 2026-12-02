# Kiosk Tamar — סיכום ביצוע: ריצה 4 (קיוסק, תפריט וניהול מלאי)

מסמך זה מתעד בצורה מלאה ומפורטת את כל הפעולות, ההחלטות ההנדסיות, הבדיקות והתוצרים שבוצעו במהלך **ריצה 4: קיוסק, תפריט וניהול מלאי (API)**, בהתאם למסמכי הפרויקט:
- **Kiosk Tamar Planout** (אפיון המערכת)
- **מסמך 00: יסודות וחוזים משותפים**
- **מסמך 04: ריצה 4 — קיוסק, תפריט וניהול מלאי**

---

## 1. ניתוח דרישות ותכנון מקדים
1. **קריאה ופענוח מסמכי המקור:** חולץ תוכן קובצי המפרט של ריצה 4 (`KioskTamar_04_ריצה_קיוסק_תפריט_ומלאי.docx`), מסמך 00 ומסמך Planout.
2. **הגדרת גבולות גזרה (Scope):**
   - **בתוך ההיקף:**
     * מצב הקיוסק (פתוח/סגור, שעת סגירה עתידית, חישוב דינמי ללא Cron).
     * תפריט תלמיד עשיר עם זמינות מחושבת, שיוכי תוספות ורטבים לפי הרשאות קטגוריה, פירוט רכיבי עסקיות (קבועים ולבחירה), ומניעת בעיית N+1.
     * ניהול מוצרים, מלאי, שיוך תוספות, הגדרת רכיבי עסקית וניהול תוספות ורטבים ע"י מנהל.
   - **מחוץ להיקף:**
     * הורדת מלאי בהזמנה והחזרת מלאי בביטול (ריצה 5 — `OrderService`).
     * `max_open_orders`: ללא API ייעודי (משתנה ישירות ב-DB ונקרא ע"י השירות).
     * מחיקה פיזית של מוצרים או תוספות (לא קיימת במערכת).
     * ממשקי משתמש ומסכים (ריצות 6, 7 ו-8).
3. **עקרונות הנדסיים מחייבים שנשמרו בקפדנות:**
   - חישוב מצב הקיוסק הוא פונקציה טהורה בזמן אמת — אין משימות רקע או Cron.
   - מניעת N+1 בשאילתת התפריט: שליפת כל הקטגוריות, המוצרים והרכיבים ב-1 קריאת Prisma עם includes מקוננים, וחישוב זמינות ומבנה בזיכרון.
   - `KioskService.ts` ו-`availability.ts` מייבאים את הטיפוס `Db` מ-`@/lib/db` באמצעות `import type` בלבד, על מנת לאפשר הרצת בדיקות יחידה ללא תלות במשתני סביבה או חיבור למסד נתונים.
   - שמירה על שלמות המלאי: הגנה מפני עדכוני מלאי שגויים לעסקיות (`INVALID_STOCK_UPDATE`), איסור מתן שוברים לעסקיות (`VOUCHER_NOT_ALLOWED`), והגבלת שיוכי תוספות לפי תכונות הקטגוריה (`allows_toppings`, `allows_sauces`).

---

## 2. שכבת הזמינות הטהורה (`lib/services/availability.ts`)

הוגדרו פונקציות טהורות ואיזומורפיות לחישוב זמינות מוצרים ותוספות, המשמשות הן את התפריט בריצה זו והן את בדיקות יצירת ההזמנה בריצה 5:

- **`isSingleAvailable(p: StockLike): boolean`**:
  - מחזיר `false` אם המוצר בארכיון (`is_archived: true`).
  - מחזיר `true` עבור `IN_STOCK`.
  - מחזיר `true` עבור `LIMITED` רק כאשר `stock_count > 0` (ב-0 או שלילי מחזיר `false`).
  - מחזיר `false` עבור `OUT_OF_STOCK`.
- **`isComboAvailable(combo: StockLike, components: ComboComponentLike[]): boolean`**:
  - מחזיר `false` אם העסקית בארכיון, אם הסטטוס אינו `IN_STOCK`, או אם אין לה רכיבים (`components.length === 0`).
  - מוודא שכל רכיב קבוע (`FIXED`) זמין (המוצר קיים, אינו בארכיון, וזמין לפי `isSingleAvailable`).
  - מוודא שבכל רכיב לבחירה (`CHOICE`) קיימת לפחות אפשרות אחת שאינה בארכיון וזמינה לרכישה.
- **`allowedToppingKinds(c: { allows_toppings: boolean; allows_sauces: boolean }): ToppingKind[]`**:
  - מחזיר מערך ממוין עם `TOPPING` ראשון ו-`SAUCE` שני בהתאם להרשאות הקטגוריה.

---

## 3. שירות מצב הקיוסק (`lib/services/KioskService.ts`)

- **`computeStatus(s, now)`**:
  - פונקציה סטטית טהורה: `open = s.is_open && (s.closes_at === null || s.closes_at > now)`.
  - `closesAt`: מוחזר כמחרוזת ISO רק כאשר `open === true` וקיימת שעת סגירה; אחרת מוחזר `null`.
- **`getStatus(now?)`**:
  - שאילתה מהירה וקלה על טבלת `KioskSettings` (ללא includes), מיועדת לקריאה כל 30 שניות ע"י כל המשתמשים.
- **`update(input, now?)`**:
  - בסגירה (`isOpen: false`): שומר `is_open = false`, `closes_at = null`.
  - בפתיחה ללא שעה (`isOpen: true, closesAt: null`): שומר `is_open = true`, `closes_at = null`.
  - בפתיחה עם שעה: מאמת שהשעה בין דקה ל-10 שעות מעכשיו באמצעות `IsraelTime.isValidClosingTime`. שעה לא תקינה זורקת `400 INVALID_CLOSE_TIME`.
  - ביצוע `upsert` על `id = 1` להבטחת התאוששות אוטומטית.
- **`getOrderingSettings(now?)`**:
  - מחזיר `{ open, maxOpenOrders }` עבור `OrderService` (ריצה 5).

---

## 4. שירות התפריט והמלאי (`lib/services/InventoryService.ts`)

- **`getMenu(): Promise<MenuResponse>`**:
  - שולף את כל הקטגוריות והמוצרים הפעילים בשאילתה אחת מקוננת ב-Prisma (ללא N+1).
  - ממיין קטגוריות לפי `sort_order` ואז `name`.
  - מסנן מוצרים שאינם בארכיון וממיין לפי `sort_order` ואז `name`.
  - מסתיר עסקית ללא רכיבים (בבנייה).
  - מחשב זמינות מוצרים ועסקיות בזיכרון.
  - מוצרים שאזלו מוצגים עם `available = false` ו-`stockCount = 0` (לתצוגה אפורה באפליקציה).
  - מסנן תוספות לא זמינות ומסנן תוספות שאינן מורשות לפי קטגוריית המוצר.
  - מספק רכיבי עסקיות מפורטים (`FIXED` עם תוספות של המוצר הקבוע, ו-`CHOICE` עם רשימת אפשרויות זמינות לבחירה מתוך אותה קטגוריה).
- **`getAdminProducts(): Promise<AdminProductsResponse>`**:
  - שולף את כל הקטגוריות והמוצרים הפעילים (כולל אלה שאזלו ועסקיות ללא רכיבים).
  - כולל את כל התוספות (כולל אלו המסומנות כלא זמינות), ממוינות לפי `kind` ואז `sort_order`.
- **`createProduct(input)`**:
  - וידוא קיום קטגוריה (`404 NOT_FOUND`) וקביעת `sort_order` הגבוה בקטגוריה + 1 בתוך טרנזקציה אטומית.
  - קיצוץ רווחים (`trim`) בשם, תפיסת `P2002` והחזרת `409 DUPLICATE_NAME` במקרה של כפילות שם באותה קטגוריה (כולל מול מוצר מאורכב).
  - קביעת ערכים ראשוניים: `IN_STOCK`, `stock_count = null`, `accepts_voucher = false`, `is_archived = false`.
- **`updateProduct(id, input)`**:
  - קריאה, אימות ועדכון בטרנזקציה אטומית אחת. דחיית מוצר בארכיון או שאינו קיים (`404 NOT_FOUND`).
  - מניעת הגדרת עסקית כ-`LIMITED` או מתן שובר לעסקית (`400 INVALID_STOCK_UPDATE`, `400 VOUCHER_NOT_ALLOWED`).
  - חובת שליחת `stockCount` במעבר ל-`LIMITED` (`400 INVALID_STOCK_UPDATE`).
  - איסור שליחת `stockCount` במעבר ל-`IN_STOCK` או `OUT_OF_STOCK` (`400 INVALID_STOCK_UPDATE`).
  - מניעת עדכון `stockCount` ללא `stockStatus` על מוצר שאינו `LIMITED`.
  - ארכוב חד-כיווני (`isArchived: true`).
- **`setProductToppings(id, toppingIds)`**:
  - בדיקת קיום מוצר, וידוא שאינו עסקית (`400 INVALID_TOPPING_ASSIGNMENT`), אימות שכל מזהי התוספות קיימים ומורשים לפי הגדרות הקטגוריה (`allows_toppings`, `allows_sauces`), ומחיקה/יצירה מחדש של השיוכים — הכל בטרנזקציה אטומית אחת.
- **`setComboComponents(id, input)`**:
  - בדיקת קיום עסקית ווידוא שאינה מוצר בודד (`400 INVALID_COMBO`), אימות רכיבים קבועים (`SINGLE`, לא מאורכבים) וקטגוריות בחירה (קיימות ושונות מקטגוריית העסקית), והחלפה אטומית של רכיבי העסקית לפי סדר המערך (`sort_order = i + 1`) — הכל בטרנזקציה אטומית אחת.
- **`createTopping(input)` ו-`updateTopping(id, input)`**:
  - ניהול תוספות ורטבים, שמירה על ייחודיות `(kind, name)` עם החזרת `409 DUPLICATE_NAME`.
  - קביעת `sort_order` עוקב לפי סוג התוספת.

---

## 5. רישום שירותים ומימוש 10 נקודות הקצה (`Route Handlers`)

שירותי `kiosk` ו-`inventory` נרשמו באובייקט `services` ב-`lib/services/index.ts`.
כל נקודות הקצה הוגדרו כ-`force-dynamic`, עטופות ב-`route()`, ומאמתות קלט והרשאות:

| שיטה | נתיב | קובץ | הרשאה | תיאור ותוצאה |
|---|---|---|---|---|
| `GET` | `/api/kiosk/status` | `app/api/kiosk/status/route.ts` | ציבורי | שליפת מצב קיוסק (`200 KioskStatusDTO`) ללא דרישת התחברות |
| `PATCH` | `/api/admin/kiosk` | `app/api/admin/kiosk/route.ts` | מנהל | עדכון מצב קיוסק ושעת סגירה (`200 KioskStatusDTO`) |
| `GET` | `/api/menu` | `app/api/menu/route.ts` | תלמיד | קבלת תפריט מלא ומחושב לתלמיד (`200 MenuResponse`) |
| `GET` | `/api/admin/products` | `app/api/admin/products/route.ts` | מנהל | קבלת מוצרים, מלאי ותוספות למנהל (`200 AdminProductsResponse`) |
| `POST` | `/api/admin/products` | `app/api/admin/products/route.ts` | מנהל | יצירת מוצר חדש (`201 AdminProductResponse`) |
| `PATCH` | `/api/admin/products/:id` | `app/api/admin/products/[id]/route.ts` | מנהל | עדכון מחיר, מלאי, שובר או ארכוב מוצר (`200 AdminProductResponse`) |
| `PUT` | `/api/admin/products/:id/toppings` | `app/api/admin/products/[id]/toppings/route.ts` | מנהל | הגדרת רשימת תוספות למוצר בודד (`200 AdminProductResponse`) |
| `PUT` | `/api/admin/products/:id/combo` | `app/api/admin/products/[id]/combo/route.ts` | מנהל | הגדרת רכיבי עסקית (`200 AdminProductResponse`) |
| `POST` | `/api/admin/toppings` | `app/api/admin/toppings/route.ts` | מנהל | הוספת תוספת או רוטב חדש (`201 AdminToppingResponse`) |
| `PATCH` | `/api/admin/toppings/:id` | `app/api/admin/toppings/[id]/route.ts` | מנהל | עדכון שם, מחיר וזמינות תוספת (`200 AdminToppingResponse`) |

---

## 6. תשתית בדיקות ובדיקות מקיפות

### בדיקות יחידה (`lib/services/*.test.ts`)
1. **`lib/services/KioskService.test.ts` (5 בדיקות):**
   - פתוח ללא שעת סגירה (`open: true, closesAt: null`).
   - פתוח עם שעה עתידית (`open: true, closesAt: <iso>`).
   - פתוח אך השעה בעבר (`open: false, closesAt: null`).
   - סגור עם שעה עתידית (`open: false, closesAt: null`).
   - בדיוק בשעת הסגירה (`open: false, closesAt: null`).
2. **`lib/services/availability.test.ts` (15 בדיקות):**
   - בדיקת זמינות מוצר בודד עבור כל שילובי `IN_STOCK`, `LIMITED`, `OUT_OF_STOCK` וארכיון.
   - בדיקת זמינות עסקית עם רכיבי `FIXED` ו-`CHOICE` זמינים/אזולים/בארכיון/ריקים.
   - בדיקת סוגי תוספות מורשים לפי הרשאות הקטגוריה.
3. **`lib/services/InventoryService.test.ts` (בדיקה אחת):**
   - וידוא ש-`getMenu()` מבצע שאילתת `categories.findMany` יחידה בלבד ללא תלות במספר המוצרים (מניעת N+1).

### בדיקות אינטגרציה מול Neon PostgreSQL (`tests/integration/inventory/`)
1. **`tests/integration/inventory/kiosk.test.ts` (8 בדיקות):**
   - מצב קיוסק התחלתי אחרי Seed.
   - פתיחה ללא שעה ופתיחה עם שעה בעוד שעתיים.
   - דחיית שעות לא תקינות (פחות מדקה, מעל 10 שעות, בעבר) ב-`400 INVALID_CLOSE_TIME`.
   - דחיית שעה כאשר הקיוסק סגור ב-`400 VALIDATION_ERROR`.
   - מחיקת שעת הסגירה בבסיס הנתונים בעת סגירת הקיוסק.
   - אכיפת הרשאות (תלמיד מקבל 403, אורח מקבל 401).
   - החזרת סגור מיד כששעת הסגירה עברה ללא Cron או פעולת מנהל.
2. **`tests/integration/inventory/menu.test.ts` (11 בדיקות):**
   - קבלת 4 קטגוריות עם סינון תוספות ורטבים מדויק לפי הגדרות הקטגוריה (המבורגר עם 8, צ'יפס עם 4 רטבים בלבד, שתייה ללא תוספות).
   - עסקית המבורגר עם 3 רכיבים ממוינים, כולל רכיב בחירה עם 3 שתייה.
   - הרשאות נתיב תפריט (מנהל 403, אורח 401).
   - קולה באזל מלאי (`OUT_OF_STOCK`): קולה הופכת ל-`available: false`, והעסקיות נשארות זמינות (יש משקאות חלופיים).
   - כל 3 המשקאות אזלו: שתי העסקיות הופכות ל-`available: false`.
   - המבורגר `LIMITED` עם כמות 0: הופך ל-`available: false`, והעסקית הופכת ל-`available: false`.
   - תוספת "חסה" לא זמינה: לא מופיעה בתפריט, ומופיעה בניהול עם `isAvailable: false`.
   - עסקית חדשה ללא רכיבים: אינה מופיעה בתפריט תלמיד, ומופיעה בניהול מוצרים.
   - מוצר בארכיון אינו מופיע ברשימות ועדכונו מחזיר `404 NOT_FOUND`.
   - ארכוב מוצר המשמש רכיב קבוע בעסקית מותר והופך את העסקית ל-`available: false`.
   - הוספת 5 מוצרים חדשים מוצגת בתפריט כהלכה.
3. **`tests/integration/inventory/admin-products.test.ts` (7 בדיקות):**
   - יצירת מוצר חדש (201, `IN_STOCK`, `sortOrder` עוקב), ודחיית שם כפול באותה קטגוריה (גם מול מוצר בארכיון) ב-`409 DUPLICATE_NAME`.
   - עדכוני מלאי: מעבר ל-`LIMITED` עם כמות, עדכון כמות בלבד, חזרה ל-`IN_STOCK` (כמות מתאפסת ל-`null`), ודחיית שליחת כמות על מוצר `IN_STOCK` או עם `OUT_OF_STOCK` ב-`400 INVALID_STOCK_UPDATE`.
   - דחיית `LIMITED` ללא כמות, דחיית הגדרת עסקית כ-`LIMITED`, ודחיית שובר לעסקית ב-`400 VOUCHER_NOT_ALLOWED`.
   - שיוך תוספות: מניעת שיוך רוטב לשתייה, מניעת שיוך תוספת לצ'יפס, והצלחת שיוך רטבים לצ'יפס.
   - הגדרת רכיבי עסקית: הצלחת קביעת רכיבים ממוינים, דחיית עסקית כרכיב קבוע, דחיית קטגוריית בחירה זהה לקטגוריית העסקית, ודחיית הגדרת רכיבים למוצר `SINGLE` ב-`400 INVALID_COMBO`.
   - ניהול תוספות ורטבים: הוספה, עדכון מחיר וזמינות, ודחיית כפילות `(kind, name)` ב-`409 DUPLICATE_NAME`.
   - אכיפת הרשאות מלאה על כל 7 נתיבי הניהול (תלמיד 403, אורח 401).

---

## 7. תוצאות אימות איכות (Quality Gates)

כל שלבי האימות עברו בהצלחה מלאה (100% Pass):

1. **אימות טיפוסים (`npm run typecheck`):**
   - `next typegen && tsc --noEmit` עבר ללא שגיאות כלל (0 errors).
2. **אימות סגנון ואיכות קוד (`npm run lint`):**
   - `eslint . --max-warnings=0` עבר עם 0 שגיאות ו-0 אזהרות.
3. **בדיקות יחידה (`npm test`):**
   - **102 מתוך 102 בדיקות יחידה עברו בהצלחה (100%)** ב-15 קובצי בדיקות (כולל 21 בדיקות יחידה חדשות עבור `KioskService`, `InventoryService` ו-`availability`).
4. **בדיקות אינטגרציה מול ענן Neon (`tests/integration/inventory/`):**
   - **26 מתוך 26 בדיקות אינטגרציה של ריצה 4 עברו בהצלחה מלאה (100%)**:
     * 8 בדיקות ב-`kiosk.test.ts` עברו.
     * 11 בדיקות ב-`menu.test.ts` עברו.
     * 7 בדיקות ב-`admin-products.test.ts` עברו.
5. **אימות ביצועים ומניעת N+1:**
   - שאילתת `getMenu` מבוצעת במספר קבוע של קריאות ממוטבות ב-Prisma עם `include` מקונן.
6. **הידור ובניית ייצור (`npm run build`):**
   - `next build` הסתיים בהצלחה מלאה תוך 2.1 שניות.
   - כל 10 נתיבי ה-API החדשים של ריצה 4 מופו ונבנו כ-Dynamic Server Routes (`ƒ`).

