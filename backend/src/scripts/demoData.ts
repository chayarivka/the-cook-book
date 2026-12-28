import type { RecipeInput } from "../validators/recipes.js";

type Line = RecipeInput["ingredients"][number];
export function item(name: string, quantity: string | null, unit: Line["unit"] = "Unit"): Line {
  return { name, quantity, unit };
}

const salt = item("מלח", null, "ToTaste");
const oil = item("שמן זית", "2", "Tablespoon");
const lemon = item("מיץ לימון", "1", "Tablespoon");
const carrots = item("גזר", "2");
const onion = item("בצל", "1");
const water = item("מים", "1", "Liter");
const eggs = item("ביצים", "2");

export type Example = Omit<RecipeInput, "categoryId" | "steps"> & {
  category: string;
  favorite?: boolean;
  steps: string[];
};

export const examples: Example[] = [
  {
    category: "סלטים", name: "סלט ישראלי", description: "ירקות קצוצים דק עם לימון ושמן זית.",
    servings: 4, preparationTime: 10, difficulty: "Easy", foodType: "Pareve", favorite: true,
    ingredients: [item("מלפפון", "2"), item("עגבנייה", "3"), lemon, oil, salt],
    steps: ["שוטפים את הירקות וחותכים לקוביות קטנות.", "מערבבים עם שמן זית, לימון ומלח ממש לפני ההגשה."],
  },
  {
    category: "סלטים", name: "סלט קינואה", description: "קינואה אוורירית עם מלפפון ונענע טרייה.",
    servings: 4, preparationTime: 30, difficulty: "Easy", foodType: "Pareve",
    ingredients: [item("קינואה", "1", "Cup"), item("מים", "2", "Cup"), item("מלפפון", "1"),
      item("נענע", "0.25", "Cup"), lemon, oil, salt],
    steps: ["שוטפים את הקינואה ומבשלים במים בסיר מכוסה כ־15 דקות.", "מצננים, קוצצים את המלפפון והנענע ומערבבים עם הקינואה והתיבול."],
  },
  {
    category: "סלטים", name: "סלט יווני", description: "ירקות חתוכים גס עם זיתים ופטה מפוררת.",
    servings: 2, preparationTime: 12, difficulty: "Easy", foodType: "Dairy",
    ingredients: [item("מלפפון", "1"), item("עגבנייה", "2"), item("גבינת פטה", "100", "Gram"),
      item("זיתים", "0.5", "Cup"), oil],
    steps: ["פורסים את הירקות ומעבירים לקערה.", "מוסיפים זיתים, מפוררים פטה ומזלפים שמן זית."],
  },
  {
    category: "מרקים", name: "מרק כתום", description: "מרק קטיפתי של בטטה וגזר בצלייה קלה.",
    servings: 4, preparationTime: 40, difficulty: "Easy", foodType: "Pareve", favorite: true,
    ingredients: [item("בטטה", "2"), carrots, onion, oil, water, salt],
    steps: ["קולפים וחותכים את הירקות ומשחימים קלות בשמן.", "מוסיפים מים ומלח ומבשלים עד לריכוך מלא.", "טוחנים בבלנדר מוט עד לקבלת מרקם חלק."],
  },
  {
    category: "מרקים", name: "מרק עדשים", description: "עדשים כתומות עם כמון ובצל זהוב.",
    servings: 4, preparationTime: 35, difficulty: "Easy", foodType: "Pareve",
    ingredients: [item("עדשים כתומות", "1.5", "Cup"), onion, oil, item("כמון", "1", "Teaspoon"), water, salt],
    steps: ["מזהיבים בצל קצוץ בשמן ומוסיפים כמון.", "שוטפים את העדשים, מוסיפים לסיר עם מים ומלח ומבשלים כחצי שעה."],
  },
  {
    category: "מרקים", name: "מרק עוף", description: "מרק צח עם גזר ובצל בבישול איטי.",
    servings: 6, preparationTime: 90, difficulty: "Medium", foodType: "Meat",
    ingredients: [item("שוקי עוף", "4"), carrots, onion, item("מים", "2", "Liter"), salt],
    steps: ["מרתיחים את העוף במים ומסירים את הקצף.", "מוסיפים ירקות קלופים ומלח ומבשלים בעדינות עד שהעוף מגיע ל־74 מעלות במרכזו."],
  },
  {
    category: "מנות עיקריות", name: "עוף בתנור", description: "שוקיים שחומות עם תפוחי אדמה ופפריקה.",
    servings: 4, preparationTime: 75, difficulty: "Medium", foodType: "Meat", favorite: true,
    ingredients: [item("שוקי עוף", "8"), item("תפוח אדמה", "4"), oil, item("פפריקה", "2", "Teaspoon"), salt],
    steps: ["מחממים תנור ל־200 מעלות וחותכים את תפוחי האדמה לפלחים.", "מתבלים את העוף והפלחים בשמן, פפריקה ומלח.", "אופים כשעה עד שהעוף מגיע ל־74 מעלות במרכזו."],
  },
  {
    category: "מנות עיקריות", name: "קציצות בקר", description: "קציצות ביתיות ברוטב עגבניות.",
    servings: 4, preparationTime: 45, difficulty: "Medium", foodType: "Meat",
    ingredients: [item("בקר טחון", "500", "Gram"), onion, item("ביצים", "1"), item("עגבניות מרוסקות", "400", "Gram"), salt],
    steps: ["מערבבים בשר עם בצל מגורר, ביצה ומלח ויוצרים כדורים.", "מרתיחים את העגבניות ומוסיפים את הקציצות.", "מבשלים מכוסה עד שמרכז הקציצות מגיע ל־71 מעלות."],
  },
  {
    category: "מנות עיקריות", name: "פסטה ברוטב שמנת", description: "פסטה קצרה עם שמנת ופרמזן.",
    servings: 3, preparationTime: 20, difficulty: "Easy", foodType: "Dairy",
    ingredients: [item("פסטה", "300", "Gram"), item("שמנת", "250", "Milliliter"),
      item("פרמזן", "50", "Gram"), item("מים", null, "AsNeeded"), salt],
    steps: ["מבשלים את הפסטה במים מומלחים לפי הוראות האריזה ומסננים.", "מחממים שמנת עם פרמזן מגורר ומערבבים עם הפסטה."],
  },
  {
    category: "קינוחים", name: "קרפ שוקולד", description: "קרפים דקיקים במילוי שוקולד חם.",
    servings: 4, preparationTime: 25, difficulty: "Medium", foodType: "Dairy", favorite: true,
    ingredients: [item("קמח", "125", "Gram"), eggs, item("חלב", "250", "Milliliter"),
      item("חמאה", "20", "Gram"), item("שוקולד", "100", "Gram")],
    steps: ["טורפים קמח, ביצים וחלב לבלילה חלקה.", "משמנים מחבת בחמאה ומטגנים שכבה דקה משני הצדדים.", "ממיסים את השוקולד, מורחים ומקפלים."],
  },
  {
    category: "קינוחים", name: "קרואסון חמאה", description: "מאפה בוקר מבצק שמרים עלים מוכן.",
    servings: 8, preparationTime: 90, difficulty: "Medium", foodType: "Dairy",
    ingredients: [item("בצק שמרים עלים על בסיס חמאה", "500", "Gram"), item("ביצים", "1"), item("חלב", "30", "Milliliter")],
    steps: ["חותכים את הבצק לשמונה משולשים ומגלגלים מהבסיס לקצה.", "מתפיחים לפי הוראות האריזה ומברישים בביצה טרופה עם חלב.", "אופים ב־190 מעלות כ־20 דקות עד להזהבה."],
  },
  {
    category: "קינוחים", name: "עוגת תפוזים", description: "עוגה בחושה ורכה עם מיץ תפוזים סחוט.",
    servings: 10, preparationTime: 55, difficulty: "Easy", foodType: "Pareve",
    ingredients: [item("קמח", "200", "Gram"), eggs, item("מיץ תפוזים", "0.75", "Cup"),
      item("סוכר", "0.75", "Cup"), item("שמן", "0.5", "Cup"), item("אבקת אפייה", "2", "Teaspoon")],
    steps: ["מחממים תנור ל־175 מעלות וטורפים ביצים וסוכר.", "מוסיפים שמן ומיץ ומקפלים פנימה קמח ואבקת אפייה.", "יוצקים לתבנית ואופים כ־40 דקות עד שקיסם יוצא נקי."],
  },
];

export const menus = [
  { name: "קניות לשבת", recipes: ["סלט ישראלי", "מרק עוף", "עוף בתנור", "עוגת תפוזים"], bought: "מלח" },
  { name: "ארוחת בוקר משפחתית", recipes: ["סלט יווני", "קרפ שוקולד", "קרואסון חמאה"], bought: "חלב" },
];
