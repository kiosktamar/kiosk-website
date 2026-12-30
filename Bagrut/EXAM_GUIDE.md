# קיוסק תמר: היכן כל דרישה מתקיימת בפרויקט

המסמך ממפה את דרישות הבחינה לקוד, מציע תרחיש הדגמה, וכולל תרשימים לתיק הפרויקט.
מסמך הייזום, המצב הקיים, תיאור המסכים וה-ERD המקורי נמצאים ב-`Schema/Kiosk_Tamar_Planout_v2.docx`.

## 1. מיפוי הדרישות

| דרישה | איך היא מתקיימת | היכן להראות |
| :--- | :--- | :--- |
| שליפה ממספר טבלאות | דוח מכירות שמצרף 4 טבלאות; שליפת תפריט עם קטגוריות, תוספות ורכיבי עסקיות | `StatsService.getSalesReport`, `InventoryService.getMenu` |
| שאילתות מורכבות וחיתוך לפי בחירת המשתמש | `JOIN`, `GROUP BY`, `COUNT(DISTINCT)`, `SUM`, `ILIKE`, ומיון לפי בחירה | מסך **סטטיסטיקה**, "דוח מכירות לפי מוצר" |
| הוספה | הרשמה, הזמנה, קטגוריה, מוצר, תוספת | `CategoryRepository.insert` (SQL), `OrderService.createOrder`, `InventoryService.createProduct` |
| עדכון | שם, תיאור, מחיר, מלאי, סטטוס הזמנה, שם וסיסמה | `CategoryRepository.update` (SQL), `InventoryService.updateProduct`, `OrderService.updateStatus` |
| מחיקה | המנהל מוחק קטגוריות, מוצרים ותוספות (סעיף 5) | `lib/dal`, מסך **מלאי** |
| מסד מנורמל | 10 טבלאות, 3 טבלאות מקשרות, 12 מפתחות זרים, 16 אילוצי `CHECK`, ו-View אחד | `Schema/database.sql` |
| בדיקות תקינות | מחלקות בדיקה בצד הלקוח, סכמות בשרת, ואילוצים במסד | `lib/client/validators`, `lib/validation` |
| תכנות מונחה עצמים וירושה | שלוש היררכיות ירושה שנכתבו בפרויקט (סעיף 4) | `BaseService`, `MenuRepository`, `FieldValidator` |
| רמות הרשאה | תלמיד ומנהל. לכל תפקיד תפריט ומסכים נפרדים, והשרת בודק כל בקשה | `lib/auth/guards.ts`, `app/admin/layout.tsx`, `app/(student)/layout.tsx` |
| שילוב AI | מודל שפה מחזיר JSON לפי סכמה, והקוד ממלא בעזרתו את טופס הוספת הפריט | `MenuDraftService` |

### הערות לדוח הבדיקה האוטומטי

- **"הוספה, עדכון ומחיקה לא זוהו":** ב-`lib/dal` יש פקודות `INSERT`, `UPDATE` ו-`DELETE` מפורשות. בשאר הפרויקט הגישה למסד נעשית דרך Prisma (`create`, `update`, `deleteMany`), שסורק טקסט עלול לא לזהות.
- **"20 טבלאות, 0 מקשרות":** במסד 10 טבלאות. הסורק ספר פעמיים, כי ההגדרות הופיעו גם במיגרציות וגם ב-`Schema/database.sql`. `ProductToppings` ו-`OrderItemToppings` הן טבלאות מקשרות עם מפתח ראשי מורכב, ו-`OrderItems` מקשרת בין הזמנות למוצרים.
- **"חשיפה ל-SQL Injection":** אזעקת שווא. ראו השורה האחרונה בטבלת ההרחבות.
- **"בדיקת קלט לא זוהתה":** הבדיקה נעשית במחלקות `lib/client/validators` לפני השליחה, ושוב בשרת ב-`lib/validation`.
- **"סכמת JSON ופענוח לא זוהו":** `ExtractedItemSchema` ב-`MenuDraftService` היא הסכמה, והספרייה מפענחת ובודקת את התשובה מולה ב-`messages.parse`.
- **"התאמת הממשק להרשאות לא זוהתה":** `lib/client/adminNav.ts` ו-`studentNav.ts` הם שני תפריטים נפרדים, וה-Layout של כל אזור בודק את התפקיד לפני שהמסך נטען.
- **"לא זוהה Web Service":** התיקייה `app/api` היא שירות רשת חסר מצב (Stateless) שנבנה בפרויקט. הוא מבצע שליפה, הוספה, עדכון ומחיקה, ומעביר אובייקטים שהוגדרו ב-`lib/contracts/api.ts`.

