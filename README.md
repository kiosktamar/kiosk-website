# Kiosk Tamar (קיוסק תמר)

מערכת Web להזמנת מזון מראש בקיוסק הישיבה.
נבנית ב-9 ריצות מוגדרות מראש בהתאם לחוזים ומסמכי האפיון.

---

## ריצה 1: תשתית ובסיס נתונים (Run 01 — Infrastructure & Database)

בריצה זו הוקמה התשתית הטכנולוגית המלאה של המערכת:

- פרויקט **Next.js 16 (App Router)** עם **TypeScript (strict)**, **ESLint**, **Prettier**.
- מודל נתונים מלא ב-**Prisma 7** (10 טבלאות מנורמלות, 6 טיפוסי Enum, ו-16 אילוצי `CHECK` ב-SQL).
- חיבור ישיר ומאוגד (Pooled / Direct) לבסיס נתונים **Neon PostgreSQL** באמצעות `@prisma/adapter-neon`.
- סקריפט Seed אידמפוטנטי (`prisma/seed.ts`, `prisma/seed-data.ts`).
- נקודת קצה לבדיקת זמינות `GET /api/health`.
- תשתית בדיקות מלאה ב-**Vitest** (פרויקט unit ופרויקט integration עם `resetDatabase()` והגנת ענף test).
- צינור בדיקות איכות **GitHub Actions CI**.

---

## ריצה 2: ליבה משותפת (Run 02 — Shared Core & Contracts)

בריצה זו נבנתה שכבת הליבה המשותפת (איזומורפית, משותפת לצד הלקוח ולצד השרת):
- חוזי API מלאים ב-TypeScript (`lib/contracts/api.ts`).
- קטלוג שגיאות וטיפול חריגות מרכזי (`lib/contracts/errors.ts`, `lib/errors/AppError.ts`, `lib/errors/errors.ts`).
- אובייקטי דומיין טהורים: `Money`, `IsraelTime`, `PhoneNumber`, `OrderCode`, `OrderStatusMachine`, `OrderPricing`.
- סכמות אימות מלאות ב-Zod לכל הבקשות במערכת (`lib/validation/`).
- מעטפת Route Handler מרכזית (`lib/http/route.ts`, `lib/http/body.ts`).

---

## ריצה 3: אימות והרשאות (Run 03 — Authentication & Authorization)

בריצה זו נבנו כל שירותי ההזדהות וניהול המשתמשים:
- מנגנון אימות סיסמאות עם `bcryptjs`.
- ניהול סשנים ועוגיות מאובטחות `kt_session` עם `jose` (JWT).
- שומרי הרשאות: `requireUser`, `requireStudent`, `requireAdmin`, `getSessionUser`.
- שירותי `AuthService` ו-`UserService`.
- 11 נקודות קצה ב-`app/api/auth/`, `app/api/account/`, `app/api/admin/users/`, `app/api/admin/password/`.

---

## ריצה 4: קיוסק, תפריט וניהול מלאי (Run 04 — Kiosk, Menu & Inventory)

בריצה זו נבנו בצד השרת מצב הקיוסק, התפריט לתלמיד, וניהול המוצרים והמלאי:
- `lib/services/availability.ts`: פונקציות זמינות טהורות (`isSingleAvailable`, `isComboAvailable`, `allowedToppingKinds`).
- `lib/services/KioskService.ts`: ניהול מצב קיוסק (פתוח/סגור, שעת סגירה עתידית, חישוב בזמן אמת ללא Cron).
- `lib/services/InventoryService.ts`: תפריט עשיר לתלמיד עם חישוב זמינות ועסקיות ללא בעיית N+1, וכל נקודות הקצה של ניהול מוצרים, מלאי, שיוכי תוספות והגדרת עסקיות.
- 10 נקודות קצה ב-9 קובצי Route Handler תחת `app/api/kiosk/status/`, `app/api/admin/kiosk/`, `app/api/menu/`, `app/api/admin/products/`, `app/api/admin/toppings/`.
- בדיקות יחידה מקיפות למצב קיוסק וזמינות, ובדיקות אינטגרציה מלאות.

---

## ריצה 5: הזמנות וסטטיסטיקה (Run 05 — Orders & Statistics)

