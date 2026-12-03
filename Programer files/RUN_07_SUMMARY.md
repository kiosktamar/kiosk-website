# Kiosk Tamar — סיכום ביצוע: ריצה 7 (צד התלמיד)

מסמך זה מתעד את כל הפעולות, התוצרים, ההחלטות ההנדסיות ותוצאות הבדיקות שבוצעו במהלך **ריצה 7: צד התלמיד (תפריט, הרכבת מנה, עגלה, מעקב הזמנות וחשבון)**, בהתאם למסמכי הפרויקט:
- **Kiosk Tamar Planout** (פרקים 2.2, 3.1, 3.2, 4.1.6, 4.4, 4.6, 6.2 מסך 4, 6.3)
- **מסמך 00: יסודות וחוזים משותפים**
- **מסמך 07: ריצה 7 — צד התלמיד**

---

## 1. שכבת הנתונים, העגלה והניווט (`lib/client/`)
- **`lib/client/studentQueries.ts`**:
  - `useMenu()`: משיכה מ-`GET /api/menu`, רענון כל `POLL_MENU_MS` (60 שניות) כשהעמוד פעיל, `refetchOnMount: 'always'`, ו-`refetchIntervalInBackground: false`.
  - `useMyOrders({ live })`: משיכה מ-`GET /api/orders/mine`. במצב `live: true` (עמוד ההזמנות שלי בלבד) מבצע Polling כל `POLL_MY_ORDERS_MS` (5 שניות) רק כאשר יש לפחות הזמנה פתוחה אחת; במצב `live: false` ללא Polling.
  - `useCreateOrder()`, `useUpdateName()`, `useChangePassword()`, `useLogout()`: מוטציות מול נתיבי השרת עם `invalidateQueries` מתאים (למשל `myOrders` אחרי שליחת הזמנה, ו-`me` אחרי עדכון שם).
- **`lib/client/cart.ts`**:
  - פונקציות טהורות ללא תלות ב-React: `addLine`, `setLineQuantity`, `cartUnits`, `resolveCart`, `toOrderRequest`.
  - מיזוג שורות זהות (אותו מוצר, תוספות, רכיבים ואמצעי תשלום) עד 5 יחידות לשורה, ואכיפת תקרת 10 יחידות בעגלה (`'limit'`).
  - `resolveCart` מחבר את העגלה לתפריט העדכני, מזהה מצבי `REMOVED` ו-`UNAVAILABLE`, משנמך שורות `VOUCHER` של מוצרים שאינם מקבלים שובר ל-`CASH`, ומחשב מחירים אך ורק באמצעות `OrderPricing`.
  - `toOrderRequest` שומר על סדר השורות (התאמת `lineIndexes`), משמיט שדות פנימיים (`lineId`), ושולח `components` ללא `toppingIds` ברמת השורה עבור עסקיות.
  - `useCart()`: מעטפת React מבוססת `useSyncExternalStore` עם שמירה ב-`localStorage` תחת המפתח `kt_cart_v1:<userId>`, סנכרון בין לשוניות (`storage`), ונפילה בטוחה לזיכרון אם האחסון אינו זמין.
- **`lib/client/studentNav.ts`**:
  - מימוש `useStudentNavState()` המחזיר `{ cartUnits, hasReadyOrder }` מתוך `useCart().units` ו-`useMyOrders({ live: false })`, ומתקין את `installAudioUnlock()` פעם אחת.

---

## 2. מסכי התלמיד ורכיבים (`components/student/`, `app/(student)/`)
- **תפריט (`app/(student)/menu/page.tsx`, `components/student/MenuView.tsx`, `components/student/CustomizeModal.tsx`)**:
  - לשוניות קטגוריה קבועות (`gridCategories`) לקטגוריות עם מוצרים לפי `sortOrder`.
  - כרטיסיות מוצר (`gridProducts`) עם שם, תיאור, `MoneyText`, תגי "אזל", "נותרו X" (עד `LOW_STOCK_THRESHOLD` = 5), ו-"ניתן לשלם בשובר".
  - חלון נשלף `modalCustomize` (`Dialog variant="sheet"`): למוצר בודד `gridToppings` ו-`gridSauces` לפי הרשאות הקטגוריה; לעסקית מעבר לפי `sortOrder` עם תוספות/רטבים לרכיב קבוע ו-`gridChoice` (`RadioGroup` חובה) לרכיב לבחירה; `inputQty` (1..5), `lblLinePrice` חי, ו-`btnAddToCart`.
