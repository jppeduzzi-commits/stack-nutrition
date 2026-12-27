// Stack Nutrition -- core solver logic, ported from prototype_logic.js.
//
// A meal has three primary food slots (protein, carb, fat). Because real
// foods carry more than one macro, the exact gram amount of each of the
// three foods needed to hit a meal's target is the solution to a 3x3
// linear system, solved here via Cramer's rule.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));

export function computeDailyTargets({ calories, lbm, proteinRatioPerLbLbm, fatPctOfCalories, fiberG = 30 }) {
  const cal = Math.max(0, Number(calories) || 0);
  const proteinG = clamp(proteinRatioPerLbLbm, 0, 3) * Math.max(0, Number(lbm) || 0);
  const fatG = (clamp(fatPctOfCalories, 0, 100) / 100 * cal) / 9;
  const carbCal = cal - proteinG * 4 - fatG * 9;
  const carbG = Math.max(carbCal, 0) / 4;
  return { calories: cal, proteinG, fatG, carbG, fiberG: Math.max(0, Number(fiberG) || 0) };
}

// --- Target calculator: body weight + body-fat % (or direct LBM) + phase ---
// Maintenance is estimated with Katch-McArdle: BMR = 370 + 21.6 x LBM(kg),
// times an activity multiplier. Cutting/gaining adjusts by ~500 kcal/day
// per 1 lb/week of target rate (3500 kcal per lb / 7 days). The formula is
// shown in the UI so the baseline is transparent, and every result can be
// overridden manually.
export const ACTIVITY_LEVELS = [
  { key: "sedentary", label: "Sedentary (desk, little exercise)", mult: 1.2 },
  { key: "light", label: "Light (1–3 workouts/wk)", mult: 1.375 },
  { key: "moderate", label: "Moderate (3–5 workouts/wk)", mult: 1.55 },
  { key: "active", label: "Active (6–7 workouts/wk)", mult: 1.725 },
  { key: "athlete", label: "Athlete (2x/day, physical job)", mult: 1.9 },
];

export function estimateLbm(bodyWeight, bodyFatPct) {
  const bw = Number(bodyWeight) || 0;
  const bf = Number(bodyFatPct) || 0;
  if (bw <= 0 || bf <= 0 || bf >= 100) return 0;
  return bw * (1 - bf / 100);
}

export function bodyFatPctFromLbm(bodyWeight, lbm) {
  const bw = Number(bodyWeight) || 0;
  const l = Number(lbm) || 0;
  if (bw <= 0 || l <= 0 || l >= bw) return 0;
  return (1 - l / bw) * 100;
}

// inputs: { bodyWeight, bodyFatPct, lbmMode: "bf"|"direct", lbm,
//   phaseType: "cut"|"maintain"|"gain", rateLbPerWeek, activity,
//   proteinRatio, fatPct, fiberG }
// Returns the resolved LBM, BMR, maintenance estimate, phase calories and
// the macro targets. Missing/legacy fields default safely.
export function calculateTargets(inputs = {}) {
  const bodyWeight = Math.max(0, Number(inputs.bodyWeight) || 0);
  const lbmMode = inputs.lbmMode === "direct" ? "direct" : "bf";
  const bodyFatPct =
    Number(inputs.bodyFatPct) > 0
      ? Number(inputs.bodyFatPct)
      : bodyFatPctFromLbm(bodyWeight, inputs.lbm);
  const rawLbm = lbmMode === "direct" ? Math.max(0, Number(inputs.lbm) || 0) : estimateLbm(bodyWeight, bodyFatPct);
  // LBM can't exceed body weight; a typo there inflates every target.
  const lbm = bodyWeight > 0 ? Math.min(rawLbm, bodyWeight) : rawLbm;
  const activity = ACTIVITY_LEVELS.find((a) => a.key === inputs.activity) || ACTIVITY_LEVELS[2];
  const bmr = lbm > 0 ? 370 + 21.6 * (lbm / 2.20462) : 0;
  const maintenance = bmr * activity.mult;
  const phaseType = ["cut", "maintain", "gain"].includes(inputs.phaseType) ? inputs.phaseType : "cut";
  const rate = clamp(inputs.rateLbPerWeek, 0, 3);
  const adjustment = phaseType === "cut" ? -rate * 500 : phaseType === "gain" ? rate * 500 : 0;
  const calories = Math.max(0, Math.round(maintenance + adjustment));
  const targets = computeDailyTargets({
    calories,
    lbm,
    proteinRatioPerLbLbm: Number(inputs.proteinRatio) || 0,
    fatPctOfCalories: Number(inputs.fatPct) || 0,
    fiberG: inputs.fiberG ?? 30,
  });
  // Protein + fat alone exceeding the calorie goal means carbs were
  // squeezed to zero and the macro targets no longer add up to calories.
  const carbsSqueezed = targets.proteinG * 4 + targets.fatG * 9 > calories + 1;
  const valid =
    bodyWeight > 0 && lbm > 0 && calories > 0 && !carbsSqueezed &&
    clamp(inputs.proteinRatio, 0, 3) > 0 && clamp(inputs.fatPct, 0, 100) > 0;
  return { lbm, bodyFatPct, bmr, maintenance, activity, phaseType, rateLbPerWeek: rate, adjustment, calories, targets, carbsSqueezed, valid };
}

