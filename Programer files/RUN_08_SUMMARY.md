# Kiosk Tamar — סיכום ביצוע: ריצה 8 (דאשבורד המנהל)

מסמך זה מתעד את כל התוצרים, ההחלטות ההנדסיות ותוצאות הבדיקות שבוצעו במהלך **ריצה 8: דאשבורד המנהל (ניהול קיוסק ומשתמשים, ניהול מלאי, הזמנות חיות וסטטיסטיקה)**, בהתאם למסמכי הפרויקט:
- **Kiosk Tamar Planout** (פרקים 2.3, 3.2, 4.1.6, 4.3, 4.4, 4.5, 4.6, 6.2 מסך 5, 6.3)
- **מסמך 00: יסודות וחוזים משותפים**
- **מסמך 08: ריצה 8 — דאשבורד המנהל**

---

## 1. שכבת הנתונים, Wake Lock והניווט (`lib/client/`)
- **`lib/client/adminQueries.ts`**:
  - `useAdminOrders({ live })`: משיכה מ-`GET /api/admin/orders`, עם `refetchInterval: POLL_ADMIN_ORDERS_MS` (4 שניות) רק כאשר `live: true` (בעמוד ההזמנות בלבד), `refetchIntervalInBackground: false`, ו-`refetchOnWindowFocus: true`.
  - `useAdminProducts()`: משיכה מ-`GET /api/admin/products` ללא Polling ועם `refetchOnWindowFocus: true`.
  - `useAdminStats()`: משיכה מ-`GET /api/admin/stats` ללא Polling, עם `refetchOnWindowFocus: false` ו-`staleTime: 0`.
  - `useUserSearch(phone)`: חיפוש ידני מ-`GET /api/admin/users?phone=...` המופעל רק לאחר לחיצה על חיפוש (`enabled: Boolean(phone)`).
  - מוטציות: `useUpdateKiosk`, `useChangeAdminPassword`, `useResetUserPassword`, `useUpdateUserActive`, `useCreateProduct`, `useUpdateProduct`, `useSetProductToppings`, `useSetComboComponents`, `useCreateTopping`, `useUpdateTopping`, ו-`useUpdateOrderStatus` עם עדכון ישיר של ה-Cache (`setQueryData`) או `invalidateQueries`.
- **`lib/client/wakeLock.ts`**:
  - `useWakeLock(enabled)`: בקשת `navigator.wakeLock.request('screen')`, שחרור ביציאה מהעמוד (`release()`), ובקשה מחדש ב-`visibilitychange` כשהעמוד חוזר להיות גלוי וכן בלחיצה על מתג הצליל (`reacquireWakeLock()`).
- **`lib/client/adminNav.ts`**:
  - מימוש `useAdminNavState()` הקורא ל-`useAdminOrders({ live: false })` ומחזיר את מספר ההזמנות במצב `PENDING` ללא Polling מחוץ לעמוד ההזמנות.

---

## 2. מסכי המנהל ורכיבים (`components/admin/`, `app/admin/`)
- **ניהול קיוסק ואבטחה (`app/admin/manage/page.tsx`, `components/admin/ManageView.tsx`)**:
  - מתג `switchKioskStatus` לפתיחה/סגירה מיידית, תיבת סימון `chkCloseTime` ושדה `timeKioskClose` בשעון ישראל עם אימות `IsraelTime.wallTimeToUtc` ו-`IsraelTime.isValidClosingTime` לפני שליחה.
  - קישור `btnUsers` ל-`/admin/manage/users`, וכפתור `btnChangeAdminPassword` הפותח דיאלוג החלפת סיסמת מנהל (מינימום 12 תווים, אזהרת ניתוק מכשירים אחרים, ומיפוי שגיאות `INVALID_CURRENT_PASSWORD` / `PASSWORD_MISMATCH`).
