// Pure helpers for the food log. Logged items carry their own name and
// macros-per-gram, so later edits to a meal or the food data never change history.

export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function shiftKey(key, days) {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

export function formatKey(key, today = dateKey()) {
  if (key === today) return "Today";
  if (key === shiftKey(today, -1)) return "Yesterday";
  if (key === shiftKey(today, 1)) return "Tomorrow";
  return parseKey(key).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const nonNeg = (v) => Math.max(0, Number(v) || 0);

export const MICRO_KEYS = ["na", "k", "ca", "fe", "vc", "vd"];

export function makeItem(food, grams) {
  const item = {
    id: newId("item"),
    foodId: String(food.id ?? ""),
    name: food.name || "Food",
    grams: Math.round(nonNeg(grams) * 10) / 10,
    p: nonNeg(food.p),
    c: nonNeg(food.c),
    f: nonNeg(food.f),
    fi: nonNeg(food.fi),
  };
  // Per-gram micronutrients ride along when the food data has them.
  if (food.micros) item.micros = Object.fromEntries(MICRO_KEYS.map((k) => [k, nonNeg(food.micros[k])]));
  return item;
}

// Turns a solved meal into log items; null if it has no trustworthy solution.
export function itemsFromMeal(meal, result, foodLookup) {
  if (!result || result.error) return null;
  const items = [];
  // Solver returns whichever foods were selected (any subset of slots);
  // an inexact closest-fit still logs -- the grams are the plan.
  const solved = result.foods || ["protein", "carb", "fat"].map((role) => ({
    foodId: meal[`${role}Food`],
    grams: result[`${role}FoodGrams`],
  }));
  for (const { foodId, grams, extraIndex } of solved) {
    // Whole grams: nobody weighs 123.5g of oats. Branded/barcode extras
    // aren't in the lookup -- their label macros ride on the meal itself.
    const ex = extraIndex != null ? (meal.extras || [])[extraIndex] : null;
    const food = foodLookup[foodId] ||
      (ex?.p != null ? { id: ex.food, name: ex.name || "Food", p: ex.p, c: ex.c, f: ex.f, fi: ex.fi, micros: ex.micros } : null);
    if (grams >= 0.5 && food) items.push(makeItem(food, Math.round(grams)));
  }
  for (const e of meal.extras || []) {
    if (!e.locked) continue; // scalable extras already in solver foods
    const local = foodLookup[e.food];
    const food =
      e.p != null
        ? { id: e.food, name: e.name || local?.name || "Food", p: e.p, c: e.c, f: e.f, fi: e.fi, micros: e.micros || local?.micros }
        : local;
    if (food && Number(e.grams) > 0) items.push(makeItem(food, e.grams));
  }
  return items.length ? items : null;
}

export function sumItems(items) {
  const t = { p: 0, c: 0, f: 0, fi: 0 };
  const micros = Object.fromEntries(MICRO_KEYS.map((k) => [k, 0]));
  let hasMicros = false;
  for (const i of items || []) {
    if (!i || typeof i !== "object") continue;
    const g = nonNeg(i.grams);
    t.p += nonNeg(i.p) * g;
    t.c += nonNeg(i.c) * g;
    t.f += nonNeg(i.f) * g;
    t.fi += nonNeg(i.fi) * g;
    if (i.micros) {
      hasMicros = true;
      for (const k of MICRO_KEYS) micros[k] += nonNeg(i.micros[k]) * g;
    }
  }
  return { ...t, kcal: t.p * 4 + t.c * 4 + t.f * 9, micros: hasMicros ? micros : null };
}

// Undo snapshots capture the exact prior state of one entry slot:
// beforeEntry is the entry that was there, or null when there was none
// (an untouched plan preview). Undoing an edit to a preview must delete
// the materialized entry again -- restoring the preview as a saved entry
// would log a meal nobody ate and inflate the day's totals.
export function undoSnapshot(date, entryId, beforeEntry, planSkipped, label) {
  return { date, entryId, beforeEntry: beforeEntry || null, planSkipped: planSkipped || {}, label };
}

export function applyUndoToDay(day, snapshot) {
  const entries = { ...(day?.entries || {}) };
  if (snapshot.beforeEntry) entries[snapshot.entryId] = snapshot.beforeEntry;
  else delete entries[snapshot.entryId];
  return { ...(day || { date: snapshot.date }), entries, planSkipped: snapshot.planSkipped || {} };
}

// Tolerates older/malformed day docs: entries without an items array or a
// timestamp still list (last) instead of crashing the whole log.
export const dayEntries = (day) =>
  Object.values(day?.entries || {})
    .filter((e) => e && typeof e === "object" && Array.isArray(e.items))
    .sort((a, b) => (Number(a.loggedAt) || 0) - (Number(b.loggedAt) || 0));

export const dayTotals = (day) => sumItems(dayEntries(day).flatMap((e) => e.items));
