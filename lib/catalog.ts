import { z } from "zod";
import weddingPages from "@/data/wedding-pages.json";

export const categorySchema = z.object({
  ar: z.string().trim().min(1, "اكتب اسم القسم").max(70),
  he: z.string().trim().max(70).default(""),
  mockup: z.enum(["pen", "gift", "notebook", "sign", "invitation"]).default("gift"),
  visible: z.boolean().default(true),
  order: z.number().int().min(0).max(10000).default(0),
});
export type CategoryInput = z.infer<typeof categorySchema>;
export type CatalogCategory = CategoryInput & { id: string; deleted?: boolean };
export const categories: CatalogCategory[] = [
  { id: "pens", ar: "أقلام مخصصة", he: "עטים ממותגים", mockup: "pen" },
  { id: "gifts", ar: "هدايا شخصية", he: "מתנות אישיות", mockup: "gift" },
  { id: "diaries", ar: "أجندات ودفاتر", he: "יומנים ומחברות", mockup: "notebook" },
  { id: "frames", ar: "براويز وصور", he: "מסגרות ותמונות", mockup: "gift" },
  { id: "mugs", ar: "مجّات وكاسات", he: "ספלים וכוסות", mockup: "gift" },
  { id: "school", ar: "تصاميم المدارس", he: "עיצובים לבתי ספר", mockup: "notebook" },
  { id: "signs", ar: "لافتات وبنرات", he: "שלטים ובאנרים", mockup: "sign" },
  { id: "weddings", ar: "تفاصيل الأعراس", he: "עיצובי חתונה", mockup: "invitation" },
  { id: "videos", ar: "فيديوهات من شغلنا", he: "סרטונים מהעבודה שלנו", mockup: "sign" },
  { id: "invitations", ar: "كتالوج كروت الأعراس", he: "קטלוג הזמנות לחתונה", mockup: "invitation" },
].map((cat, order) => ({ ...cat, mockup: cat.mockup as CategoryInput["mockup"], visible: true, order }));
export const groups = [
  { id: "all", ar: "جميع النماذج", he: "כל הדגמים" },
  { id: "groom", ar: "العريس", he: "חתן" },
  { id: "bride", ar: "العروس", he: "כלה" },
  { id: "shared", ar: "مشترك", he: "משותף" },
] as const;
export type Locale = "ar" | "he";
export type Category = string;
export const photoBackgrounds = [
  { id: "light", ar: "استوديو فاتح" },
  { id: "dark", ar: "استوديو داكن" },
  { id: "cyan", ar: "سماوي ناعم" },
  { id: "rose", ar: "وردي ناعم" },
] as const;
export function categoryTitle(category: CatalogCategory, locale: Locale) { return locale === "he" ? category.he || category.ar : category.ar; }
export function safeImage(value: string) {
  if (!value) return true;
  if (/^\/(images|catalog|api\/media)\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes("..")) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
export const videoChunk = 2 * 1024 * 1024;
export const videoLimit = 40 * 1024 * 1024;
export function videoSource(raw: string) {
  if (/^\/api\/clips\/[a-f0-9-]{36}$/.test(raw)) return {src:raw, embed:false};
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.replace(/^(www|m)\./,"");
    if (host === "youtu.be" || host === "youtube.com") {
      const id = host === "youtu.be" ? url.pathname.slice(1) : url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1];
      if (id && /^[\w-]{11}$/.test(id)) return {src:"https://www.youtube-nocookie.com/embed/"+id,embed:true};
    } else if (/\.mp4$/i.test(url.pathname)) return {src:url.href, embed:false};
  } catch { return null; }
  return null;
}
export const productSchema = z.object({
  titleAr: z.string().trim().min(1, "اكتب اسم المنتج").max(120),
  titleHe: z.string().trim().max(120).default(""),
  descriptionAr: z.string().trim().max(2000).default(""),
  descriptionHe: z.string().trim().max(2000).default(""),
  category: z.string().regex(/^[a-zA-Z0-9-]{1,80}$/, "اختر قسمًا صالحًا"),
  weddingGroup: z.enum(["all", "groom", "bride", "shared"]).default("all"),
  image: z.string().max(2048).refine(safeImage, "استخدم صورة مرفوعة أو رابط HTTPS مباشر").default(""),
  mockup: z.enum(["pen", "gift", "notebook", "sign", "invitation"]).default("pen"),
  demo: z.boolean().default(false),
  visible: z.boolean().default(true),
  gallery: z.array(z.string().min(1).max(2048).refine(safeImage)).max(11).optional(),
  video: z.string().trim().max(2048).refine(v => !v || !!videoSource(v), "اختر فيديو MP4 أو رابط يوتيوب صالح").optional(),
  choices: z.array(z.object({
    ar: z.string().trim().min(1, "اكتب اسم كل منتج أو احذف السطر الفارغ").max(80),
    he: z.string().trim().max(80).default(""),
  })).max(20).refine(rows => new Set(rows.map(row => row.ar.toLowerCase())).size === rows.length,
    "اسم المنتج مكرر. أضف المقاس أو اللون للتمييز.").optional(),
  dimensions: z.string().trim().max(80).optional(),
  background: z.enum(["light", "dark", "cyan", "rose"]).optional(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
}).refine(item => item.category !== "videos" || !!item.video, {message:"أضف فيديو لقسم الفيديوهات"})
.refine(item => !item.gallery?.length || !!item.image, {message:"اختر صورة الغلاف"})
.refine(item => Boolean(item.video || item.image) || item.demo, { message: "ارفع صورة للمنتج أو اختر نموذجًا توضيحيًا", path: ["image"] });
export type ProductInput = z.infer<typeof productSchema>;
export type Product = ProductInput & { id: string; updatedAt: string; deleted?: boolean; code?: string };
export const LOGO = "/images/al-wafaa-logo.jpeg";
export const PHONE = "052-6269162";
export function whatsapp(text = "مرحبًا مطبعة الوفاء، عندي استفسار عن التصميم والطباعة.") {
  return `https://wa.me/972526269162?text=${encodeURIComponent(text)}`;
}
export function titleOf(item: Product, locale: Locale) { return locale === "he" ? item.titleHe || item.titleAr : item.titleAr; }
export function descriptionOf(item: Product, locale: Locale) { return locale === "he" ? item.descriptionHe || item.descriptionAr : item.descriptionAr; }

const examples: [Category, string, string, ProductInput["mockup"]][] = [
  ["pens", "قلم باسمك", "עט עם השם שלך", "pen"],
  ["pens", "قلم بهوية مشروعك", "עט עם מיתוג העסק", "pen"],
  ["pens", "أقلام تخرّج", "עטים לסיום לימודים", "pen"],
  ["gifts", "بوكس هدية مخصص", "מארז מתנה אישי", "gift"],
  ["school", "دفتر باسم الطالب", "מחברת עם שם התלמיד", "notebook"],
  ["signs", "لافتة بهوية مشروعك", "שלט עם מיתוג העסק", "sign"],
  ["weddings", "بطاقة ترحيب بالضيوف", "כרטיס ברכה לאורחים", "invitation"],
];

const productPhotos: Product[] = [
  ["diary-black", "أجندة 2027 سوداء", "יומן 2027 שחור", "دفتر أنيق مع غلاف أسود ولمسات فضية؛ متاح للتخصيص بالاسم أو الشعار.", "יומן אלגנטי בכריכה שחורה עם נגיעות כסף; ניתן להתאמה אישית עם שם או לוגו.", "diaries", "IMG_8283.jpeg"],
  ["diary-brown-logo", "أجندة جلد بني بطباعة شعار", "יומן עור חום עם הדפסת לוגו", "غلاف جلدي بني مع طباعة مخصصة؛ مناسب للهدايا والشركات.", "כריכת עור חומה עם הדפסה אישית; מתאים למתנות ולעסקים.", "diaries", "IMG_8286.jpeg"],
  ["diary-turquoise", "أجندة فيروزي بإغلاق", "יומן טורקיז עם סגירה", "أجندة بلون فيروزي مع ربطة إغلاق أنيقة.", "יומן טורקיז עם רצועת סגירה אלגנטית.", "diaries", "IMG_8287.jpeg"],
  ["diary-grey-map", "أجندة رمادية بخريطة", "יומן אפור עם מפת עולם", "غلاف رمادي مميز بخريطة وتفاصيل خياطة.", "כריכה אפורה מיוחדת עם מפת עולם ותפרים.", "diaries", "IMG_8288.jpeg"],
  ["diary-brown-2027", "أجندة 2027 بنية", "יומן 2027 חום", "أجندة بنية كلاسيكية قابلة للطباعة باسمك أو شعارك.", "יומן חום קלאסי שניתן להדפיס עליו שם או לוגו.", "diaries", "IMG_8289.jpeg"],
  ["diary-black-gold", "أجندة 2027 سوداء وذهبية", "יומן 2027 שחור וזהב", "غلاف أسود فاخر بإطار ذهبي ولمسة احتفالية.", "כריכה שחורה יוקרתית עם מסגרת זהב ומראה חגיגי.", "diaries", "IMG_8290.jpeg"],
  ["frame-rustic", "برواز خشبي ريفي", "מסגרת עץ כפרית", "برواز بلون خشبي فاتح؛ المقاس يُؤكّد عند الطلب.", "מסגרת בגוון עץ בהיר; המידה מאושרת בעת ההזמנה.", "frames", "IMG_8317.jpeg"],
  ["frame-rustic-small", "برواز ريفي للصورة", "מסגרת כפרית לתמונה", "برواز فاتح مناسب للصور الشخصية والهدايا.", "מסגרת בהירה המתאימה לתמונות אישיות ולמתנות.", "frames", "IMG_8318.jpeg"],
  ["frame-black-13x18", "برواز أسود 13×18 سم", "מסגרת שחורה 13×18 ס״מ", "برواز أسود كلاسيكي بمقاس 13×18 سم (5×7 إنش).", "מסגרת שחורה קלאסית במידה 13×18 ס״מ (5×7 אינץ׳).", "frames", "IMG_8319.jpeg"],
  ["gift-heart-frame", "ستاند صورة قلب", "מעמד תמונה לב", "ستاند معدني بشكل قلب لصورة عزيزة أو هدية مناسبة.", "מעמד מתכת בצורת לב לתמונה אהובה או למתנה לאירוע.", "gifts", "IMG_8320.jpeg"],
  ["gift-leaf-frame", "ستاند صورة بتصميم ورقة", "מעמד תמונה בעיצוב עלה", "حامل صورة ديكوري بتفصيل ورقة؛ مناسب للبيت والهدايا.", "מעמד דקורטיבי לתמונה בעיצוב עלה; מתאים לבית ולמתנה.", "gifts", "IMG_8321.jpeg"],
  ["gift-lantern", "فانوس صور مخصص", "עששית תמונות אישית", "فانوس أبيض مع أربع مساحات لصورك أو تصميمك.", "עששית לבנה עם ארבעה אזורים לתמונות או לעיצוב שלכם.", "gifts", "IMG_8322.jpeg"],
  ["gift-lantern-angle", "فانوس صور – عرض جانبي", "עששית תמונות – מבט צד", "نموذج آخر للفانوس المخصص؛ نطبع عليه الصور أو الشعار حسب الطلب.", "דגם נוסף של העששית האישית; מדפיסים תמונות או לוגו לפי הזמנה.", "gifts", "IMG_8323.jpeg"],
  ["gift-wood-display", "ستاند خشبي مع ديكور", "מעמד עץ עם קישוט", "إطار خشبي ديكوري لصورة مع تفصيل مظلة وشخصية صغيرة.", "מסגרת עץ דקורטיבית לתמונה עם מטרייה ודמות קטנה.", "gifts", "IMG_8324.jpeg"],
  ["gift-wood-rose", "ستاند خشبي مع وردة", "מעמד עץ עם ורד", "إطار خشبي هدية مع وردة معلّقة ومساحة لصورتك.", "מסגרת עץ למתנה עם ורד תלוי ומקום לתמונה שלכם.", "gifts", "IMG_8325.jpeg"],
  ["frame-ornate-black", "برواز مزخرف أسود وفضي", "מסגרת מעוטרת שחור וכסף", "برواز مزخرف فاخر بخلفية حمراء؛ المقاسات حسب التوفر.", "מסגרת מעוטרת יוקרתית עם רקע אדום; מידות לפי מלאי.", "frames", "IMG_8326.jpeg"],
  ["frame-ornate-white", "برواز مزخرف أبيض وذهبي", "מסגרת מעוטרת לבן וזהב", "برواز أبيض وذهبي فاخر؛ المقاسات حسب التوفر.", "מסגרת לבנה וזהובה יוקרתית; מידות לפי מלאי.", "frames", "IMG_8327.jpeg"],
  ["frame-ornate-white-tall", "برواز أبيض وذهبي كبير", "מסגרת לבן וזהב גדולה", "برواز مزخرف كبير بتصميم عمودي أنيق.", "מסגרת מעוטרת גדולה בעיצוב אנכי אלגנטי.", "frames", "IMG_8328.jpeg"],
  ["frame-ornate-black-gold", "برواز مزخرف أسود وذهبي", "מסגרת מעוטרת שחור וזהב", "برواز أسود وذهبي فاخر للصور والشهادات.", "מסגרת שחורה וזהובה יוקרתית לתמונות ולתעודות.", "frames", "IMG_8329.jpeg"],
  ["frame-white-a4", "برواز أبيض A4", "מסגרת לבנה A4", "برواز أبيض كلاسيكي بقياس A4.", "מסגרת לבנה קלאסית במידה A4.", "frames", "IMG_8330.jpeg"],
  ["frame-wood-40x50", "برواز خشبي 40×50 سم", "מסגרת עץ 40×50 ס״מ", "برواز خشبي فاتح بمقاس 40×50 سم (16×20 إنش).", "מסגרת עץ בהירה במידה 40×50 ס״מ (16×20 אינץ׳).", "frames", "IMG_8331.jpeg"],
  ["frame-dark-50x70", "برواز داكن 50×70 سم", "מסגרת כהה 50×70 ס״מ", "برواز داكن كبير بمقاس 50×70 سم (20×28 إنش).", "מסגרת כהה גדולה במידה 50×70 ס״מ (20×28 אינץ׳).", "frames", "IMG_8343.jpeg"],
  ["mug-ramadan-glass", "كاسة زجاج برمضان", "כוס זכוכית לרמדאן", "كاسة زجاج شفافة برسمة هلال وفانوس؛ قابلة للتخصيص.", "כוס זכוכית שקופה עם סהר ופנס; ניתנת להתאמה אישית.", "mugs", "IMG_8344.jpeg"],
  ["mug-photo", "مج بصورة مخصصة", "ספל עם תמונה אישית", "مج خزفي للطباعة بصورتك أو ذكرى مميزة.", "ספל קרמי להדפסה עם תמונה או זיכרון מיוחד.", "mugs", "IMG_8345.jpeg"],
  ["mug-colorful", "مج ألوان مبهجة", "ספל צבעוני", "مج خزفي ملون للتصاميم والأسماء.", "ספל קרמי צבעוני לעיצובים ולשמות.", "mugs", "IMG_8346.jpeg"],
  ["mug-pink-heart", "مج وردي بقلوب", "ספל ורוד עם לבבות", "مج وردي لطيف بتصميم قلوب.", "ספל ורוד ועדין בעיצוב לבבות.", "mugs", "IMG_8347.jpeg"],
  ["glass-cherry", "كاسة زجاج برسمة كرز", "כוס זכוכית עם דובדבן", "كاسة زجاج مزدوجة بطبعة كرز مرحة.", "כוס זכוכית כפולה עם הדפס דובדבנים.", "mugs", "IMG_8348.jpeg"],
  ["mug-pink-bowl", "كوب وردي مميز", "ספל ורוד מיוחד", "كوب وردي واسع بتصميم مرح.", "ספל ורוד רחב בעיצוב שמח.", "mugs", "IMG_8349.jpeg"],
].map(([id, titleAr, titleHe, descriptionAr, descriptionHe, category, filename]) => ({
  id, titleAr, titleHe, descriptionAr, descriptionHe,
  category: category as Category, weddingGroup: "all" as const,
  image: `/images/catalog/${category}/${filename}`,
  mockup: category === "diaries" ? "notebook" as const : "gift" as const,
  // Unretouched source photos remain editable drafts until the owner publishes them.
  demo: false, visible: false, updatedAt: "2026-11-20T00:00:00.000Z",
}));

export const seedProducts: Product[] = [
  ...productPhotos,
  ...examples.map(([category, titleAr, titleHe, mockup], index) => ({
    id: `demo-${index + 1}`, titleAr, titleHe, category, mockup,
    descriptionAr: "نموذج توضيحي للفكرة، وليس صورة منتج جاهز. نخصص الاسم والألوان والتفاصيل حسب طلبك؛ تواصل معنا لتأكيد الخامات والتوفر.",
    descriptionHe: "הדמיה להמחשת הרעיון, לא צילום מוצר מוכן. השם והצבעים ניתנים להתאמה; פנו אלינו לאישור החומרים והזמינות.",
    image: "", weddingGroup: "all" as const, demo: true, visible: true, updatedAt: "2026-09-01T00:00:00.000Z",
  })),
  ...weddingPages.map(page => ({
    id: `wedding-${page.page}`, code: `MODEL ${page.code}`,
    titleAr: page.titleAr, titleHe: page.titleHe,
    category: "invitations" as const, weddingGroup: page.group as ProductInput["weddingGroup"],
    descriptionAr: "من كتالوج المطبعة الأصلي. الصفحة قد تتضمن وجهَي البطاقة أو أكثر من نموذج. الأسماء والمواعيد توضيحية؛ أي أسعار مطبوعة قديمة وتُؤكّد عند الطلب.",
    descriptionHe: "מתוך הקטלוג המקורי. עמוד עשוי לכלול שני צדדים או כמה דגמים. שמות ותאריכים להמחשה; מחירים מודפסים ישנים ויש לאשרם בעת ההזמנה.",
    image: `/catalog/weddings/page-${String(page.page).padStart(2,"0")}.jpg`,
    mockup: "invitation" as const, demo: false, visible: true, updatedAt: "2026-09-03T00:00:00.000Z",
  })),
];
