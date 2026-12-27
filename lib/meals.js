// Meal layout only: names, times, order and how the day is divided
// between meals. Foods belong to individual days (the food log), never
// to a meal slot -- there is no meal plan/template.

export const MEAL_NAMES = [
  "Breakfast", "Brunch", "Lunch", "Dinner", "Pre Workout", "Post Workout",
  ...Array.from({ length: 8 }, (_, i) => `Meal ${i + 1}`),
];
export const MAX_MEALS = 8;

const num = (v) => Number(v) || 0;
export const pctSum = (meals) => meals.reduce((s, m) => s + num(m.pctOfDay), 0);

// Splits `total` across n meals in whole numbers that add up exactly
// (leftovers go to the first meals).
export function evenSplit(total, n) {
  if (!n || n <= 0) return [];
  const base = Math.floor(total / n);
  let left = total - base * n;
  return Array.from({ length: n }, () => {
    const extra = Math.min(1, Math.max(0, left));
    left -= extra;
    return base + extra;
  });
}

// Locked meals keep their share; the rest divide what's left evenly.
export function rebalance(meals) {
  const open = meals.filter((m) => !m.locked);
  if (!open.length) return meals;
  const shares = evenSplit(Math.max(0, 100 - pctSum(meals.filter((m) => m.locked))), open.length);
  let i = 0;
  return meals.map((m) => (m.locked ? m : { ...m, pctOfDay: shares[i++] }));
}

// Setting a share by hand locks it. It can't take more than the other locked meals leave.
export function setPct(meals, id, value) {
  const room = Math.max(0, 100 - pctSum(meals.filter((m) => m.locked && m.id !== id)));
  const pctOfDay = Math.min(room, Math.max(0, Math.round(num(value))));
  return rebalance(meals.map((m) => (m.id === id ? { ...m, pctOfDay, locked: true } : m)));
}

export const toggleLock = (meals, id) =>
  rebalance(meals.map((m) => (m.id === id ? { ...m, locked: !m.locked } : m)));

// Meal order is explicit (the `order` field) once every meal carries
// one, and that order is what persists. Two things set it:
//   - changing a meal's time re-sorts every meal chronologically
//     (patchMeal / sortMealsByTime), and
//   - dragging (or the up/down arrows) sets a manual order (moveMeal)
//     that then sticks until the next time change re-sorts.
// Meals saved before `order` existed sort by time, and upgradeMeals
// stamps that time order in as `order`.
const hasOrder = (m) => m.order != null && m.order !== "" && Number.isFinite(Number(m.order));

const byId = (a, b) => String(a.id || "").localeCompare(String(b.id || ""), "en", { numeric: true });

export const sortMeals = (meals) =>
  [...meals].sort((a, b) =>
    meals.length && meals.every(hasOrder)
      ? Number(a.order) - Number(b.order) ||
        String(a.time || "").localeCompare(String(b.time || "")) ||
        byId(a, b)
      : String(a.time || "").localeCompare(String(b.time || "")) || byId(a, b)
  );

// Chronological order, restamped into `order` 0..n-1 so it persists.
// Meals at the same time keep their previous relative order (stable),
// so retiming one meal never shuffles two others that share a time.
export function sortMealsByTime(meals) {
  const prevIndex = new Map(meals.map((m, i) => [m.id, i]));
  return [...meals]
    .sort(
      (a, b) =>
        String(a.time || "").localeCompare(String(b.time || "")) ||
        (prevIndex.get(a.id) ?? 0) - (prevIndex.get(b.id) ?? 0) ||
        byId(a, b)
    )
    .map((m, i) => (Number(m.order) === i ? m : { ...m, order: i }));
}

// Applies a patch to one meal. A time change re-sorts the whole list
// chronologically (pre-workout 3:30 PM and post 5:45 PM move above a
// 6:30 PM dinner on their own); any other patch -- a rename, say --
// leaves the current (possibly hand-dragged) order exactly as it is.
export function patchMeal(meals, id, patch) {
  const target = meals.find((m) => m.id === id);
  if (!target) return meals;
  const next = meals.map((m) => (m.id === id ? { ...m, ...patch } : m));
  const timeChanged =
    patch && /^\d{2}:\d{2}$/.test(patch.time || "") && patch.time !== target.time;
  return timeChanged ? sortMealsByTime(next) : next;
}

// Moves one meal to a new position and restamps `order` 0..n-1, so the
// dragged order is exactly what persists -- a manual override that
// holds until a meal's time changes and re-sorts chronologically.
export function moveMeal(meals, fromIndex, toIndex) {
  const next = [...meals];
  if (fromIndex < 0 || fromIndex >= next.length) return meals;
  const [moved] = next.splice(fromIndex, 1);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, moved);
  return next.map((m, i) => (Number(m.order) === i ? m : { ...m, order: i }));
}

const toTime = (hour) => {
  const half = Math.round(hour * 2);
  return `${String(Math.floor(half / 2)).padStart(2, "0")}:${half % 2 ? "30" : "00"}`;
};

