import { examples, item, type Example } from "./demoData.js";

function base(name: string) {
  const source = examples.find(row => row.name === name);
  if (!source) throw new Error("Missing demo recipe");
  const { favorite, ...recipe } = source;
  return recipe;
}

const quinoa = base("סלט קינואה");
const soup = base("מרק כתום");
const chicken = base("עוף בתנור");
const beef = base("קציצות בקר");
const pasta = base("פסטה ברוטב שמנת");
const sugar = (grams: string) => item("סוכר", grams, "Gram");
const flour = (grams: string) => item("קמח מנופה", grams, "Gram");
const eggs = (count: string) => item("ביצים", count);
const vanilla = item("תמצית וניל בכשרות מתאימה", "1", "Teaspoon");
const baking = item("אבקת אפייה פרווה בכשרות", "10", "Gram");

export const samples: Example[] = [
  {
    ...quinoa, name: "סלט קינואה וירקות", ingredients: [...quinoa.ingredients, item("עגבנייה", "2")],
    steps: ["שוטפים את הנענע ובודקים שאין חרקים. קוצצים את העגבניות.", ...quinoa.steps,
      "מקפלים פנימה את העגבניות ומגישים."],
  },
  {
    category: "סלטים", name: "סלט כרוב ברוטב לימון", description: "כרוב פריך עם גזר ורוטב לימוני עדין.",
    servings: 4, preparationTime: 20, difficulty: "Easy", foodType: "Pareve",
    ingredients: [item("כרוב לבן", "500", "Gram"), item("גזר", "1"), item("מיץ לימון", "3", "Tablespoon"),
      item("שמן זית", "2", "Tablespoon"), item("מלח", "0.5", "Teaspoon")],
    steps: ["מפרידים את העלים, שוטפים ובודקים שאין חרקים. פורסים דק ומגררים את הגזר.",
      "טורפים לימון, שמן ומלח ומעסים לתוך הכרוב. מוסיפים את הגזר וממתינים עשר דקות."],
  },
  {
    ...soup, name: "מרק ירקות כתום",
    steps: [soup.steps[0], "מוסיפים מים ומלח, מרתיחים ומבשלים מכוסה כ־25 דקות עד לריכוך.",
      "מסירים מהאש וטוחנים בזהירות בבלנדר מוט."],
  },
  {
    ...chicken, name: "עוף בתנור עם תפוחי אדמה",
    description: "שוקי עוף בכשרות מתאימה עם פלחי תפוחי אדמה זהובים ופפריקה.",
  },
  {
    ...beef, name: "קציצות בקר ברוטב עגבניות",
    description: "בקר טחון כשר ועגבניות מרוסקות בכשרות פרווה.",
    steps: [...beef.steps.slice(0, 2), "מבשלים מכוסה על אש נמוכה כ־25 דקות ועד שמרכז הקציצות מגיע ל־71 מעלות."],
  },
  {
    ...pasta, name: "פסטה ברוטב שמנת ופטריות", preparationTime: 30,
    description: "פסטה עם פטריות, שמנת ופרמזן בכשרות חלבית.",
    ingredients: [...pasta.ingredients, item("פטריות שמפיניון", "250", "Gram"), item("חמאה", "20", "Gram")],
    steps: [pasta.steps[0], "פורסים את הפטריות ומטגנים בחמאה כשבע דקות עד להשחמה.",
      "מוסיפים שמנת ומבשלים שלוש דקות על אש נמוכה. מערבבים פנימה פרמזן מגורר ופסטה."],
  },
  {
    category: "מאפים", name: "פשטידת גבינות", description: "פשטידה רכה עם קוטג׳ וגבינה צהובה בכשרות חלבית.",
    servings: 6, preparationTime: 55, difficulty: "Easy", foodType: "Dairy",
    ingredients: [item("קוטג׳", "500", "Gram"), item("גבינה צהובה מגוררת", "150", "Gram"),
      eggs("3"), flour("80"), item("אבקת אפייה", "1", "Teaspoon")],
    steps: ["מחממים תנור ל־180 מעלות ומרפדים תבנית בקוטר 22 ס״מ בנייר אפייה.",
      "טורפים ביצים וגבינות, מקפלים פנימה קמח ואבקת אפייה ויוצקים לתבנית.",
      "אופים כ־35 דקות עד שהמרכז יציב והחלק העליון זהוב. ממתינים עשר דקות לפני החיתוך."],
  },
  {
    category: "מאפים", name: "חלה ביתית", description: "חלה קלועה ורכה לשבת, ללא חלב.",
    servings: 10, preparationTime: 180, difficulty: "Medium", foodType: "Pareve",
    ingredients: [flour("500"), item("שמרים יבשים בכשרות פרווה", "7", "Gram"), sugar("50"),
      item("מים פושרים", "250", "Milliliter"), item("שמן קנולה", "60", "Milliliter"),
      item("מלח", "9", "Gram"), eggs("2")],
    steps: ["מערבבים קמח, שמרים וסוכר. מוסיפים מים, שמן וביצה אחת, מוסיפים מלח ולשים עשר דקות.",
      "מכסים ומתפיחים כשעה וחצי עד להכפלת הנפח. מחלקים לשלושה חלקים, מגלגלים לרצועות וקולעים.",
      "מניחים על נייר אפייה, מכסים ומתפיחים עוד כ־40 דקות. מחממים תנור ל־180 מעלות.",
      "מברישים בביצה השנייה הטרופה ואופים כ־30 דקות עד להזהבה עמוקה. מצננים על רשת."],
  },
  {
    category: "קינוחים", name: "עוגת שוקולד פרווה", description: "עוגת קקאו עסיסית עם שוקולד מריר בכשרות פרווה.",
    servings: 12, preparationTime: 50, difficulty: "Easy", foodType: "Pareve",
    ingredients: [flour("180"), sugar("160"), item("קקאו בכשרות פרווה", "40", "Gram"), baking, eggs("2"),
      item("שמן קנולה", "100", "Milliliter"), item("מים חמים", "200", "Milliliter"),
      item("שוקולד מריר פרווה", "100", "Gram")],
    steps: ["מחממים תנור ל־175 מעלות ומרפדים תבנית בקוטר 22 ס״מ בנייר אפייה.",
      "ממיסים שוקולד קצוץ במים החמים ומצננים לפושר. טורפים ביצים, סוכר ושמן ומוסיפים את השוקולד.",
      "מנפים פנימה קמח, קקאו ואבקת אפייה, מערבבים רק עד לאיחוד ויוצקים לתבנית.",
      "אופים כ־35 דקות עד שקיסם יוצא עם פירורים לחים."],
  },
  {
    category: "קינוחים", name: "עוגת גבינה אפויה", description: "עוגת וניל וגבינה ללא תחתית עם מוצרי חלב בכשרות מתאימה.",
    servings: 10, preparationTime: 360, difficulty: "Medium", foodType: "Dairy",
    ingredients: [item("גבינה לבנה תשעה אחוזים", "750", "Gram"), item("שמנת חמוצה", "200", "Gram"),
      eggs("4"), sugar("150"), item("קורנפלור", "45", "Gram"), vanilla],
    steps: ["מחממים תנור ל־160 מעלות ומרפדים תבנית בקוטר 22 ס״מ בנייר אפייה.",
      "מערבבים גבינה, שמנת, סוכר, וניל וקורנפלור עד שאין גושים. מוסיפים ביצה אחר ביצה ומערבבים בעדינות.",
      "יוצקים לתבנית ואופים כשעה עד שהשוליים יציבים והמרכז רוטט מעט ומגיע ל־71 מעלות.",
      "מצננים כשעה ומקררים לפחות ארבע שעות לפני הפריסה."],
  },
];
