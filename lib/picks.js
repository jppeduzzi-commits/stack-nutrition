// Picks & history: foods the user actually eats, derived from logged
// entries (no new storage). "Picks" are foods previously logged in the
// same meal slot (or near the same hour); "Latest" is everything recent.
// Each candidate remembers the serving the user actually used, so one
// tap re-logs it the way they eat it.
import { dayEntries, sumItems } from "./log.js";

const hourOf = (time) => {
  const h = Number(String(time || "").slice(0, 2));
  return Number.isFinite(h) ? h : null;
};

// Candidate shape shared with search picks:
// { food, name, p, c, f, fi, micros, servingSizeG, unit, times, lastDate }
function candidateFromItem(item, date) {
  return {
    food: item.foodId || item.name,
    name: item.name,
    p: Number(item.p) || 0,
    c: Number(item.c) || 0,
    f: Number(item.f) || 0,
    fi: Number(item.fi) || 0,
    micros: item.micros || null,
    servingSizeG: Number(item.grams) || 100,
    times: 1,
    lastDate: date,
    gramsSeen: [Number(item.grams) || 100],
  };
}

// Most-used serving wins (mode); ties go to the most recent.
function rememberedGrams(c) {
  const counts = new Map();
  c.gramsSeen.forEach((g, i) => {
    const key = Math.round(g);
    const prev = counts.get(key) || { n: 0, last: -1, g };
    counts.set(key, { n: prev.n + 1, last: i, g });
  });
  return [...counts.values()].sort((a, b) => b.n - a.n || b.last - a.last)[0]?.g || 100;
}

function collect(days, predicate) {
  const byKey = new Map();
  const dates = Object.keys(days || {}).filter((d) => days[d]).sort();
  for (const date of dates) {
    for (const entry of dayEntries(days[date])) {
      if (!predicate(entry, date)) continue;
      for (const item of entry.items || []) {
        if (!item?.name || item.foodId === "quick-add") continue;
        const key = String(item.foodId || item.name).toLowerCase();
        const existing = byKey.get(key);
        if (existing) {
          existing.times += 1;
          existing.lastDate = date;
          existing.gramsSeen.push(Number(item.grams) || 100);
          // Freshest macros win (labels get corrected over time).
          existing.p = Number(item.p) || 0;
          existing.c = Number(item.c) || 0;
          existing.f = Number(item.f) || 0;
          existing.fi = Number(item.fi) || 0;
          if (item.micros) existing.micros = item.micros;
        } else {
          byKey.set(key, candidateFromItem(item, date));
        }
      }
    }
  }
  return [...byKey.values()]
    .map(({ gramsSeen, ...c }) => ({ ...c, servingSizeG: rememberedGrams({ gramsSeen }) }))
    .sort((a, b) => b.times - a.times || String(b.lastDate).localeCompare(String(a.lastDate)));
}

// Foods eaten in this meal slot before, or within an hour of this time.
export function picksForMeal(days, meals, { mealId = null, hour = null } = {}, limit = 12) {
  const mealHour = hour ?? hourOf((meals || []).find((m) => m.id === mealId)?.time);
  const mealHourById = new Map((meals || []).map((m) => [m.id, hourOf(m.time)]));
  const picks = collect(days, (entry) => {
    if (mealId && entry.mealId === mealId) return true;
    if (mealHour == null) return false;
    const h = mealHourById.get(entry.mealId);
    return h != null && Math.abs(h - mealHour) <= 1;
  });
  return picks.slice(0, limit);
}

// Most recent foods overall, remembered servings included.
export function latestFoods(days, limit = 20) {
  return collect(days, () => true)
    .sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)) || b.times - a.times)
    .slice(0, limit);
}

// History matches for a search query (the "From your history" section).
export function historyMatches(days, query, limit = 8) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/);
  return latestFoods(days, 200)
    .filter((c) => tokens.every((t) => c.name.toLowerCase().includes(t)))
    .slice(0, limit);
}

export const candidateKcal = (c, grams = c.servingSizeG) =>
  Math.round(sumItems([{ ...c, grams }]).kcal);