## 2. החלופה והרחבות

הפרויקט מתאים לחלופת **שירותי רשת**: לקוח ושרת, שרת חסר מצב, ושירות שנבנה בפרויקט. **יש לאשר את החלופה עם המורה**, ואם נבחרת מערכות מנהליות, להשלים את פרק ניתוח המערכת בתיק.

המחוון שבתיקייה ודוח הבדיקה סופרים הרחבות באופן שונה. הנושאים הבאים קיימים בקוד, ומומלץ לבחור מתוכם ולאשר עם המורה:

| נושא | היכן | מה להסביר |
| :--- | :--- | :--- |
| הצפנת סיסמאות | `lib/auth/password.ts` | נשמר Hash של bcrypt עם Salt. אי אפשר לשחזר ממנו את הסיסמה |
| מחלקות Validation | `lib/client/validators` | מחלקת בסיס מופשטת, ובדיקה ייחודית בכל מחלקה יורשת |
| העברת קובץ מהשרת ללקוח | `app/api/admin/stats/sales/export`, `lib/domain/CsvFile.ts` | דוח המכירות יורד כקובץ CSV. מסבירים את ה-BOM לעברית ואת החסימה של נוסחאות אקסל |
| טרנזקציה מרובת טבלאות | `OrderService.createOrder` | הזמנה, שורות, תוספות והורדת מלאי מצליחות יחד או מתבטלות יחד |
| User Controls | `components/ui` | רכיבי תצוגה לשימוש חוזר, למשל `QuantityStepper` ו-`TextField` |
| שירות AI | `lib/services/MenuDraftService.ts` | סעיף 6 |
| טיימרים וקוד אסינכרוני | `lib/client/adminQueries.ts` | רשימת ההזמנות מתעדכנת כל 4 שניות |
| הגנה מ-SQL Injection | `lib/services/StatsService.ts`, `lib/services/OrderService.ts` | `$queryRaw` אינו שרשור מחרוזות: Prisma שולחת את הטקסט עם `$1` ואת הערך בנפרד. המיון נבחר מרשימה סגורה |

## 3. הכנה ותרחיש הדגמה

במחשב נקי, אחרי מילוי `.env` לפי `README.md`:

```bash
npm ci
npm run db:deploy
npm run db:seed
npm run build
npm run start
```

1. **כניסה והרשאות:** נכנסים כמנהל בדפדפן אחד וכתלמיד בחלון פרטי. מראים שהתפריטים שונים, ושתלמיד שפותח `/admin` מועבר החוצה.
2. **בדיקת תקינות:** מזינים בהרשמה טלפון קצר וסיסמה של 3 תווים. ההודעות מופיעות לפני השליחה.
3. **הוספה:** המנהל מוסיף במסך **מלאי** קטגוריה חדשה, ובתוכה פריט בעזרת המילוי האוטומטי.
4. **עדכון:** המנהל משנה את שם הפריט ואת המחיר, ומגדיר כמות מוגבלת.
5. **הזמנה:** המנהל פותח את הקיוסק, והתלמיד מזמין את הפריט החדש. המלאי יורד.
6. **טיפול בהזמנה:** המנהל מסמן **מוכנה** ואז **שולם**. הסטטוס מתעדכן אצל התלמיד.
7. **שליפה ממספר טבלאות:** בדוח המכירות משנים תקופה, קטגוריה ומיון, ומורידים את הדוח כקובץ.
8. **מחיקה:** מנסים למחוק את "המבורגר", והמערכת מסרבת כי הוא חלק מעסקית. מוחקים את הפריט החדש ואז את הקטגוריה, ומראים שהמכירה עדיין מופיעה בדוח.
9. **שמירה:** מרעננים את הדף ומראים שהנתונים נשמרו.

לפני הבחינה כדאי לפתוח את האתר פעם אחת, כי מסד הנתונים נרדם אחרי חוסר פעילות והבקשה הראשונה איטית. שלב המילוי האוטומטי דורש אינטרנט ומפתח API. בלעדיו מופיעה הודעה והטופס ממולא ידנית.