בריצה זו נבנה מנוע ההזמנות והסטטיסטיקה של המערכת:
- `lib/services/OrderService.ts`: יצירת הזמנות אטומית בטרנזקציה עם נעילת שורות (`FOR UPDATE`), תמחור מלא בשרת (`OrderPricing`), הורדת מלאי מותנית (`updateMany`), טיפול בהתנגשות קוד הזמנה, רשימות הזמנות לתלמיד ולמנהל, ומעברי סטטוס אטומיים (`OrderStatusMachine`) עם החזרת מלאי בביטול.
- `lib/services/StatsService.ts`: שאילתות SQL פרמטריות לסטטיסטיקה יומית (14 יום), סיכום היום ו-5 המוצרים המובילים (7 ימים).
- 5 נקודות קצה ב-Route Handlers תחת `app/api/orders/`, `app/api/orders/mine/`, `app/api/admin/orders/`, `app/api/admin/orders/[id]/status/`, `app/api/admin/stats/`.
- בדיקות אינטגרציה מקיפות כולל בדיקות מקביליות למניעת מכירת יתר, אכיפת מגבלת הזמנות פתוחות ומרוץ בין מכשירי צוות.

---

## ריצה 6: תשתית ממשק ומסכי כניסה (Run 06 — UI Infrastructure & Auth Screens)

בריצה זו הוקמה תשתית צד הלקוח ומערכת העיצוב המלאה של האפליקציה:
- **מערכת העיצוב (`app/globals.css`, `app/layout.tsx`, `app/providers.tsx`)**: פלטת צבעים במשתני CSS, גופן `Heebo` דרך `next/font/google`, תמיכה מלאה ב-`RTL`, יעד מגע מינימלי `44px`, ומניעת זום אוטומטי ב-iPhone (`16px` בשדות קלט).
- **שכבת הנתונים בצד הלקוח (`lib/client/`)**: עטיפת `fetch` אחידה (`api.ts`, `ApiError`), הגדרות `TanStack Query` וניתוק אחיד על `UNAUTHENTICATED`/`ACCOUNT_BLOCKED` (`queryClient.ts`), מפתחות שאילתה מרכזיים (`queryKeys.ts`), `useKioskStatus`, `useSessionKeepAlive`, `SessionProvider`, `storage.ts`, `sound.ts`, וחוזה הניווט (`studentNav.ts`, `adminNav.ts`).
- **ספריית רכיבי UI משותפים (`components/ui/`)**: `Button`, `IconButton`, `TextField`, `PasswordField`, `QuantityStepper`, `Switch`, `Checkbox`, `RadioGroup`, `SegmentedControl`, `ChipToggle`, `Dialog`, `ConfirmDialog`, `ToastProvider`/`useToast`, `Skeleton`, `EmptyState`, `ErrorState`, `Badge`, `StatusBadge`, `Card`, `PageHeader`, `MoneyText`, `Spinner`.
- **מסכי כניסה (`app/page.tsx`, `components/auth/AuthFlow.tsx`)**: זיהוי טלפון, התחברות (כולל תזכורת החלפת סיסמת ברירת מחדל), והרשמה עם אימותים ו-`data-testid` תואמים לאפיון.
- **שלד התלמיד והמנהל (`components/shell/`, `app/(student)/`, `app/admin/`)**: שומרי סשן ותפקיד בשרת, פס מצב קיוסק עליון קבוע (`KioskStatusBar`), ניווט תחתון (`BottomNav`), דפי שלד ("בבנייה") לריצות 7 ו-8, כפתור התנתקות פעיל ב-`/account` וב-`/admin/manage`, ודפי `app/error.tsx` ו-`app/not-found.tsx`.

---

## ריצה 7: צד התלמיד (Run 07 — Student Frontend)

בריצה זו נבנו מסכי התלמיד המלאים:
- תפריט אינטראקטיבי עם לשוניות קטגוריה, חלון התאמה אישית לפריטים ועסקיות (`ItemModal`, `ComboModal`), ועגלת קניות מקומית (`lib/client/cart.ts`).
- דף הזמנה פעילה והיסטוריית הזמנות אחרונות (`/orders`) עם Polling חסכוני והתראה קולית/רטט בהפיכת הזמנה למוכנה.
- דף פרופיל ואבטחה (`/account`) לעדכון שם והחלפת סיסמה.

---

## ריצה 8: דאשבורד המנהל (Run 08 — Admin Dashboard)

בריצה זו נבנו מסכי הניהול המלאים לצוות הקיוסק:
- ניהול קיוסק ושעות פתיחה + החלפת סיסמת מנהל (`/admin/manage`) וניהול תלמידים (`/admin/manage/users`).
- ניהול מלאי, מחירים, תוספות ועסקיות (`/admin/inventory`).
- לוח הזמנות חיות (`/admin/orders`) עם Polling כל 4 שניות, התראה קולית ו-Screen Wake Lock.
- דף סטטיסטיקה (`/admin/stats`).

---

## ריצה 9: הקשחה, תפעול והשקה (Run 09 — Hardening, Operations & Launch)