// Spreads meals evenly across a typical waking day so "closeness to training
// time" has something to measure against, without asking the user to set a
// clock time on every single meal.
const DAY_START_HOUR = 7;
const DAY_END_HOUR = 21;

export function estimateMealHour(index, count, startHour = DAY_START_HOUR, endHour = DAY_END_HOUR) {
  if (!count || count <= 0) return startHour;
  const span = endHour - startHour;
  return startHour + ((index + 0.5) * span) / count;
}

export function parseHourFromTimeString(hhmm) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h)) return DAY_START_HOUR;
  return h + (Number.isFinite(m) ? m : 0) / 60;
}

function circularHourDiff(a, b) {
  const d = Math.abs(a - b) % 24;
  return d > 12 ? 24 - d : d;
}

// How much a meal's carbs should be weighted toward training time: 1.0 right
// at training time, decaying to a floor of 0.3 by `window` hours away (never
// zero -- a meal far from training still gets some carbs).
function carbWeightForMeal(mealHour, trainingHour, window = 4) {
  const diff = circularHourDiff(mealHour, trainingHour);
  const closeness = Math.max(0, 1 - diff / window);
  return 0.3 + 0.7 * closeness;
}

// Per-meal protein/carb/fat targets in grams, given how the day is divided
// among meals (meal.pctOfDay). Protein and total calories per meal always
// follow pctOfDay. Carbs and fat only follow pctOfDay in "even" mode --
// in "shift" mode carbs reweight toward meals closest to training time and
// fat is derived from what's left, so carbs/fat trade off against each
// other within a meal's fixed calorie budget without touching protein or
// the day's overall totals.
export function computeMealTargets(meals, dailyTargets, { trainingTime, carbTiming } = {}) {
  const n = meals.length;
  const pct = meals.map((m) => clamp(m.pctOfDay, 0, 100));

  let carbShare = pct.map((p) => p / 100);
  if (carbTiming === "shift" && trainingTime) {
    const trainingHour = parseHourFromTimeString(trainingTime);
    const weights = meals.map(
      (m, i) => (pct[i] / 100) * carbWeightForMeal(m.time ? parseHourFromTimeString(m.time) : estimateMealHour(i, n), trainingHour)
    );
    const weightSum = weights.reduce((a, b) => a + b, 0);
    carbShare = weightSum > 0 ? weights.map((w) => w / weightSum) : pct.map((p) => p / 100);
  }

  return meals.map((m, i) => {
    const mealCalories = ((Number(dailyTargets?.calories) || 0) * pct[i]) / 100;
    const mealP = ((Number(dailyTargets?.proteinG) || 0) * pct[i]) / 100;
    const remainingCal = mealCalories - mealP * 4;
    const mealC = (Number(dailyTargets?.carbG) || 0) * carbShare[i];
    const mealF = Math.max(0, (remainingCal - mealC * 4) / 9);
    return { mealP, mealC, mealF };
  });
}

// M is a 3x3 matrix: [[p1,p2,p3],[c1,c2,c3],[f1,f2,f3]]
// where each column is one food's [protein, carb, fat] grams per gram of
// that food, and T is the target vector [P, C, F] in grams.
// Returns [x1, x2, x3] (grams of each food) or null if the system is
// singular (no unique solution -- e.g. two chosen foods have identical
// macro ratios).

function determinant3x3(m) {
  return (
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  );
}

function replaceColumn(m, col, vec) {
  return m.map((row, i) => row.map((val, j) => (j === col ? vec[i] : val)));
}

export function solve3x3(M, T) {
  const D = determinant3x3(M);
  if (Math.abs(D) < 1e-9) return null;
  const x1 = determinant3x3(replaceColumn(M, 0, T)) / D;
  const x2 = determinant3x3(replaceColumn(M, 1, T)) / D;
  const x3 = determinant3x3(replaceColumn(M, 2, T)) / D;
  return [x1, x2, x3];
}

// meal: { pctOfDay, proteinFood, carbFood, fatFood, extras: [{ food, grams, section }] }
// foods are { p, c, f, fi } grams of macro per gram of food.
//
// Multi-macro foods are the normal case (eggs = protein + fat), so the
// solver treats every selected food as contributing ALL of its macros,
// whichever slot it was picked in, and no slot is required. With 1-2
// foods (or foods whose ratios can't hit all three targets) an exact
// solution usually doesn't exist, so this is a weighted non-negative
// least-squares fit: gram amounts >= 0 that get as close as possible to
// the meal's protein/carb/fat targets, each macro weighted by 1/target
// so a miss counts in relative (%) terms. The achieved macros and the
// difference from target are returned so the UI can show how close the
// fit is instead of blocking. Extras are fixed-quantity and subtracted
// from the target first (all their macros count too).

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

