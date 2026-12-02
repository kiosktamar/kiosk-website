# Kiosk Tamar — סיכום ביצוע: ריצה 6 (תשתית ממשק ומסכי כניסה)

מסמך זה מתעד את כל הפעולות, התוצרים, ההחלטות ההנדסיות ותוצאות הבדיקות שבוצעו במהלך **ריצה 6: תשתית ממשק ומסכי כניסה**, בהתאם למסמכי הפרויקט:
- **Kiosk Tamar Planout** (פרקים 3.1, 3.2, 4.1.6, 4.2.2, 4.2.4, 4.4, 6.1, 6.2, 6.3)
- **מסמך 00: יסודות וחוזים משותפים** (סעיפים 4, 8.5, 14)
- **מסמך 06: ריצה 6 — תשתית ממשק ומסכי כניסה**

---

## 1. מערכת העיצוב ושכבת השורש
- **`app/globals.css`**:
  - הגדרת כל משתני הצבע, הרדיוסים, הצל והמגע המינימלי (`--touch-min: 44px`).
  - סגנון בסיס ל-`body`, אכיפת גודל גופן מינימלי `16px` בשדות קלט למניעת זום אוטומטי ב-iPhone, הדגשת `:focus-visible`, ותמיכה ב-`@media (prefers-reduced-motion: reduce)`.
- **`app/layout.tsx`** ו-**`app/providers.tsx`**:
  - טעינת גופן `Heebo` (`subsets: ['hebrew', 'latin']`, משקלים `400`, `500`, `700`) דרך `next/font/google`.
  - `<html lang="he" dir="rtl">` ועטיפת האפליקציה ב-`QueryClientProvider` ו-`ToastProvider`.
- **`app/error.tsx`** ו-**`app/not-found.tsx`**:
  - דף שגיאה גלובלי עם `ErrorState` וכפתור `reset()`, ודף 404 עם קישור חזרה למסך הראשי.

---

## 2. שכבת הנתונים בצד הלקוח (`lib/client/`)
- **`lib/client/api.ts`**:
  - מחלקת `ApiError` ואובייקט `api` (`get`, `post`, `patch`, `put`) עם `credentials: 'same-origin'`, הוספת `Content-Type: application/json` רק כאשר קיים גוף, ומיפוי אחיד של שגיאות שרת (`ApiErrorBody`), חסימת `429` של Vercel Firewall (`RATE_LIMITED`), תשובות לא-JSON (`INTERNAL`), וכשל רשת (`NETWORK_ERROR`).
  - זהו המקום היחיד בקוד הלקוח שקורא ל-`fetch`.
- **`lib/client/queryClient.ts`**:
  - הגדרת `createAppQueryClient()` עם `mutations.retry: 0`, אי-ניסיון חוזר על שגיאות `4xx`, `refetchOnWindowFocus: true`, ו-`refetchIntervalInBackground: false`.
  - טיפול ניתוק אחיד ב-`QueryCache` וב-`MutationCache`: על `UNAUTHENTICATED` או `ACCOUNT_BLOCKED` (מחוץ לנתיב `/`), שמירת הודעה ב-`sessionStorage` (`kt_flash`), ניקוי ה-Cache, ומעבר קשיח ל-`/`.
- **`lib/client/queryKeys.ts`**: ריכוז כל מפתחות ה-Query לחוזים של ריצות 6–8.
- **`lib/client/hooks.ts`**: `useKioskStatus()` (Polling כל 30 שניות + בחזרה ללשונית) ו-`useSessionKeepAlive()` (קריאה חד-פעמית ל-`GET /api/auth/me` עם `staleTime: Infinity`).
- **`lib/client/session.tsx`**: `SessionProvider` ו-`useSessionUser()` על בסיס `UserDTO` בלבד (ללא ייבוא מ-`lib/auth`).
- **`lib/client/storage.ts`**: `readJson`, `writeJson`, `remove` עם `try/catch` ל-`localStorage` ו-`sessionStorage`.
- **`lib/client/sound.ts`**: `installAudioUnlock`, `unlockAudio`, `playBeep`, `vibrate` באמצעות Web Audio API ללא קובצי שמע וללא זריקת שגיאות.
- **`lib/client/studentNav.ts`** ו-**`lib/client/adminNav.ts`**: חוזי הניווט לריצות 7 ו-8.

---

## 3. רכיבי UI משותפים (`components/ui/`)
נבנו 22 רכיבים עם CSS Modules (ללא ערכי hex בקובצי ה-CSS של הרכיבים, ועם תכונות CSS לוגיות בלבד) ותמיכה ב-`data-testid`:
- `Spinner`, `Button`, `IconButton`
- `TextField`, `PasswordField`
- `QuantityStepper`, `Switch`, `Checkbox`, `RadioGroup`, `SegmentedControl`, `ChipToggle`
- `Dialog` (כולל Portal, לכידת פוקוס, סגירה ב-`Escape`, ו-`variant: 'center' | 'sheet'`), `ConfirmDialog`
- `ToastProvider` / `useToast` (`aria-live="polite"`, עד 3 הודעות, 3.5 שניות)
- `Skeleton`, `EmptyState`, `ErrorState`
- `Badge`, `StatusBadge` (תוויות מ-`ORDER_STATUS_LABEL` וצבעים לפי מסמך 00 סעיף 8.5), `Card`, `PageHeader`, `MoneyText`

