// "Type a meal" quick entry: one typed line -> matched foods with
// estimated portions. Local parsing + the food database only, no
// external AI. Examples:
//   "boiled eggs, cantaloupe, strawberries"
//   "Chipotle bowl: white rice, black beans, barbacoa, lettuce, cheese, salsa"
//   "2 McDoubles, large fries, medium milkshake"
//   "200g chicken breast, 1 cup rice, 2 scoops whey"
// Everything produced here is an estimate the user previews and can
// edit before it lands in the meal.
// Local copies of the search helpers (lib/foods.js imports JSON, which
// plain Node tests can't load); keep behavior aligned with foods.js.
function matchesQuery(name, query) {
  const hay = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const hayTokens = hay.split(" ");
  // Token match tolerates plurals: "strawberry" matches "strawberries"
  // via shared stem prefix.
  return String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    .every((t) => hay.includes(t) || hayTokens.some((h) => h.startsWith(t.slice(0, Math.max(4, t.length - 2)))));
}
function rankFoods(list, query) {
  const q = norm(query);
  const score = (f) => {
    const name = norm(f.name); let s = 0;
    if (name.startsWith(q)) s += 100;
    if (f.curated || f.micros || f.minG) s += 70;
    if (f.brand || f.kind === "branded") s -= 45;
    return s - Math.min(40, name.length / 3);
  };
  return [...list].sort((a, b) => score(b) - score(a));
}

const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, half: 0.5 };
const SIZES = ["small", "medium", "large", "extra large"];
// Explicit measure -> grams multiplier (cup handled per-food below).
const MEASURES = { g: 1, gram: 1, grams: 1, oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6, pound: 453.6, pounds: 453.6, tbsp: 15, tablespoon: 15, tablespoons: 15, tsp: 5, teaspoon: 5, teaspoons: 5, ml: 1 };

