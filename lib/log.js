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
  if (food.unit) item.unit = food.unit;
  if (food.estimated) item.estimated = true;
  if (food.serving) item.serving = food.serving;
  if (food.servingSizeG) item.servingSizeG = food.servingSizeG;
  if (Array.isArray(food.sizes)) item.sizes = food.sizes;
  if (food.micros) item.micros = Object.fromEntries(MICRO_KEYS.map((k) => [k, nonNeg(food.micros[k])]));
  return item;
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

// Undo snapshots capture the exact prior state of the entry slots an
// action touched: beforeEntry/beforeEntries hold what was there, or null
// when the slot was empty. Undo restores exactly that -- nothing more.
export function undoSnapshot(date, entryId, beforeEntry, label) {
  return { date, entryId, beforeEntry: beforeEntry || null, label };
}

export function applyUndoToDay(day, snapshot) {
  const entries = { ...(day?.entries || {}) };
  if (snapshot.beforeEntries) {
    for (const [id, before] of Object.entries(snapshot.beforeEntries)) {
      if (before) entries[id] = before;
      else delete entries[id];
    }
  } else if (snapshot.beforeEntry) entries[snapshot.entryId] = snapshot.beforeEntry;
  else delete entries[snapshot.entryId];
  return { ...(day || { date: snapshot.date }), entries };
}

// Same idea for an action that touches several entries at once (copying
// meals, Calculate day): beforeEntries maps each touched entry id to the
// entry that was there, or null when the slot was empty. `days` (optional)
// maps every touched date to its own { beforeEntries } so a multi-day
// copy undoes in one tap.
export function undoSnapshotMulti(date, beforeEntries, label, message, days) {
  return { date, beforeEntries: beforeEntries || {}, label, message, ...(days ? { days } : {}) };
}

// Tolerates older/malformed day docs: entries without an items array or a
// timestamp still list (last) instead of crashing the whole log.
export const dayEntries = (day) =>
  Object.values(day?.entries || {})
    .filter((e) => e && typeof e === "object" && Array.isArray(e.items))
    .sort((a, b) => (Number(a.loggedAt) || 0) - (Number(b.loggedAt) || 0));

export const dayTotals = (day) => sumItems(dayEntries(day).flatMap((e) => e.items));

// What "Copy meals" can offer, grouped the way the Food Log shows that
// day: one option per meal slot that has logged foods, plus any other
// entries (snacks, meals whose slot was removed) as their own options.
// Copying lands each option back in the same meal slot.
export function mealCopyOptions(day, meals) {
  const entries = dayEntries(day);
  const claimed = new Set();
  const options = [];
  for (const meal of meals || []) {
    const entry = entries.find((e) => e.mealId === meal.id && !claimed.has(e.id)) || null;
    if (!entry) continue;
    claimed.add(entry.id);
    if (entry.items.length)
      options.push({ key: meal.id, mealId: meal.id, name: meal.name, time: meal.time, items: entry.items });
  }
  for (const e of entries) {
    if (claimed.has(e.id) || !e.items.length) continue;
    options.push({ key: `entry:${e.id}`, mealId: null, name: e.name || "Meal", time: null, items: e.items });
  }
  return options;
}

// Fresh item ids for copied foods, so editing the copy never aliases the
// day it came from. Foods and grams carry over exactly.
export const copyItems = (items) => (items || []).map((i) => ({ ...i, id: newId("item") }));