---

## 4. מסכי הכניסה (`app/page.tsx`, `components/auth/AuthFlow.tsx`)
- **`app/page.tsx`**: בדיקת `getSessionUser()` בצד השרת והפניה אוטומטית ל-`/menu` (תלמיד) או `/admin/orders` (מנהל).
- **מסך 1 — הזדהות**: `lblKioskStatus`, שדה `txtPhone` (`type="tel"`, `inputMode="tel"`, `dir="ltr"` מיושר לימין), כפתור `btnSubmitPhone` המופעל מ-10 ספרות, ואימות `PhoneNumber.tryParse`.
- **מסך 2 — התחברות**: `lblPhone` מעוצב, `btnBack`, `txtPassword`, `btnSubmitPassword`, `lblError`, `lblForgot`, וחלון תזכורת להחלפת סיסמת ברירת מחדל (`isDefaultPassword`).
- **מסך 3 — הרשמה**: `txtName`, `txtPassword`, `txtPasswordRe`, אימותי צד לקוח ומיפוי שגיאות שרת לשדות או לקישור למסך ההתחברות ב-`PHONE_ALREADY_REGISTERED`.
- הצגת הודעת `kt_flash` חד-פעמית ב-Toast בעת ניתוק או פקיעת סשן.

---

## 5. שלד התלמיד והמנהל (`components/shell/`, `app/(student)/`, `app/admin/`)
- **`components/shell/KioskStatusBar.tsx`**: פס מצב הקיוסק (`lblKioskStatus`) עם הצבעים והשעה בשעון ישראל (`IsraelTime.formatTime`), ופס הודעה משלימה כשהקיוסק סגור אצל התלמיד.
- **`components/shell/BottomNav.tsx`**: ניווט תחתון קבוע (`gridPageMenu`) עם תגי כמות ונקודת התראה.
- **`StudentShell`** ו-**`AdminShell`**: עוטפים ב-`SessionProvider` ומפעילים את ה-hooks בתוך `StudentChrome`/`AdminChrome`.
- **שומרי Layout (`app/(student)/layout.tsx`, `app/admin/layout.tsx`)**: אימות סשן ותפקיד בצד השרת עם `redirect()` מתאים, ו-`app/admin/page.tsx` המפנה ל-`/admin/orders`.
- **דפי שלד ("בבנייה")**:
  - תלמיד: `/menu`, `/cart`, `/orders`, `/account` (כולל `btnLogout` פעיל).
  - מנהל: `/admin/manage` (כולל `btnLogout` פעיל), `/admin/inventory`, `/admin/orders`, `/admin/stats`.

---

## 6. הערות והחלטות הנדסיות
1. **שימוש ב-`window.location.assign('/')` בהתנתקות ובניתוק 401/403**: לפי דרישת מסמך 06 (סעיפים 5.2 ו-7.3), הניתוב חזרה למסך הכניסה מתבצע דרך טעינת עמוד מלאה כדי לאפס את מצב הדפדפן לאחר ניקוי ה-QueryCache. נוספה הערת `eslint-disable-next-line @next/next/no-location-assign-relative-destination` ממוקדת בשני המקומות (`LogoutButton.tsx` ו-`queryClient.ts`) כדי לעמוד בכלל `--max-warnings=0`.
2. **שקיפות רקע ב-`Dialog`**: כדי להימנע משימוש בערכי hex/rgb בקובצי CSS Modules, הרקע הכהה של הדיאלוג הוגדר באמצעות `color-mix(in srgb, var(--color-text) 55%, transparent)`.
3. **בדיקות ידניות במכשיר/דפדפן (סעיף 8.2 במסמך 06)**: בדיקות האינטראקציה הידניות בדפדפן/iPhone Safari מיועדות לביצוע של בעל הפרויקט בסביבת Preview.

---

## 7. תוצאות בדיקות ואימות איכות
- **בדיקות יחידה (`npm test`)**: **17 קובצי בדיקות, 111 בדיקות עברו בהצלחה (100%)**, כולל `lib/client/api.test.ts` (6 בדיקות).
- **בדיקת טיפוסים (`npm run typecheck`)**: עבר בהצלחה עם 0 שגיאות.
- **בדיקת Lint (`npm run lint`)**: עבר עם 0 שגיאות ו-0 אזהרות.
- **בניית ייצור (`npm run build`)**: עבר בהצלחה (`next build` + `prisma generate`).
- **בדיקות סטטיות**: אומת כי אין ערכי hex בקובצי CSS Modules, אין קריאות `fetch` מחוץ ל-`lib/client/api.ts`, ואין `dangerouslySetInnerHTML`.