## 4. מחלקות וירושה

```mermaid
classDiagram
    class BaseService {
        <<abstract>>
        #db
        #isUniqueViolation(err)
    }
    class AccountService {
        <<abstract>>
        #toUserDTO(user)
    }
    BaseService <|-- AccountService
    AccountService <|-- AuthService
    AccountService <|-- UserService
    BaseService <|-- KioskService
    BaseService <|-- CategoryService
    BaseService <|-- InventoryService
    BaseService <|-- OrderService
    BaseService <|-- StatsService
    BaseService <|-- MenuDraftService
    OrderService o-- KioskService

    class MenuRepository {
        <<abstract>>
        +lockActive(id)
        +remove(id)
        #selectIsInHistory(id)*
        #archiveRow(id)*
        #deleteRow(id)*
    }
    MenuRepository <|-- CategoryRepository
    MenuRepository <|-- ProductRepository
    MenuRepository <|-- ToppingRepository
    CategoryService ..> CategoryRepository
    InventoryService ..> ProductRepository
    InventoryService ..> ToppingRepository

    class FieldValidator {
        <<abstract>>
        +validate(raw)
        #normalize(raw)
        #checkRule(value)*
    }
    FieldValidator <|-- TextLengthValidator
    TextLengthValidator <|-- PasswordValidator
    FieldValidator <|-- PhoneValidator
    FieldValidator <|-- PriceValidator
    FieldValidator <|-- IntegerRangeValidator
```

- **למה `BaseService`:** כל השירותים מקבלים חיבור למסד ומזהים שגיאות מסד באותו אופן. הקוד המשותף נכתב פעם אחת.
- **למה `MenuRepository`:** הפעולה `remove` כתובה פעם אחת במחלקת הבסיס ומחליטה אם למחוק או להעביר לארכיון. כל מחלקה יורשת מספקת רק את ה-SQL של הטבלה שלה. זוהי תבנית Template Method.
- **למה `FieldValidator`:** בדיקת שדה החובה משותפת, וכל מחלקה יורשת מממשת רק את `checkRule`. זהו פולימורפיזם: הטופס קורא ל-`validate` בלי לדעת איזו בדיקה רצה.
- **למה `PasswordValidator` דורס את `normalize`:** בשם מותר להסיר רווחים בקצוות, אבל בסיסמה רווח הוא תו לכל דבר.

**השכבות:** תצוגה (`components`, `app`), שירות רשת (`app/api`), לוגיקה עסקית (`lib/services`, `lib/domain`), גישה לנתונים (`lib/dal`, Prisma, `lib/db.ts`), ומודל משותף (`lib/contracts`).

## 5. איך עובדת המחיקה

1. השורה ננעלת ב-`SELECT ... FOR UPDATE`, כדי שהזמנה שנשלחת באותו רגע לא תשתמש בפריט שנמחק.
2. אם עסקית קיימת משתמשת בפריט, או שיש פריטים בקטגוריה, המחיקה נדחית עם הסבר.
3. פריט שלא הוזמן נמחק מהטבלה ב-`DELETE`.
4. פריט שהוזמן מסומן `is_archived` ונעלם מכל המסכים. השורה נשארת כי הזמנות קודמות מצביעות עליה במפתח זר, והדוחות צריכים אותה.
5. השם מתפנה מיד: האינדקס הייחודי חל רק על שורות פעילות (`WHERE NOT is_archived`).

ה-Seed ממלא תפריט רק במסד ריק, ולכן הרצה חוזרת שלו לא מחזירה פריטים שנמחקו.

## 6. שילוב ה-AI

המנהל כותב משפט כמו "טוסט גבינה עם זיתים ב-15 שקל", והטופס מתמלא.

1. השרת שולף מהמסד את הקטגוריות ושולח אותן עם הטקסט למודל.
2. המודל חייב להחזיר JSON לפי סכמה: שם, קטגוריה, מחיר, סוג ותיאור.
3. הקוד מתייחס לתשובה כקלט לא אמין: קטגוריה שלא קיימת במסד או מחיר חריג נמחקים.
4. המנהל בודק ושומר. השמירה עוברת באותו מסלול ובאותן בדיקות כמו הוספה ידנית.