// --- Calculate day -------------------------------------------------------
// A day is just the meals and foods logged on it. Calculate day solves
// gram amounts for the foods ALREADY on that day and nothing else: it
// never adds a meal or a food. Meal slots (name/time/order/share) are
// only the daily layout; foods belong to days.
//
// Builds solver input from one day's entries: one synthetic meal per
// entry that has foods, each logged item a scalable extra (quick-add
// bare-macro items stay locked -- there is no food to scale). Only
// meals with foods take part, and their shares renormalize to 100, so
// an empty meal slot never absorbs part of the day's targets.
export function daySolverInput(day, meals, foodLookup = {}) {
  const entries = dayEntries(day).filter((e) => e.items.length);
  const claimed = new Set();
  const parts = [];
  for (const meal of meals || []) {
    const entry = entries.find((e) => e.mealId === meal.id && !claimed.has(e.id));
    if (!entry) continue;
    claimed.add(entry.id);
    parts.push({ meal, entry, rawPct: Math.max(0, Number(meal.pctOfDay) || 0) });
  }
  const dayKcal = Math.max(1, sumItems(entries.flatMap((e) => e.items)).kcal);
  for (const entry of entries) {
    if (claimed.has(entry.id)) continue;
    const share = (sumItems(entry.items).kcal / dayKcal) * 100;
    parts.push({
      meal: { id: entry.mealId || entry.id, name: entry.name || "Meal", time: null },
      entry,
      rawPct: Math.max(5, share),
    });
  }
  const rawSum = parts.reduce((a, p) => a + p.rawPct, 0);
  const solverMeals = parts.map(({ meal, entry, rawPct }) => ({
    id: meal.id,
    name: meal.name,
    time: meal.time || null,
    pctOfDay: rawSum > 0 ? (rawPct / rawSum) * 100 : 100 / Math.max(1, parts.length),
    extras: entry.items.map((item) => {
      const known = foodLookup[item.foodId] || {};
      const scalable = item.foodId !== "quick-add" && (nonNeg(item.p) + nonNeg(item.c) + nonNeg(item.f)) > 0;
      return {
        // Unique per item so the same food twice in a meal solves as two
        // rows; portion metadata comes from the known food when we have it.
        food: item.id,
        name: item.name,
        p: nonNeg(item.p), c: nonNeg(item.c), f: nonNeg(item.f), fi: nonNeg(item.fi),
        ...(item.micros ? { micros: item.micros } : known.micros ? { micros: known.micros } : {}),
        ...(known.serving ? { serving: known.serving, unit: known.unit, unitStep: known.unitStep } : {}),
        ...(known.sizes ? { sizes: known.sizes } : {}),
        ...(known.minG ? { minG: known.minG } : {}),
        ...(known.softMaxG ? { softMaxG: known.softMaxG } : {}),
        ...(known.hardMaxG ? { hardMaxG: known.hardMaxG } : {}),
        grams: nonNeg(item.grams),
        locked: !scalable,
        section: "extra",
      };
    }),
  }));
  return { meals: solverMeals, entries: parts.map((p) => p.entry) };
}

// Applies a day solution back onto the day's entries: same entries, same
// items, only gram amounts change (plus fiber density the solver
// borrowed for a branded food whose label data had none, so totals match
// what the solver saw). Entries the solution didn't touch are not
// returned. An empty day solves to nothing and changes nothing.
export function solvedDayEntries(day, meals, solution, foodLookup = {}) {
  if (!solution?.meals?.length) return [];
  const { entries } = daySolverInput(day, meals, foodLookup);
  const updated = [];
  entries.forEach((entry, i) => {
    const result = solution.meals[i];
    if (!result || result.error) return;
    const gramsByIndex = new Map();
    for (const f of result.foods || []) {
      if (f.extraIndex != null) gramsByIndex.set(f.extraIndex, f);
    }
    if (!gramsByIndex.size) return;
    const items = entry.items.map((item, idx) => {
      const solved = gramsByIndex.get(idx);
      if (!solved) return item;
      return {
        ...item,
        grams: Math.max(0, Math.round(solved.grams)),
        ...(!nonNeg(item.fi) && solved.fi > 0 ? { fi: solved.fi } : {}),
      };
    });
    if (JSON.stringify(items) !== JSON.stringify(entry.items)) {
      const { plan, edited, ...rest } = entry;
      updated.push({ ...rest, items });
    }
  });
  return updated;
}