- **עגלה (`app/(student)/cart/page.tsx`, `components/student/CartView.tsx`)**:
  - תצוגת שורות (`gridCart`), פירוט תוספות ורכיבי עסקית, `inputQty`, `btnRemove`, ו-`rdoPayment` (מזומן / שובר) למוצר בודד המקבל שובר.
  - `lblSummary` עם `Money.paymentSummary(..., { cashSuffix: true })` ו-`btnSubmitOrder` הנחסם כשהעגלה ריקה, כשהקיוסק סגור ("הקיוסק סגור כרגע"), או כשיש שורה בעייתית.
  - תהליך שליחה: `unlockAudio()`, משיכה טרייה של `/api/menu` עם `staleTime: 0`, `ConfirmDialog`, שליחה ל-`POST /api/orders`, שמירת מפת שגיאות שרת זמנית (`Map<lineId, message>`) לשורות שנפלו ב-`ITEM_UNAVAILABLE` (הנמחקת בשינוי כמות/הסרה/הצלחה), טיפול ב-`KIOSK_CLOSED`, `TOO_MANY_OPEN_ORDERS`, `VOUCHER_NOT_ALLOWED`, `INVALID_ORDER`, וניווט ל-`/orders?new=<code>`.
- **ההזמנות שלי (`app/(student)/orders/page.tsx`, `components/student/OrdersView.tsx`)**:
  - עטיפה ב-`Suspense` עבור `useSearchParams()`.
  - תצוגת `gridOrders` (פתוחות למעלה, "הזמנות קודמות" למטה), קוד הזמנה בגודל `32px`, שעה ב-`IsraelTime.formatTime`, סיכום תשלום, `lblOrderStatus` (פס התקדמות 3 שלבים או `StatusBadge` "בוטלה"), ו-`btnOrderDetails` לפתיחה/סגירה של הפריטים ורכיבי העסקית.
  - הדגשה ירוקה וטקסט איסוף להזמנה ב-`READY`, והדגשה + גלילה להזמנה חדשה (`?new=<code>`).
  - זיהוי מעבר `PENDING → READY` מול `useRef` (ללא הפעלה בטעינה הראשונה) והפעלת `playBeep()` ו-`vibrate(300)` כשהעמוד פתוח וגלוי.
- **חשבון (`app/(student)/account/page.tsx`, `components/student/AccountView.tsx`)**:
  - תצוגת `lblPhone` מפורמט (`05X-XXX-XXXX`), טופס עדכון שם (`txtName`, `btnSaveName`) עם `router.refresh()`, וטופס החלפת סיסמה אופציונלי (`txtCurrentPassword`, `txtNewPassword`, `txtNewPasswordRe`, `btnChangePassword`) עם אימותים וטיפול ב-`INVALID_CURRENT_PASSWORD`, לצד `btnLogout` מריצה 6.

---

## 3. החלטות הנדסיות והערות
1. **איפוס מצב חלון "הרכבת מנה" והדגשת הזמנה חדשה ללא `setState` סינכרוני ב-`useEffect`**: כדי לעמוד בכללי React Compiler (`react-hooks/set-state-in-effect` ו-`preserve-manual-memoization`), רכיב `CustomizeModal` מקבל `key` לפי מזהה המוצר הנפתח, וב-`OrdersView` פקיעת ההדגשה של `?new=<code>` מנוהלת דרך מצב `expiredNewCode` המתעדכן רק בתוך callback של `setTimeout`.
2. **גבולות ריצה**: לא שונו רכיבי `components/ui`, `StudentShell`, `api.ts`, או קוד השרת.
3. **בדיקות ידניות (סעיף 11.2 במסמך 07)**: בדיקות הקצה מקצה לקצה בדפדפן ובמובייל מיועדות לביצוע ידני של בעל הפרויקט בסביבת הריצה.

---

## 4. תוצאות בדיקות ואימות איכות
- **בדיקות יחידה (`npm test`)**: **18 קובצי בדיקות, 117 בדיקות עברו בהצלחה (100%)**, כולל `lib/client/cart.test.ts` (6 בדיקות).
- **בדיקת טיפוסים (`npm run typecheck`)**: עבר בהצלחה עם 0 שגיאות.
- **בדיקת Lint (`npm run lint`)**: עבר עם 0 שגיאות ו-0 אזהרות (`--max-warnings=0`).
- **בניית ייצור (`npm run build`)**: עבר בהצלחה (`prisma generate` + `next build`).
- **בדיקות סטטיות**: אומת כי אין ערכי hex בקובצי `components/student/*.module.css`, אין קריאות `fetch` מחוץ ל-`lib/client/api.ts`, ואין שימוש ב-`Notification`, `serviceWorker`, או `setInterval` בקוד התלמיד.