// columns: array of [p,c,f] per gram; target: [P,C,F]; weights per macro row.
// Exact NNLS by subset enumeration -- n is tiny (<= 3 primaries).
function nnls(columns, target, weights) {
  const n = columns.length;
  let best = null;
  for (let mask = 0; mask < 1 << n; mask++) {
    const idx = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) idx.push(i);
    let x = new Array(n).fill(0);
    if (idx.length) {
      const A = idx.map((i) =>
        idx.map((j) => weights.reduce((sum, w, r) => sum + w * w * columns[i][r] * columns[j][r], 0))
      );
      const b = idx.map((i) => weights.reduce((sum, w, r) => sum + w * w * columns[i][r] * target[r], 0));
      const sol = solveLinearSystem(A, b);
      if (!sol || sol.some((v) => v < -1e-9)) continue;
      idx.forEach((i, k) => (x[i] = Math.max(sol[k], 0)));
    }
    const cost = weights.reduce((sum, w, r) => {
      const achieved = columns.reduce((a, col, i) => a + col[r] * x[i], 0);
      return sum + (w * (achieved - target[r])) ** 2;
    }, 0);
    if (!best || cost < best.cost) best = { x, cost };
  }
  return best.x;
}

const macro = (food, k) => Math.max(0, Number(food?.[k]) || 0);

export function solveMeal(meal, dailyTargets, foodLookup, mealTargetsOverride) {
  if (!meal || (!mealTargetsOverride && !dailyTargets)) return { error: "missing_targets", mealP: 0, mealC: 0, mealF: 0 };
  const pct = clamp(meal.pctOfDay, 0, 100);
  const mealP = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealP : ((Number(dailyTargets.proteinG) || 0) * pct) / 100) || 0);
  const mealC = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealC : ((Number(dailyTargets.carbG) || 0) * pct) / 100) || 0);
  const mealF = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealF : ((Number(dailyTargets.fatG) || 0) * pct) / 100) || 0);

  let extraP = 0, extraC = 0, extraF = 0, extraFi = 0;
  for (const e of meal.extras || []) {
    const food = e.p != null ? e : foodLookup[e.food];
    if (!food) continue;
    const grams = Math.max(0, Number(e.grams) || 0);
    extraP += macro(food, "p") * grams;
    extraC += macro(food, "c") * grams;
    extraF += macro(food, "f") * grams;
    extraFi += macro(food, "fi") * grams;
  }

  // Selected primaries, any subset of slots; same food picked twice merges.
  const selected = [];
  for (const role of ["protein", "carb", "fat"]) {
    const id = meal[`${role}Food`];
    const food = id ? foodLookup[id] : null;
    if (!food) continue;
    if (!selected.some((s) => s.foodId === id)) selected.push({ role, foodId: id, food });
  }
  if (!selected.length) return { error: "missing_food", mealP, mealC, mealF };

  const target = [mealP - extraP, mealC - extraC, mealF - extraF];
  const weights = [mealP, mealC, mealF].map((t) => 1 / Math.max(Math.abs(t), 5));
  const columns = selected.map(({ food }) => [macro(food, "p"), macro(food, "c"), macro(food, "f")]);
  const grams = nnls(columns, target, weights);

  const foods = selected.map((s, i) => ({ role: s.role, foodId: s.foodId, name: s.food.name, grams: grams[i] }));
  const byRole = { protein: 0, carb: 0, fat: 0 };
  for (const f of foods) byRole[f.role] = f.grams;
  // Same food picked in two slots: show its grams in both sections.
  for (const role of ["protein", "carb", "fat"]) {
    const dup = foods.find((f) => f.foodId === meal[`${role}Food`]);
    if (dup) byRole[role] = dup.grams;
  }

  const achieved = {
    p: extraP + foods.reduce((a, f, i) => a + macro(selected[i].food, "p") * f.grams, 0),
    c: extraC + foods.reduce((a, f, i) => a + macro(selected[i].food, "c") * f.grams, 0),
    f: extraF + foods.reduce((a, f, i) => a + macro(selected[i].food, "f") * f.grams, 0),
    fi: extraFi + foods.reduce((a, f, i) => a + macro(selected[i].food, "fi") * f.grams, 0),
  };
  achieved.kcal = achieved.p * 4 + achieved.c * 4 + achieved.f * 9;
  const diff = { p: achieved.p - mealP, c: achieved.c - mealC, f: achieved.f - mealF };

  return {
    proteinFoodGrams: byRole.protein,
    carbFoodGrams: byRole.carb,
    fatFoodGrams: byRole.fat,
    foods,
    achieved,
    diff,
    // Closest fit is always usable; `exact` just tells the UI whether to
    // flag the gap. Kept false-y names for older callers: never infeasible.
    exact: Math.abs(diff.p) <= 1 && Math.abs(diff.c) <= 1 && Math.abs(diff.f) <= 1,
    infeasible: false,
    mealP,
    mealC,
    mealF,
    extraP,
    extraC,
    extraF,
    extraFi,
  };
}