בריצה זו הוכנה המערכת לעלייה לאוויר ולתחזוקה שוטפת:
- גיבוי שבועי אוטומטי לבסיס הנתונים ב-GitHub Actions (`.github/workflows/backup.yml`) עם אימות `pg_restore` ושמירת Artifact ל-90 יום.
- עדכוני תלויות אוטומטיים עם Dependabot (`.github/dependabot.yml`).
- סקריפט CLI מאובטח להחלפת סיסמת מנהל במקרה חירום (`scripts/set-admin-password.ts`, `npm run admin:set-password`).
- בדיקות אבטחה אוטומטיות לכל נתיבי ה-API (`tests/integration/security/route-guards.test.ts`) ובדיקת מסלול מלא מקצה לקצה (`tests/integration/e2e/full-flow.test.ts`).
- מדריך מסירה ותפעול מלא ב-[HANDOVER.md](./HANDOVER.md).

---

## דרישות מערכת (Prerequisites)

- **Node.js**: גרסה 22 LTS ומעלה (`"engines": { "node": ">=22" }`).
- **npm**: מותקן כחלק מ-Node.js.

---

## התקנה ראשונית (Setup)

1. שכפול המאגר והתקנת תלויות נעולות:

   ```bash
   npm ci
   ```

2. הגדרת משתני סביבה:
   העתק את קובץ הדוגמה לקובצי סביבה מקומיים:
   ```bash
   cp .env.example .env
   cp .env.example .env.test
   ```
   - מלא ב-`.env` את מחרוזות החיבור לענף `dev` ב-Neon ואת פרטי המנהל.
   - מלא ב-`.env.test` את מחרוזות החיבור לענף `test` ב-Neon ואת `NEON_TEST_BRANCH_HINT` (מזהה השרת הייחודי של ענף ה-test).

---

## ענפי Neon ושימושם

| ענף ב-Neon | סביבה                 | מטרת שימוש                                                         |
| :--------- | :-------------------- | :----------------------------------------------------------------- |
| `main`     | Production            | משמש את Vercel בסביבת הייצור בלבד. סודי ולא עובר למפתחים.          |
| `dev`      | Development & Preview | משמש לפיתוח מקומי ולסביבות Preview ב-Vercel.                       |
| `test`     | Integration Testing   | מיועד לבדיקות אינטגרציה מקומיות. מתאפס ונטען מחדש בכל ריצת בדיקות. |

---

## סקריפטים זמינים (Scripts)

| פקודה                      | תיאור                                                |
| :------------------------- | :--------------------------------------------------- |
| `npm run dev`              | הפעלת שרת פיתוח מקומי בכתובת `http://localhost:3000` |
| `npm run build`            | יצירת לקוח Prisma ובניית הפרויקט לייצור              |
| `npm run start`            | הפעלת שרת הייצור מקומית                              |
| `npm run lint`             | בדיקת איכות קוד עם ESLint (ללא אזהרות)               |
| `npm run typecheck`        | אימות טיפוסי TypeScript עם `tsc --noEmit`            |
| `npm run format`           | עיצוב כל הקבצים עם Prettier                          |
| `npm test`                 | הרצת בדיקות יחידה (Unit tests) ללא בסיס נתונים       |
| `npm run test:integration` | הרצת בדיקות אינטגרציה מול ענף ה-test ב-Neon          |
| `npm run db:migrate`       | יצירת והחלת מיגרציות חדשות על ענף dev                |
| `npm run db:deploy`        | החלת מיגרציות קיימות (למשל על סביבת production)      |
| `npm run db:seed`          | הרצת סקריפט הזנת הנתונים ההתחלתי                     |
| `npm run db:test:prepare`  | החלת כל המיגרציות על ענף ה-test ב-Neon               |
| `npm run admin:set-password` | החלפת סיסמת מנהל בטרמינל (למקרה חירום/שכחה)        |

---

## הרצת בדיקות (Testing)

- **בדיקות יחידה:**
  ```bash
  npm test
  ```
- **הכנת ענף ה-test והרצת בדיקות אינטגרציה:**
  ```bash
  npm run db:test:prepare
  npm run test:integration
  ```

---

## פריסה (Deployment to Vercel)

1. הגדרת פרויקט חדש ב-Vercel המחובר למאגר ה-GitHub.
2. הגדרת משתני הסביבה ב-Vercel עבור Production (ענף `main` ב-Neon) ועבור Preview (ענף `dev` ב-Neon).
3. אזור הריצה מוגדר אוטומטית ל-`fra1` (Frankfurt) דרך `vercel.json`.
4. לאחר הפריסה הראשונית, יש להריץ `npm run db:deploy` ו-`npm run db:seed` כנגד מחרוזות הייצור.