// Fills in time/locked on meals saved before those existed. A hand-set split
// is locked so it isn't overwritten by the automatic one.
export function upgradeMeals(meals) {
  const n = meals.length;
  const even = evenSplit(100, n);
  const custom = meals.some((m, i) => num(m.pctOfDay) !== even[i]);
  const upgraded = meals.map((m, i) => ({
    // Layout fields only. Legacy template foods (proteinFood/carbFood/
    // fatFood/extras/solvedGrams) are dropped here and, once saved, gone:
    // foods live on days, so a template food nobody logged must not
    // reappear anywhere.
    id: m.id,
    name: m.name || `Meal ${i + 1}`,
    pctOfDay: Math.min(100, Math.max(0, num(m.pctOfDay))),
    time: /^\d{2}:\d{2}$/.test(m.time || "") ? m.time : toTime(7 + ((i + 0.5) * 14) / Math.max(n, 1)),
    locked: m.locked ?? custom,
    // Never undefined: Firestore rejects undefined field values on save.
    order: hasOrder(m) ? Number(m.order) : null,
  }));
  const sorted = sortMeals(upgraded);
  // Any meal missing `order` (older account): the sorted position becomes
  // its order, so from here on the order is explicit and drags persist.
  return sorted.every(hasOrder) ? sorted : sorted.map((m, i) => ({ ...m, order: i }));
}

const blank = (i, name, time) => ({
  id: `meal_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`, name, time, order: i, locked: false, pctOfDay: 0,
});

// Deterministic seed ids: if first-run seeding is interrupted or two devices
// seed at once, they write the same three docs instead of duplicates.
export const defaultMeals = () =>
  rebalance(
    [["Breakfast", "08:00"], ["Lunch", "12:30"], ["Dinner", "18:30"]].map(([n, t], i) => ({
      ...blank(i, n, t),
      id: `meal_seed_${i}`,
    }))
  );

const freeMealName = (meals, preferred) =>
  [preferred, `Meal ${meals.length + 1}`, ...MEAL_NAMES.slice(6)].find(
    (n) => n && !meals.some((m) => m.name === n)
  ) || "Meal 1";

// A sensible starting name for a meal added at a given time; the name
// is editable inline right after adding, so this is only a first guess.
export function nameForTime(time) {
  const hour = Number(String(time || "").slice(0, 2));
  if (!Number.isFinite(hour)) return null;
  if (hour < 10) return "Breakfast";
  if (hour < 15) return "Lunch";
  if (hour >= 17) return "Dinner";
  return null; // mid-afternoon: "Meal N" until renamed (e.g. Pre Workout)
}

export function addMeal(meals) {
  const name = freeMealName(meals, null);
  const last = /^\d{2}:\d{2}$/.test(meals[meals.length - 1]?.time || "") ? meals[meals.length - 1].time : "06:00";
  const hour = Math.min(23, Number(last.slice(0, 2)) + 2);
  const meal = blank(meals.length, name, `${String(hour).padStart(2, "0")}:${last.slice(3)}`);
  return sortMealsByTime(rebalance([...meals, meal]));
}

// Adds a meal at a chosen time (a timeline slot's + button) and inserts
// it chronologically -- setting a time re-sorts, same as editing one.
// Returns the new list plus the added meal so the UI can focus its name
// for inline renaming. At MAX_MEALS nothing is added (meal: null).
export function addMealAtTime(meals, time) {
  if (meals.length >= MAX_MEALS || !/^\d{2}:\d{2}$/.test(time || "")) return { meals, meal: null };
  const meal = blank(meals.length, freeMealName(meals, nameForTime(time)), time);
  return { meals: sortMealsByTime(rebalance([...meals, meal])), meal };
}

export const removeMeal = (meals, id) => rebalance(meals.filter((m) => m.id !== id));

export function formatTime(hhmm) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h)) return "";
  return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};
const fromMinutes = (mins) => {
  const t = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

// Where training sits in the day, for carb/fat timing. Pre/Post Workout
// meals bracket the session, so their midpoint is the training time --
// renaming or retiming those meals moves the carb window with them.
// With only one of the pair, training is taken as an hour after Pre /
// an hour before Post. With neither, the Settings training time stands.
export function inferTrainingTime(meals, fallback) {
  const find = (re) => (meals || []).find((m) => re.test(String(m.name || "")) && toMinutes(m.time) != null);
  const pre = find(/pre[\s-]?workout/i);
  const post = find(/post[\s-]?workout/i);
  if (pre && post) {
    let a = toMinutes(pre.time);
    let b = toMinutes(post.time);
    if (b < a) b += 1440; // session runs past midnight
    return { time: fromMinutes((a + b) / 2), source: "meals", pre, post };
  }
  if (pre) return { time: fromMinutes(toMinutes(pre.time) + 60), source: "meals", pre, post: null };
  if (post) return { time: fromMinutes(toMinutes(post.time) - 60), source: "meals", pre: null, post };
  return { time: fallback, source: "settings", pre: null, post: null };
}