- **ניהול משתמשים (`app/admin/manage/users/page.tsx`, `components/admin/UsersView.tsx`)**:
  - חזרה `btnBack` ל-`/admin/manage`, חיפוש לפי טלפון (`txtPhoneNumber`, `btnSearch`) עם `PhoneNumber.tryParse` וטיפול ב-`USER_NOT_FOUND`.
  - כרטיס `cardUser` עם שם בולט, טלפון מפורמט, תאריך הרשמה (`IsraelTime.formatFullDate`), תג סטטוס ("פעיל"/"חסום"), `btnResetPassword` עם `ConfirmDialog`, ו-`btnToggleActive` (חסימה עם `ConfirmDialog`, ביטול חסימה מיידי).
- **ניהול מלאי (`app/admin/inventory/page.tsx`, `components/admin/InventoryView.tsx`, `InventoryProductRow.tsx`, `AddItemModal.tsx`)**:
  - לשוניות קטגוריה ולשונית "תוספות ורטבים" (`gridCategories`), שורת סיכום `txtSummary`, וכפתור `btnAddItem` הפותח את `modalAddItem`.
  - שורת מוצר עם `inputPrice` (קפיצות `PRICE_STEP_AGOROT` = ₪0.50, שמירה ביציאה מהשדה), `btnGroupStock` ("במלאי" / "כמות מוגבלת" / "אזל", ללא "כמות מוגבלת" בעסקית), `inputQty` (כולל מצב "לא נשמר עדיין" וכפתור "שמור כמות" במעבר ראשוני ל-`LIMITED`), `chkVoucher` למוצר בודד, `gridToppingsFit` ו-`gridSaucesFit` השולחים איחוד מלא של התוספות והרטבים, `gridComboSlots` לעריכת רכיבי עסקית ושמירתם, ו-`btnArchiveItem` עם `ConfirmDialog`.
  - משוב "נשמר ✓" ל-2 שניות ליד הפריט בכל שמירה מוצלחת, והשבתת שדה בזמן בקשה / שחזור ערך בכישלון.
- **הזמנות חיות (`app/admin/orders/page.tsx`, `components/admin/OrdersView.tsx`)**:
  - `tableLiveOrders` עם הזמנות `PENDING` ו-`READY` מהישנה לחדשה, קוד הזמנה גדול, שם תלמיד, שעה ו-"לפני X דק'" (עדכון שעון מקומי כל 30 שניות), פירוט פריטים ורכיבי עסקית, ו-"לגבות: " מ-`Money.paymentSummary` מהשרת בלבד.
  - כפתורי `btnMarkReady`, `btnMarkPaid`, ו-`btnMarkCanceled` (עם `ConfirmDialog`), מסגרת `--color-success` להזמנה מוכנה, וטיפול ב-`ORDER_ALREADY_UPDATED`.
  - Polling כל 4 שניות (`live: true`), מתג `btnEnableSound` עם שמירה ב-`kt_admin_sound` ו-`playBeep()` להזמנה חדשה ב-`PENDING`, והתראת "המסך עלול להיכבות" כשאין Wake Lock פעיל.
- **סטטיסטיקה (`app/admin/stats/page.tsx`, `components/admin/StatsView.tsx`)**:
  - טעינה בכניסה לעמוד בלבד, הבהרה "הנתונים כוללים הזמנות ששולמו בלבד", `cardsToday`, `tableTopProducts`, ו-`tableDaily` עם תאריך `DD/MM`.

---

## 3. תוצאות בדיקות ואימות איכות
- **בדיקת טיפוסים (`npm run typecheck`)**: עבר בהצלחה עם 0 שגיאות.
- **בדיקת Lint (`npm run lint`)**: עבר עם 0 שגיאות ו-0 אזהרות (`--max-warnings=0`).
- **בניית ייצור (`npm run build`)**: עבר בהצלחה (`prisma generate` + `next build`).
- **בדיקות יחידה (`npm test`)**: **18 קובצי בדיקות, 117 בדיקות עברו בהצלחה (100%)**.
- **בדיקות סטטיות**: אומת כי אין ערכי hex בקובצי `components/admin/*.module.css`, ואין קריאות `fetch` מחוץ ל-`lib/client/api.ts`.