**למה הנתיב הזה:** הקלט הוא שפה חופשית, שקשה לפענח בכללים קבועים, והפלט חייב להיות מובנה כדי להיכנס למסד. לא נדרשים נתוני אימון. לשירות נשלחים רק הטקסט ושמות הקטגוריות, בלי פרטי תלמידים.

## 7. תרשימים לתיק

### Use Case

```mermaid
flowchart LR
    S([תלמיד])
    A([מנהל])
    AI([שירות AI])
    subgraph מערכת קיוסק תמר
        U1(הרשמה והתחברות)
        U2(צפייה בתפריט)
        U3(שליחת הזמנה)
        U4(מעקב אחר הזמנה)
        U5(עדכון חשבון)
        U6(פתיחה וסגירה של הקיוסק)
        U7(טיפול בהזמנות)
        U8(ניהול קטגוריות, מוצרים ותוספות)
        U9(צפייה בדוחות)
        U10(ניהול משתמשים)
        U11(מילוי אוטומטי של פריט)
    end
    S --- U1 & U2 & U3 & U4 & U5
    A --- U1 & U6 & U7 & U8 & U9 & U10
    U11 -. extend .-> U8
    U11 --- AI
```

### Activity: שליחת הזמנה וטיפול בה

```mermaid
flowchart TD
    A([התחלה]) --> B[התלמיד בוחר מנות ושולח]
    B --> C{הקיוסק פתוח?}
    C -- לא --> X[הודעת שגיאה, ההזמנה לא נשמרת]
    C -- כן --> D{הפריטים והתוספות תקינים?}
    D -- לא --> X
    D -- כן --> E[חישוב מחיר בשרת]
    E --> F[פתיחת טרנזקציה ונעילת שורות]
    F --> G{מתחת למגבלת ההזמנות ויש מלאי?}
    G -- לא --> R[ביטול הטרנזקציה] --> X
    G -- כן --> H[הורדת מלאי ושמירת ההזמנה]
    H --> I[ממתינה]
    I --> J{החלטת המנהל}
    J -- מוכנה --> K[מוכנה לאיסוף]
    J -- ביטול --> L[בוטלה, המלאי מוחזר]
    K -- תשלום בדלפק --> M[שולמה]
    K -- לא נאספה --> L
    M --> Z([סוף])
    L --> Z
    X --> Z
```

### DFD-0

```mermaid
flowchart LR
    S[תלמיד] -- פרטי הזמנה --> P((מערכת קיוסק תמר))
    P -- תפריט ומצב הזמנה --> S
    M[מנהל] -- עדכוני מלאי, סטטוס ושעות --> P
    P -- הזמנות ודוחות --> M
    P -- טקסט ושמות קטגוריות --> AI[שירות AI]
    AI -- פרטי פריט ב-JSON --> P
```

### ERD

```mermaid
erDiagram
    Users ||--o{ Orders : places
    Orders ||--|{ OrderItems : contains
    Products ||--o{ OrderItems : "ordered in"
    OrderItems |o--o{ OrderItems : "combo parent"
    OrderItems ||--o{ OrderItemToppings : has
    Toppings ||--o{ OrderItemToppings : "chosen in"
    Categories ||--o{ Products : groups
    Products ||--o{ ProductToppings : allows
    Toppings ||--o{ ProductToppings : "allowed on"
    Products ||--o{ ComboComponents : "combo of"
    Products |o--o{ ComboComponents : "fixed item"
    Categories |o--o{ ComboComponents : "choice from"
```

`KioskSettings` היא טבלה בת שורה אחת, ללא קשרים.

## 8. מה נשאר לתלמיד להשלים

- [ ] אישור החלופה וההרחבות עם המורה.
- [ ] תיק הפרויקט לפי התבנית: שער, צילומי כל המסכים, מדריך למשתמש ונספח קוד.
- [ ] רפלקציה אישית.
- [ ] עדכון מסמך האפיון: נוספו הוספה ומחיקה של קטגוריות, מוצרים ותוספות, דוח המכירות והורדתו כקובץ, והמילוי האוטומטי.
- [ ] הרצה מלאה של התרחיש על מחשב נקי.
- [ ] תרגול הסבר בעל פה של כל מחלקה, שאילתה והרחבה.