const norm = (s) => String(s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9./ ]+/g, " ").replace(/\s+/g, " ").trim();
const singular = (w) => (w.length > 3 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("es") && !w.endsWith("ss") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

// Phrase aliases -> food id, checked before generic search. Context
// (chipotle/mcdonald in the line) picks the restaurant version.
function aliasId(phrase, ctx) {
  const p = ` ${phrase} `;
  const has = (...ws) => ws.some((w) => p.includes(` ${w} `) || p.includes(` ${w}s `));
  if (has("mcdouble")) return "mcd_mcdouble";
  if (has("big mac")) return "mcd_big_mac";
  if (has("mcchicken")) return "mcd_mcchicken";
  if (has("mcnugget", "nugget", "chicken nugget")) return "mcd_nugget";
  if (has("milkshake", "shake")) return `mcd_shake_${ctx.size || "medium"}`;
  if (has("fries", "french fries", "french fry")) return `mcd_fries_${ctx.size || "medium"}`;
  if (has("cheeseburger")) return "mcd_cheeseburger";
  if (has("hamburger", "burger")) return "mcd_hamburger";
  if (ctx.chipotle || has("barbacoa", "sofritas", "carnitas", "queso", "guacamole", "guac")) {
    if (has("white rice", "cilantro rice", "rice") && !has("brown")) return "chipotle_white_rice";
    if (has("brown rice")) return "chipotle_brown_rice";
    if (has("black bean")) return "chipotle_black_beans";
    if (has("pinto bean")) return "chipotle_pinto_beans";
    if (has("barbacoa")) return "chipotle_barbacoa";
    if (has("sofritas")) return "chipotle_sofritas";
    if (has("carnitas")) return "chipotle_carnitas";
    if (has("steak")) return "chipotle_steak";
    if (has("chicken")) return "chipotle_chicken";
    if (has("guacamole", "guac")) return "chipotle_guacamole";
    if (has("queso")) return "chipotle_queso";
    if (has("sour cream")) return "chipotle_sour_cream";
    if (has("cheese")) return "chipotle_cheese";
    if (has("lettuce")) return "chipotle_lettuce";
    if (has("corn salsa", "corn")) return "chipotle_corn_salsa";
    if (has("salsa", "tomato salsa", "pico")) return "chipotle_tomato_salsa";
    if (has("fajita", "veggie", "pepper")) return "chipotle_fajita_veggies";
    if (has("tortilla", "burrito")) return "chipotle_tortilla";
  }
  if (has("pepperoni pizza", "pizza") && has("pepperoni")) return "pepperoni_pizza_slice";
  if (has("cheese pizza", "pizza")) return "cheese_pizza_slice";
  if (has("boiled egg", "hard boiled egg", "egg") && has("boiled")) return "egg_boiled";
  if (has("egg white")) return "egg_white";
  if (has("scrambled egg")) return "egg_scrambled";
  if (has("fried egg")) return "egg_fried";
  if (has("egg")) return "egg_whole_large";
  if (has("whey", "protein powder", "protein shake")) return "whey_protein_powder";
  if (has("hero tortilla", "hero")) return "hero_flour_tortilla";
  if (has("deli turkey", "turkey slice")) return "deli_turkey_sliced";
  if (has("ground beef")) return "ground_beef_93_cooked";
  if (has("chicken breast")) return "chicken_breast_cooked";
  if (has("basmati")) return "basmati_rice_cooked";
  if (has("white rice", "rice")) return "rice_white_cooked";
  if (has("black bean")) return "black_beans_cooked";
  if (has("greek yogurt", "yogurt")) return "greek_yogurt_nonfat";
  if (has("peanut butter")) return "peanut_butter";
  if (has("honey mustard")) return "honey_mustard";
  if (has("rice krispie treat", "rice crispy treat")) return "rice_krispie_treat";
  if (has("rice krispie", "rice crispy", "rice krispies")) return "rice_krispies_cereal";
  return null;
}

// Sensible default portion when no quantity is typed.
function defaultGrams(food) {
  if (food.serving) return food.serving;
  if (food.softMaxG) return Math.min(food.softMaxG, 200);
  return 100;
}
const CUP_GRAMS = [[/strawberr|blueberr|raspberr/, 144], [/rice|quinoa|pasta|noodle/, 186], [/bean|pea|corn|lentil/, 160], [/melon|cantaloupe|pineapple|mango/, 160], [/oat/, 80], [/cereal/, 40], [/yogurt|cottage|milk/, 240], [/lettuce|spinach|broccoli|vegetable/, 100]];
function cupGrams(food) {
  if (food.unit === "cup" && food.serving) return food.serving;
  const hit = CUP_GRAMS.find(([re]) => re.test(food.name.toLowerCase()));
  return hit ? hit[1] : 150;
}

function matchFood(phrase, foods, ctx) {
  const id = aliasId(phrase, ctx);
  if (id) {
    const hit = foods.find((f) => f.id === id);
    if (hit) return hit;
  }
  // Generic: drop restaurant/size/filler words, then ranked DB search.
  const cleaned = phrase.split(" ")
    .filter((w) => !["chipotle", "mcdonald", "mcdonalds", "bowl", "plate", "some", "of", "the", "with", ...SIZES].includes(w))
    .map(singular).join(" ").trim();
  if (!cleaned) return null;
  const candidates = foods.filter((f) => matchesQuery(f.name, cleaned));
  if (candidates.length) return rankFoods(candidates, cleaned)[0];
  // Partial: longest typed word that matches anything, ranked.
  const words = cleaned.split(" ").filter((w) => w.length > 3).sort((a, b) => b.length - a.length);
  for (const w of words) {
    const c = foods.filter((f) => matchesQuery(f.name, w));
    if (c.length) return rankFoods(c, w)[0];
  }
  return null;
}

function parseSegment(raw, foods, ctx) {
  let text = norm(raw);
  if (!text) return null;
  // Quantity: "2", "1.5", "1/2", "two", "a", leading or after size.
  let qty = null;
  const numMatch = text.match(/^(\d+(?:\.\d+)?(?:\/\d+)?)\s*/);
  if (numMatch) {
    qty = numMatch[1].includes("/") ? numMatch[1].split("/").reduce((a, b) => a / b) : Number(numMatch[1]);
    text = text.slice(numMatch[0].length);
  } else {
    const w = text.split(" ")[0];
    if (w in NUM_WORDS) { qty = NUM_WORDS[w]; text = text.slice(w.length).trim(); }
  }
  // Size word anywhere ("large fries", "fries large", "medium milkshake").
  let size = null;
  for (const s of SIZES) {
    if (text.includes(s)) { size = s === "extra large" ? "large" : s; text = text.replace(s, " ").replace(/\s+/g, " ").trim(); break; }
  }
  // Quantity may follow the size ("large 2 fries" is rare; "2 large" handled above).
  if (qty == null) {
    const w = text.split(" ")[0];
    if (w in NUM_WORDS) { qty = NUM_WORDS[w]; text = text.slice(w.length).trim(); }
  }
  // Explicit measure: "200g chicken", "6 oz steak", "1 cup rice", "2 scoops whey".
  let measure = null;
  const words = text.split(" ");
  const mi = words.findIndex((w) => w in MEASURES || w === "cup" || w === "cups" || w === "scoop" || w === "scoops" || w === "slice" || w === "slices");
  if (mi >= 0 && mi <= 1) {
    measure = singular(words[mi]);
    words.splice(mi, 1);
    text = words.join(" ").replace(/^of /, "").trim();
  }
  const food = matchFood(text, foods, { ...ctx, size });
  if (!food) return { unmatched: raw.trim() };
  let grams;
  if (measure && MEASURES[measure]) grams = (qty ?? 1) * MEASURES[measure];
  else if (measure === "cup") grams = (qty ?? 1) * cupGrams(food);
  else if (measure === "scoop" || measure === "slice") grams = (qty ?? 1) * (food.serving || 30);
  else if (qty != null) grams = qty * defaultGrams(food);
  else {
    // No quantity: one serving, except plural unit foods ("boiled eggs"
    // reads as a couple) and nuggets (a 6-piece).
    const plural = /s$/.test(text.split(" ").pop() || "");
    if (food.id === "mcd_nugget") grams = 6 * food.serving;
    else if (plural && food.unit && food.serving && ["egg", "egg white", "tortilla", "slice"].includes(food.unit)) grams = 2 * food.serving;
    else grams = defaultGrams(food);
  }
  return {
    food, grams: Math.round(grams), qty, size, measure,
    label: raw.trim(), estimated: true,
  };
}

// Returns { title, items, unmatched }. Title is the text before a colon
// ("Chipotle bowl: ...") when present.
export function parseTypedMeal(input, foods) {
  const raw = String(input || "").trim();
  if (!raw) return { title: "", items: [], unmatched: [] };
  let title = "";
  let body = raw;
  const colon = raw.indexOf(":");
  if (colon > 0 && colon < 40) { title = raw.slice(0, colon).trim(); body = raw.slice(colon + 1); }
  const ctx = { chipotle: /chipotle/i.test(raw), mcdonald: /mcdonald/i.test(raw) };
  const segments = body.split(/[,;\n+]|\band\b|\bwith\b/i).map((s) => s.trim()).filter(Boolean);
  const items = [];
  const unmatched = [];
  for (const seg of segments) {
    if (/^(bowl|plate|meal)$/i.test(seg)) continue;
    const parsed = parseSegment(seg, foods, ctx);
    if (!parsed) continue;
    if (parsed.unmatched) unmatched.push(parsed.unmatched);
    else items.push(parsed);
  }
  return { title, items, unmatched };
}

// Does this search text read as a typed meal rather than a single-food
// search? Comma/colon lists, or a leading quantity/measure ("2 slices
// large cheese pizza", "200g chicken breast", "two boiled eggs").
export function looksLikeTypedMeal(input) {
  const t = String(input || "").trim().toLowerCase();
  if (!t) return false;
  if (/[,;:]/.test(t)) return true;
  if (/^(\d+(\.\d+)?(\/\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|a|an)\s+\S/.test(t)) return true;
  return /\b\d+\s*(g|grams?|oz|ounces?|lbs?|cups?|scoops?|slices?)\b/.test(t);
}

export function typedItemMacros(item) {
  const g = Number(item.grams) || 0;
  const p = (item.food.p || 0) * g, c = (item.food.c || 0) * g, f = (item.food.f || 0) * g, fi = (item.food.fi || 0) * g;
  return { p, c, f, fi, kcal: p * 4 + c * 4 + f * 9 };
}
