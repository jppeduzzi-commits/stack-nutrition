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
//   proteinRatio, fatPct, fiberG, experienceStyle? }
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

// --- Experience level ---------------------------------------------------
// How strict the setup is, not just cut/maintain/gain. A beginner losing
// weight does better with more fat (satiety, adherence) and moderate
// protein; intermediate balances fat against training carbs; advanced
// pushes protein up and fat down toward -- but never below -- the fat
// floor. These are only smart defaults: the user can type over protein /
// fat % at any time and typed values are never overwritten by re-picking
// a level or goal (the UI tracks which fields were edited by hand).
//
// The fat floor (0.3 g/lb LBM) is a MINIMUM for hormone health, not a
// target. Most people should eat well above it -- 75-85 g of fat is fine
// for many, trading carbs to keep calories the same. Even the advanced
// default therefore sits above the floor, not on it.
export const FAT_FLOOR_G_PER_LB_LBM = 0.3;

export const EXPERIENCE_STYLES = [
  {
    key: "beginner",
    // protein: g/lb LBM; fatPct: % of calories, per phase.
    protein: { cut: 1.1, maintain: 1.0, gain: 1.0 },
    fatPct: { cut: 32, maintain: 32, gain: 32 },
  },
  {
    key: "intermediate",
    protein: { cut: 1.25, maintain: 1.0, gain: 1.0 },
    fatPct: { cut: 25, maintain: 25, gain: 25 },
  },
  {
    key: "advanced",
    protein: { cut: 1.4, maintain: 1.1, gain: 1.1 },
    fatPct: { cut: 18, maintain: 22, gain: 22 },
  },
];

// Levels were renamed Beginner / Intermediate / Advanced. Accounts saved
// under the old names ("athlete", "contest"/"bodybuilder") must keep
// loading with the same defaults, so every read of a stored
// inputs.experienceStyle goes through here; the normalized value is
// what gets saved back. Unknown/empty stays "" (no level picked).
const LEGACY_EXPERIENCE_STYLES = { athlete: "intermediate", contest: "advanced", bodybuilder: "advanced" };

export function normalizeExperienceStyle(key) {
  const k = String(key || "").trim().toLowerCase();
  if (EXPERIENCE_STYLES.some((s) => s.key === k)) return k;
  return LEGACY_EXPERIENCE_STYLES[k] || "";
}

export function fatFloorG(lbm) {
  return Math.max(0, Number(lbm) || 0) * FAT_FLOOR_G_PER_LB_LBM;
}

// Recommended { proteinRatio, fatPct } for a level given the current
// inputs (phase, body weight / LBM, rate, activity). fatPct is raised
// when needed so the resulting fat grams clear the floor with a small
// margin (~10% above it) instead of landing on or under it -- this
// matters most for advanced cuts at low calories, where 18% of
// calories can be under the floor. Returns null for an unknown level.
// Legacy saved keys ("athlete", "contest") resolve to their renamed
// level, so old accounts get identical defaults.
export function experienceStyleDefaults(styleKey, inputs = {}) {
  const style = EXPERIENCE_STYLES.find((s) => s.key === normalizeExperienceStyle(styleKey));
  if (!style) return null;
  const phaseType = ["cut", "maintain", "gain"].includes(inputs.phaseType) ? inputs.phaseType : "cut";
  const proteinRatio = style.protein[phaseType];
  let fatPct = style.fatPct[phaseType];
  // Calories/LBM don't depend on proteinRatio/fatPct, so a probe
  // calculation gives the numbers the fat % will be applied to.
  const probe = calculateTargets({ ...inputs, phaseType, proteinRatio, fatPct });
  const floor = fatFloorG(probe.lbm);
  if (floor > 0 && probe.calories > 0) {
    const minFatPct = Math.ceil(((floor * 1.1 * 9) / probe.calories) * 100);
    fatPct = Math.max(fatPct, minFatPct);
  }
  return {
    experienceStyle: style.key,
    proteinRatio,
    fatPct,
    fatFloorG: Math.round(floor),
    fatG: probe.calories > 0 ? Math.round(((fatPct / 100) * probe.calories) / 9) : 0,
  };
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
    const totalShare = pct.reduce((a, p) => a + p, 0) / 100;
    if (weightSum > 0 && totalShare > 0) {
      // Carbs center on training, but no meal gets gutted or stuffed:
      // each meal keeps at least 60% of its even-split carbs (breakfast
      // still fits its bagel) and at most 190% (pre/post stay carb-heavy
      // without swallowing the day). Water-fill within those bounds.
      const even = pct.map((p) => p / 100);
      const lo = even.map((e) => e * 0.6);
      // Also cap by the meal's own calorie budget: carbs can't exceed
      // what's left after protein and a token ~3g of fat, or the meal's
      // fat target collapses to zero and its calories overshoot.
      const dailyCarb = Number(dailyTargets?.carbG) || 0;
      const hi = even.map((e, i) => {
        let cap = e * 1.9;
        if (dailyCarb > 0) {
          const mealCal = ((Number(dailyTargets?.calories) || 0) * pct[i]) / 100;
          const mealP = ((Number(dailyTargets?.proteinG) || 0) * pct[i]) / 100;
          const budgetCarbG = Math.max(0, (mealCal - mealP * 4 - 27) / 4);
          cap = Math.min(cap, budgetCarbG / dailyCarb);
        }
        return Math.max(lo[i], cap);
      });
      let shares = weights.map((w) => (w / weightSum) * totalShare);
      for (let iter = 0; iter < 20; iter++) {
        shares = shares.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
        const diff = totalShare - shares.reduce((a, v) => a + v, 0);
        if (Math.abs(diff) < 1e-9) break;
        const room = shares.map((v, i) => (diff > 0 ? hi[i] - v : v - lo[i]));
        const roomSum = room.reduce((a, v) => a + Math.max(0, v), 0);
        if (roomSum <= 0) break;
        shares = shares.map((v, i) => v + diff * (Math.max(0, room[i]) / roomSum));
      }
      carbShare = shares;
    }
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

// --- Sensible portions -------------------------------------------------
// A pure macro fit happily prescribes 3 tortillas with 150g of turkey, or
// 900g of cantaloupe. Real plates have unit foods (1 bagel, 2 eggs) and
// realistic per-meal amounts, so the solver works inside portion bounds:
// a selected food is either absent or between minG and hardMaxG, amounts
// past softMaxG are penalized, and unit foods prefer whole (or half)
// servings. Macro fit still dominates -- portions trade a small macro
// miss (shown as the diff) for a plate a person would actually eat.

export function portionProfile(food) {
  const p = macro(food, "p"), c = macro(food, "c"), f = macro(food, "f");
  // Inferred defaults for foods without explicit metadata (most of USDA).
  let inferred;
  if (f >= 0.8) inferred = { minG: 5, softMaxG: 35, hardMaxG: 60 }; // oils
  else if (f >= 0.45) inferred = { minG: 10, softMaxG: 70, hardMaxG: 110 }; // nuts, nut butters
  else if (p >= 0.55) inferred = { minG: 15, softMaxG: 65, hardMaxG: 100 }; // powders
  else if (c >= 0.65) inferred = { minG: 25, softMaxG: 110, hardMaxG: 170 }; // dry grains/cereal
  else if (c >= 0.4) inferred = { minG: 30, softMaxG: 180, hardMaxG: 280 }; // breads
  else if (f >= 0.15 && c >= 0.15) inferred = { minG: 10, softMaxG: 35, hardMaxG: 60 }; // sweet sauces/dressings
  else if (p >= 0.15) inferred = { minG: 60, softMaxG: 300, hardMaxG: 420 }; // meats
  // Low-density produce (fruit/veg without explicit metadata, most of
  // USDA): plate-sized caps so it can't absorb a meal's carbs at 460g.
  // Cooked grains (c ~0.25+) and dairy (p ~0.1) fall through to the
  // generous bucket below.
  else if (c <= 0.16 && p <= 0.035 && f <= 0.02) inferred = { minG: 30, softMaxG: 200, hardMaxG: 300 };
  else inferred = { minG: 40, softMaxG: 350, hardMaxG: 520 }; // cooked grains, dairy, legumes
  const minG = Number(food?.minG) > 0 ? Number(food.minG) : inferred.minG;
  const softMaxG = Number(food?.softMaxG) > 0 ? Number(food.softMaxG) : inferred.softMaxG;
  const hardMaxG = Math.max(minG, Number(food?.hardMaxG) > 0 ? Number(food.hardMaxG) : inferred.hardMaxG);
  return {
    minG,
    softMaxG: Math.min(softMaxG, hardMaxG),
    hardMaxG,
    serving: Number(food?.serving) > 0 ? Number(food.serving) : null,
    unit: food?.unit || null,
    unitStep: Number(food?.unitStep) > 0 ? Number(food.unitStep) : 1,
    // Only an explicit unitStep 1 is hard-enforced as whole units; a
    // branded extra that merely carries a serving size keeps the soft
    // snap preference instead of being locked to label multiples.
    unitStepExplicit: Number(food?.unitStep) > 0,
    sizes: Array.isArray(food?.sizes) ? food.sizes : null,
  };
}

// Cost of an amount, in the same units as weighted macro error (a 5% miss
// on all three macros costs ~0.0075). Exceeding the soft max by half costs
// ~0.05 -- worth a moderate macro miss, not a big one. (At the old 0.8
// coefficient that same overage cost 0.2, so the solver would rather miss
// a meal's protein by 30% than serve a 4th egg; the hard cap is the real
// portion guardrail, the soft cap is a preference.)
function portionPenalty(x, profile) {
  if (x <= 0) return 0.015; // selected but absent: the plate should include it
  let cost = 0;
  if (x > profile.softMaxG) cost += ((x - profile.softMaxG) / profile.softMaxG) ** 2 * 0.2;
  if (profile.serving && x >= profile.serving * 0.6) {
    const step = profile.serving * profile.unitStep;
    const nearest = Math.max(step, Math.round(x / step) * step);
    // Near-hard constraint: unit foods land on whole/half servings (1
    // tortilla, 2 scoops -- not 1.7 tortillas or 1.5 scoops). The snap
    // pass in portionSolve evaluates the nearest multiples with the rest
    // re-solved, so this mostly decides between those, not against the
    // macro fit. Scaled down for small servings (a half slice of deli
    // turkey is fine).
    cost += ((x - nearest) / profile.serving) ** 2 * 2.0 * Math.min(1, profile.serving / 50);
    // Sized produce (banana/apple/egg) prefers a whole piece over a
    // half: half-steps stay allowed when macros really demand them,
    // but 118g (1 banana) beats 177g (1.5) on a near tie.
    if (profile.sizes?.length && profile.unitStep < 1) {
      const nearestWhole = Math.max(profile.serving, Math.round(x / profile.serving) * profile.serving);
      cost += ((x - nearestWhole) / profile.serving) ** 2 * 0.35 * Math.min(1, profile.serving / 50);
    }
  }
  return cost;
}

// columns: array of [p,c,f] per gram; target: [P,C,F]; weights per macro.
// Exact search over bound states (absent / free / at-min / at-max per food,
// <= 64 combos for 3 foods), solving weighted least squares for the free
// variables in each state and scoring macro error + portion penalty.
// fiber (optional): { densities, target, locked } -- a soft floor, so
// peas/lentils/oats win ties against rice/cereal when fiber is short;
// exceeding it is not penalized.
function portionSolveStates(columns, target, weights, profiles, fixed = {}, fiber = null) {
  const n = columns.length;
  const macroCost = (x) => {
    let cost = weights.reduce((sum, w, r) => {
      const achieved = columns.reduce((a, col, i) => a + col[r] * x[i], 0);
      return sum + (w * (achieved - target[r])) ** 2;
    }, 0);
    if (fiber?.target > 0) {
      const achievedFi = (fiber.locked || 0) + x.reduce((a, v, i) => a + (fiber.densities[i] || 0) * v, 0);
      if (achievedFi < fiber.target) {
        // 0.05 (was 0.03): fiber foods should win near-ties against
        // slightly-closer low-fiber portions. (0.08+ tested worse:
        // it distorted macro fit without closing real fiber gaps.)
        cost += ((fiber.target - achievedFi) / Math.max(fiber.target, 5)) ** 2 * 0.05;
      }
    }
    return cost;
  };
  let best = null;
  const combos = 4 ** n;
  for (let code = 0; code < combos; code++) {
    const states = [];
    let tmp = code;
    for (let i = 0; i < n; i++) {
      states.push(tmp % 4);
      tmp = Math.floor(tmp / 4);
    }
    const x = new Array(n).fill(0);
    const free = [];
    let skip = false;
    states.forEach((state, i) => {
      if (fixed[i] != null) {
        if (state !== 0) skip = true; // only one state per fixed variable
        x[i] = fixed[i];
      } else if (state === 1) free.push(i);
      else if (state === 2) x[i] = profiles[i].minG;
      else if (state === 3) x[i] = profiles[i].hardMaxG;
    });
    if (skip) continue;
    if (free.length) {
      const adjusted = target.map(
        (t, r) => t - columns.reduce((a, col, i) => (free.includes(i) ? a : a + col[r] * x[i]), 0)
      );
      const A = free.map((i) =>
        free.map((j) => weights.reduce((sum, w, r) => sum + w * w * columns[i][r] * columns[j][r], 0))
      );
      const b = free.map((i) => weights.reduce((sum, w, r) => sum + w * w * columns[i][r] * adjusted[r], 0));
      const sol = solveLinearSystem(A, b);
      if (!sol) continue;
      let inBounds = true;
      free.forEach((i, k) => {
        if (sol[k] < profiles[i].minG - 1e-6 || sol[k] > profiles[i].hardMaxG + 1e-6) inBounds = false;
        x[i] = Math.min(profiles[i].hardMaxG, Math.max(profiles[i].minG, sol[k]));
      });
      if (!inBounds) continue;
    }
    const cost = macroCost(x) + x.reduce((a, v, i) => a + portionPenalty(v, profiles[i]), 0);
    if (!best || cost < best.cost) best = { x: [...x], cost };
  }
  return best;
}

function portionSolve(columns, target, weights, profiles, fixed = {}, fiber = null) {
  let best = portionSolveStates(columns, target, weights, profiles, fixed, fiber);
  if (Object.keys(fixed).length || !best) return best;

  // Snap pass: the continuous optimum rarely lands on whole unit foods
  // (1.7 tortillas), and bound-state enumeration never evaluates exactly
  // 2 tortillas with the rest re-solved. Try floor/ceil serving multiples
  // for ALL unit foods together (eggs+bagel+cantaloupe).
  const unitIdx = profiles.map((pr, i) => (pr.serving && best.x[i] > 0 ? i : -1)).filter((i) => i >= 0);
  const candLists = unitIdx.map((i) => {
    const step = profiles[i].serving * profiles[i].unitStep;
    const cands = [Math.floor(best.x[i] / step) * step, Math.ceil(best.x[i] / step) * step];
    // Sized produce also gets its nearest whole pieces evaluated, so
    // 1 banana (118g) can beat 1.5 (177g) with the rest re-solved.
    if (profiles[i].sizes?.length && profiles[i].unitStep < 1) {
      cands.push(
        Math.floor(best.x[i] / profiles[i].serving) * profiles[i].serving,
        Math.ceil(best.x[i] / profiles[i].serving) * profiles[i].serving
      );
    }
    return [...new Set(cands)].filter((v) => v >= profiles[i].minG && v <= profiles[i].hardMaxG);
  });
  const combos = candLists.reduce((a, l) => a * Math.max(1, l.length), 1);
  for (let code = 0; code < combos; code++) {
    let tmp = code;
    const fx = {};
    unitIdx.forEach((i, k) => {
      const l = candLists[k];
      if (l.length) fx[i] = l[tmp % l.length];
      tmp = Math.floor(tmp / Math.max(1, l.length));
    });
    if (!Object.keys(fx).length) continue;
    const trial = portionSolveStates(columns, target, weights, profiles, fx, fiber);
    if (trial && trial.cost < best.cost) best = trial;
  }

  // Soft-clamp refinement: bound states only evaluate absent/min/max/free,
  // so a food whose sensible amount is its soft cap (150g peas, 196g deli
  // turkey, 160g cantaloupe) is never tried with the rest re-solved --
  // the solver instead pins it at min or hard-max and distorts the rest
  // of the plate. Greedily fix one food at a time to its min/soft/unit
  // amounts, re-solve the rest, keep improvements, repeat.
  for (let round = 0; round < 3; round++) {
    let improved = null;
    for (let i = 0; i < profiles.length; i++) {
      const pr = profiles[i];
      const candidates = new Set([pr.minG, pr.softMaxG]);
      if (pr.serving && best.x[i] > 0) {
        const step = pr.serving * pr.unitStep;
        candidates.add(Math.floor(best.x[i] / step) * step);
        candidates.add(Math.ceil(best.x[i] / step) * step);
      }
      for (const v of candidates) {
        if (v < pr.minG || v > pr.hardMaxG || Math.abs(v - best.x[i]) < 1) continue;
        const trial = portionSolveStates(columns, target, weights, profiles, { [i]: v }, fiber);
        if (trial && trial.cost < best.cost - 1e-9 && (!improved || trial.cost < improved.cost)) {
          improved = trial;
        }
      }
    }
    if (!improved) break;
    best = improved;
  }

  // Hard whole-unit enforcement: an explicit unitStep 1 food (Hero
  // tortilla, whey scoop, deli slice) must land on a whole multiple of
  // its serving -- the soft penalty above can still trade 137g (3.1
  // tortillas) for a better macro fit, and the refinement pass can
  // unsnap a unit food while fixing another. Re-solve with every such
  // food fixed at its floor/ceil whole units and keep the best snapped
  // plate even when its cost beats the unsnapped optimum.
  const wholeIdx = profiles
    .map((pr, i) => (pr.serving && pr.unitStepExplicit && pr.unitStep >= 1 && best.x[i] > 0 ? i : -1))
    .filter((i) => i >= 0);
  const offUnit = wholeIdx.filter((i) => {
    const units = best.x[i] / profiles[i].serving;
    return Math.abs(units - Math.round(units)) > 1e-6;
  });
  if (offUnit.length) {
    const candLists = wholeIdx.map((i) => {
      const step = profiles[i].serving;
      return [...new Set([Math.floor(best.x[i] / step) * step, Math.ceil(best.x[i] / step) * step])]
        .filter((v) => v >= profiles[i].minG && v <= profiles[i].hardMaxG);
    });
    let snapped = null;
    const combos = candLists.reduce((a, l) => a * Math.max(1, l.length), 1);
    for (let code = 0; code < combos; code++) {
      let tmp = code;
      const fx = {};
      wholeIdx.forEach((i, k) => {
        const l = candLists[k];
        if (l.length) fx[i] = l[tmp % l.length];
        tmp = Math.floor(tmp / Math.max(1, l.length));
      });
      if (Object.keys(fx).length !== wholeIdx.length) continue;
      const trial = portionSolveStates(columns, target, weights, profiles, fx, fiber);
      if (trial && (!snapped || trial.cost < snapped.cost)) snapped = trial;
    }
    if (snapped) best = snapped;
  }
  return best;
}

const macro = (food, k) => Math.max(0, Number(food?.[k]) || 0);

// The foods a meal's solver may scale (primaries + unlocked extras, same
// food picked twice merged) and the fixed macros from locked extras.
// Shared by solveMeal and solveDay's absorb-capacity estimates so both
// agree on what is scalable vs locked.
// Fiber the branded/label data doesn't carry: extras saved from branded
// search arrive with fi 0 (the branded DB has no fiber column), which
// used to zero out a high-fiber tortilla's fiber in meal/day totals.
// When an extra's fi is missing/zero, borrow it from the curated food
// it clearly is -- same id first, then a name match (all of the curated
// food's name tokens in the label name, longest match wins; processed
// forms like juice/sauce never borrow fresh-food fiber).
const FIBER_PROCESSED_WORDS = ["canned", "sauce", "paste", "juice", "puree", "soup", "ketchup", "dried", "powder", "concentrate", "oil"];
function borrowedFiberDensity(food, foodLookup) {
  const stem = (t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t);
  const tokens = new Set(
    String(food?.name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean).map(stem)
  );
  if (!tokens.size) return 0;
  let best = null;
  for (const cand of Object.values(foodLookup || {})) {
    if (!(Number(cand?.fi) > 0) || !cand.curated) continue;
    const candTokens = String(cand.name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ")
      .split(" ").filter((t) => t.length > 2).map(stem);
    if (!candTokens.length || !candTokens.every((t) => tokens.has(t))) continue;
    if (FIBER_PROCESSED_WORDS.some((w) => tokens.has(w) && !candTokens.includes(w))) continue;
    if (!best || candTokens.length > best.tokens) best = { fi: Number(cand.fi), tokens: candTokens.length };
  }
  return best?.fi || 0;
}

function selectedMealFoods(meal, foodLookup = {}) {
  const locked = { p: 0, c: 0, f: 0, fi: 0 };
  const scalableExtras = [];
  (meal?.extras || []).forEach((e, extraIndex) => {
    const base = e.p != null ? e : foodLookup[e.food];
    if (!base) return;
    const food = { ...foodLookup[e.food], ...base, name: base.name || foodLookup[e.food]?.name };
    if (!(Number(food.fi) > 0)) {
      // An explicit fi: 0 on the extra must not erase the curated
      // food's fiber when the id matches, and a branded label food
      // borrows its curated counterpart's fiber density.
      food.fi = Number(foodLookup[e.food]?.fi) > 0
        ? Number(foodLookup[e.food].fi)
        : borrowedFiberDensity(food, foodLookup);
    }
    if (e.locked) {
      const grams = Math.max(0, Number(e.grams) || 0);
      locked.p += macro(food, "p") * grams;
      locked.c += macro(food, "c") * grams;
      locked.f += macro(food, "f") * grams;
      locked.fi += macro(food, "fi") * grams;
    } else if (e.food) {
      scalableExtras.push({ role: e.section || "carb", foodId: e.food, food, extraIndex });
    }
  });
  const selected = [];
  for (const role of ["protein", "carb", "fat"]) {
    const id = meal?.[`${role}Food`];
    const food = id ? foodLookup[id] : null;
    if (!food) continue;
    if (!selected.some((s) => s.foodId === id)) selected.push({ role, foodId: id, food });
  }
  for (const ex of scalableExtras) if (!selected.some((s2) => s2.foodId === ex.foodId)) selected.push(ex);
  return { selected, locked };
}

export function solveMeal(meal, dailyTargets, foodLookup, mealTargetsOverride) {
  if (!meal || (!mealTargetsOverride && !dailyTargets)) return { error: "missing_targets", mealP: 0, mealC: 0, mealF: 0 };
  const pct = clamp(meal.pctOfDay, 0, 100);
  const mealP = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealP : ((Number(dailyTargets.proteinG) || 0) * pct) / 100) || 0);
  const mealC = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealC : ((Number(dailyTargets.carbG) || 0) * pct) / 100) || 0);
  const mealF = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealF : ((Number(dailyTargets.fatG) || 0) * pct) / 100) || 0);

  // Extras are scalable by the solver by default -- fixing them forced
  // primaries to extremes (480g cantaloupe to compensate a fixed bagel).
  // Only extras explicitly locked (e.locked) stay fixed-quantity.
  const { selected, locked } = selectedMealFoods(meal, foodLookup);
  const extraP = locked.p, extraC = locked.c, extraF = locked.f, extraFi = locked.fi;
  if (!selected.length) return { error: "missing_food", mealP, mealC, mealF };

  const target = [mealP - extraP, mealC - extraC, mealF - extraF];
  // Floor the denominator: a near-zero macro target (e.g. fat shifted away
  // from a pre-workout meal) must not make a few grams of it outweigh a
  // huge miss on the meal's main macro.
  const weights = [mealP, mealC, mealF].map((t) => 1 / Math.max(Math.abs(t), 20));
  const columns = selected.map(({ food }) => [macro(food, "p"), macro(food, "c"), macro(food, "f")]);
  const profiles = selected.map(({ food }) => portionProfile(food));
  // Soft fiber floor for this meal: explicit override (solveDay passes
  // the meal's pct share of the day fiber target) or derived from daily.
  const mealFi = Math.max(0, Number(
    mealTargetsOverride?.mealFi ?? mealTargetsOverride?.fiberG ??
    ((Number(dailyTargets?.fiberG) || 0) * pct) / 100
  ) || 0);
  const fiber = mealFi > 0
    ? { densities: selected.map(({ food }) => macro(food, "fi")), target: mealFi, locked: extraFi }
    : null;
  const grams = portionSolve(columns, target, weights, profiles, {}, fiber).x;

  const foods = selected.map((s, i) => ({
    role: s.role,
    extraIndex: s.extraIndex ?? null,
    foodId: s.foodId,
    name: s.food.name,
    grams: grams[i],
    unit: profiles[i].unit,
    serving: profiles[i].serving,
    unitStep: profiles[i].unitStep,
    sizes: profiles[i].sizes,
    // Per-gram fiber actually used for this food (incl. borrowed fiber
    // for branded extras), so log/UI layers can carry it through.
    fi: macro(selected[i].food, "fi"),
    units: profiles[i].serving ? grams[i] / profiles[i].serving : null,
    capped: grams[i] > profiles[i].softMaxG,
  }));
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
  // Micronutrients where the food data carries them (packaged staples);
  // absent data contributes nothing, so totals are a floor, not exact.
  const MICRO_KEYS = ["na", "k", "ca", "fe", "vc", "vd"];
  achieved.micros = Object.fromEntries(MICRO_KEYS.map((k) => [k, 0]));
  for (const e of meal.extras || []) {
    if (!e.locked) continue;
    const food = e.p != null ? e : foodLookup[e.food];
    if (!food?.micros) continue;
    const g = Math.max(0, Number(e.grams) || 0);
    for (const k of MICRO_KEYS) achieved.micros[k] += (Number(food.micros[k]) || 0) * g;
  }
  foods.forEach((f, i) => {
    const micros = selected[i].food.micros;
    if (!micros) return;
    for (const k of MICRO_KEYS) achieved.micros[k] += (Number(micros[k]) || 0) * f.grams;
  });
  const diff = { p: achieved.p - mealP, c: achieved.c - mealC, f: achieved.f - mealF, fi: achieved.fi - mealFi };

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

// --- Whole-day solver ---------------------------------------------------
// Solving each meal in isolation against its pctOfDay split fails on real
// days: a whey+banana pre-workout meal has almost no fat to give, eggs
// can't carry breakfast's full protein share, and a turkey wrap can't
// carry dinner's carbs -- so every meal misses in a different direction
// and the day lands hundreds of calories short even though the foods
// together can hit the targets. solveDay instead treats the meal splits
// as a starting point and iteratively rebalances the per-meal targets:
// solve every meal, measure the day-level miss, and move macro target
// from meals whose foods can't absorb it to meals whose foods can
// (scalable foods with headroom under their portion caps; unit foods and
// capped condiments/produce absorb little). Meal targets stay within
// floors/ceilings around their even split so no meal gets gutted or
// stuffed, and the best iteration by day macro error + portion penalty
// wins. When the selected foods genuinely can't reach the day targets,
// the result says which macro is short/over and what kind of food to
// add or trim instead of prescribing absurd portions.

const DAY_MACROS = [
  { key: "p", mealKey: "mealP", dailyKey: "proteinG", label: "protein" },
  { key: "c", mealKey: "mealC", dailyKey: "carbG", label: "carbs" },
  { key: "f", mealKey: "mealF", dailyKey: "fatG", label: "fat" },
];

function normalizeDailyTargets(dailyTargets = {}) {
  const num = (...vals) => {
    for (const v of vals) if (Number(v) > 0) return Number(v);
    return 0;
  };
  const proteinG = num(dailyTargets.proteinG, dailyTargets.protein, dailyTargets.p);
  const carbG = num(dailyTargets.carbG, dailyTargets.carbs, dailyTargets.carb, dailyTargets.c);
  const fatG = num(dailyTargets.fatG, dailyTargets.fat, dailyTargets.f);
  const fiberG = num(dailyTargets.fiberG, dailyTargets.fiber, dailyTargets.fi);
  const calories = num(dailyTargets.calories, dailyTargets.kcal, dailyTargets.cal) ||
    proteinG * 4 + carbG * 4 + fatG * 9;
  return { calories, proteinG, carbG, fatG, fiberG };
}

// Per-meal target bounds around the even (pctOfDay) split. Protein/carbs
// keep at least 60% of their even share; fat can mostly leave a meal
// (pre/post-workout) but not vanish from the target entirely. Ceilings
// let a meal take on roughly double its share when its foods are the
// ones that can absorb a macro.
function mealTargetBounds(meals, daily) {
  return meals.map((meal) => {
    const pct = clamp(meal?.pctOfDay, 0, 100);
    const bounds = {};
    for (const { key, dailyKey } of DAY_MACROS) {
      const even = (daily[dailyKey] * pct) / 100;
      if (pct <= 0 || daily[dailyKey] <= 0) {
        bounds[key] = { even, lo: 0, hi: 0 };
      } else if (key === "f") {
        bounds[key] = { even, lo: Math.min(even, Math.max(1.5, even * 0.25)), hi: Math.max(even * 2.4, even + 15) };
      } else if (key === "c") {
        bounds[key] = { even, lo: even * 0.6, hi: Math.max(even * 2.1, even + 40) };
      } else {
        bounds[key] = { even, lo: even * 0.6, hi: Math.max(even * 1.8, even + 30) };
      }
    }
    return bounds;
  });
}

// How many grams of each macro a meal could plausibly gain/lose from its
// current portions: headroom to the hard cap (discounted past the soft
// cap, and for unit foods that only move in whole/half servings -- a
// banana or tortilla is not a carb dial, while eggs/scoops/slices move
// in smaller steps), times each food's macro density. Locked extras and
// foods already at their cap absorb ~nothing.
const UNIT_LOCKED = new Set(["banana", "apple", "bagel", "tortilla", "treat", "cup", "potato"]);
function absorbCapacity(meal, result, foodLookup, dayDiff = null, daily = null) {
  const up = { p: 0, c: 0, f: 0 };
  const down = { p: 0, c: 0, f: 0 };
  const gramsById = new Map((result?.foods || []).map((f) => [f.foodId, f.grams]));
  for (const { foodId, food } of selectedMealFoods(meal, foodLookup).selected) {
    const profile = portionProfile(food);
    const g = gramsById.get(foodId) || 0;
    const unitDiscount = !profile.serving ? 1 : UNIT_LOCKED.has(profile.unit) ? 0.3 : 0.65;
    const belowSoft = Math.max(0, Math.min(profile.hardMaxG, profile.softMaxG) - g);
    const aboveSoft = Math.max(0, profile.hardMaxG - Math.max(g, profile.softMaxG));
    const upGrams = (belowSoft + 0.45 * aboveSoft) * unitDiscount * (g > 0 ? 1 : 0.5);
    const downGrams =
      (Math.max(0, g - profile.softMaxG) +
        0.8 * Math.max(0, Math.min(g, profile.softMaxG) - profile.minG)) *
      (profile.serving ? Math.max(unitDiscount, 0.7) : 1);
    for (const { key, dailyKey } of DAY_MACROS) {
      // Cross-macro contamination: beef "absorbs" protein but drags fat
      // with it, rice absorbs protein only by dragging lots of carbs.
      // Discount a food's capacity for a macro when its other macros are
      // already over the day target (up) or already short (down, where
      // trimming the food would deepen that shortfall). Lean/clean
      // sources (whey for protein, rice for carbs, oil for fat) keep
      // full capacity.
      let upFactor = 1;
      let downFactor = 1;
      if (dayDiff && daily && macro(food, key) > 0 && daily[dailyKey] > 0) {
        let upPenalty = 0;
        let downPenalty = 0;
        for (const other of DAY_MACROS) {
          if (other.key === key || daily[other.dailyKey] <= 0) continue;
          const ratio =
            (macro(food, other.key) / daily[other.dailyKey]) /
            (macro(food, key) / daily[dailyKey]);
          const severity = Math.min(1, Math.abs(dayDiff[other.key]) / (0.05 * daily[other.dailyKey]));
          if (dayDiff[other.key] > 0) upPenalty += ratio * severity;
          else if (dayDiff[other.key] < 0) downPenalty += ratio * severity;
        }
        upFactor = 1 / (1 + 0.6 * upPenalty);
        downFactor = 1 / (1 + 0.6 * downPenalty);
      }
      up[key] += upGrams * macro(food, key) * upFactor;
      down[key] += downGrams * macro(food, key) * downFactor;
    }
  }
  return { up, down };
}

// Macro totals if every selected food sat at its soft cap (+ locked
// extras). A meal target above this can only be met with over-soft
// portions (2 tortillas, 240g cantaloupe), so solveDay sheds that excess
// target to meals with soft-cap headroom even when the day total is
// already close -- day-diff rebalancing alone would leave the absurd
// portions in place because the meal "hit" its target.
function softCapMacros(meal, foodLookup) {
  const { selected, locked } = selectedMealFoods(meal, foodLookup);
  const totals = { p: locked.p, c: locked.c, f: locked.f };
  for (const { food } of selected) {
    const { softMaxG } = portionProfile(food);
    for (const { key } of DAY_MACROS) totals[key] += softMaxG * macro(food, key);
  }
  return totals;
}

// Split `need` (signed grams) across meals proportional to weights,
// respecting each meal's room to its floor/ceiling (water-filling).
function distributeNeed(need, weights, rooms) {
  const deltas = new Array(weights.length).fill(0);
  const sign = Math.sign(need);
  let remaining = Math.abs(need);
  if (!sign || remaining <= 0) return deltas;
  let active = weights.map((w, i) => i).filter((i) => rooms[i] > 1e-9);
  while (remaining > 1e-9 && active.length) {
    const weightSum = active.reduce((a, i) => a + Math.max(0, weights[i]), 0);
    const share = (i) => (weightSum > 0 ? Math.max(0, weights[i]) / weightSum : 1 / active.length);
    let spent = 0;
    const next = [];
    for (const i of active) {
      const roomLeft = rooms[i] - Math.abs(deltas[i]);
      const alloc = Math.min(roomLeft, remaining * share(i));
      deltas[i] += sign * alloc;
      spent += alloc;
      if (roomLeft - alloc > 1e-9) next.push(i);
    }
    remaining -= spent;
    if (spent <= 1e-12) break;
    active = next;
  }
  return deltas;
}

// Leaner swaps for when the chosen foods can't fit the fat budget
// (advanced-level low fat + 93/7 beef and whole eggs is the classic
// case). Matched on the foods actually present, ranked by how much fat
// each contributes to the solved day, so the suggestion names the
// specific swap instead of a generic "eat leaner".
const LEAN_SWAP_RULES = [
  { match: /(peanut|almond|cashew|nut) butter/, skip: /powdered/, swap: "powdered peanut butter" },
  { match: /\begg/, skip: /egg white|whites|substitute/, swap: "egg whites (keep one whole egg for flavor if you like)" },
  { match: /\bbeef\b/, skip: /99\s*%/, swap: "99% lean ground turkey or chicken breast" },
  { match: /ground turkey/, skip: /99\s*%/, swap: "99% lean ground turkey or chicken breast" },
  { match: /salmon|mackerel|sardine/, swap: "white fish (cod or tilapia) or tuna in water" },
  { match: /cheese/, skip: /cottage|fat[-\s]?free|nonfat|low[-\s]?fat|reduced/, swap: "fat-free Greek yogurt or low-fat cottage cheese" },
  { match: /bacon|sausage/, skip: /turkey|chicken/, swap: "turkey bacon or lean deli ham" },
  { match: /chicken.*(thigh|dark|skin)|(thigh|dark meat).*chicken/, swap: "chicken breast" },
  { match: /\bpork\b/, skip: /tenderloin/, swap: "pork tenderloin or chicken breast" },
  { match: /yogurt/, skip: /fat[-\s]?free|nonfat|0\s*%|low[-\s]?fat/, swap: "fat-free Greek yogurt" },
  { match: /whole milk|heavy cream|half[-\s]and[-\s]half/, swap: "skim milk or fat-free Greek yogurt" },
  { match: /\b(butter|olive oil|vegetable oil|canola oil|coconut oil|mayonnaise|mayo)\b/, skip: /light|spray|powdered/, swap: "cooking spray, light mayo, mustard or hot sauce" },
  { match: /\b(almonds?|walnuts?|cashews?|pecans?|peanuts?|mixed nuts)\b/, skip: /butter|powdered/, swap: "a smaller nut portion, or powdered peanut butter / air-popped popcorn" },
  { match: /avocado/, swap: "a half portion of avocado" },
];

// Foods present in the solved day (scalable portions + locked extras)
// with the fat each contributes, matched to a leaner swap. Only foods
// contributing a meaningful amount of fat are named.
export function leanFatSwaps(results, foodLookup = {}, meals = []) {
  const present = new Map();
  const add = (name, grams, food) => {
    if (!name || !(grams > 0)) return;
    const fatG = grams * macro(food, "f");
    const prev = present.get(name);
    if (prev) prev.fatG += fatG;
    else present.set(name, { name, fatG, density: macro(food, "f") });
  };
  for (const r of results || []) {
    for (const f of r.foods || []) add(f.name, f.grams, foodLookup[f.foodId]);
  }
  for (const meal of meals || []) {
    for (const e of meal?.extras || []) {
      if (!e.locked) continue;
      const food = e.p != null ? e : foodLookup[e.food];
      if (food) add(food.name || e.name, Math.max(0, Number(e.grams) || 0), food);
    }
  }
  const swaps = [];
  const seenSwaps = new Set();
  const ranked = [...present.values()]
    .filter((f) => f.fatG >= 2.5 || (f.density >= 0.08 && f.fatG >= 1.5))
    .sort((a, b) => b.fatG - a.fatG);
  for (const f of ranked) {
    const name = f.name.toLowerCase();
    const rule = LEAN_SWAP_RULES.find((r) => r.match.test(name) && !(r.skip && r.skip.test(name)));
    if (!rule || seenSwaps.has(rule.swap)) continue;
    seenSwaps.add(rule.swap);
    swaps.push({ food: f.name, swap: rule.swap, fatG: Math.round(f.fatG * 10) / 10 });
    if (swaps.length >= 3) break;
  }
  return swaps;
}

// Fat the day would carry if every selected food sat at its minimum
// sensible portion (plus locked extras). Above the fat target, the
// chosen foods bust the budget before portions even grow to meet
// protein/carbs -- a food-choice problem, not a portion problem.
function minPortionFatG(meals, foodLookup) {
  let total = 0;
  for (const meal of meals || []) {
    const { selected, locked } = selectedMealFoods(meal, foodLookup);
    total += locked.f;
    for (const { food } of selected) total += portionProfile(food).minG * macro(food, "f");
  }
  return total;
}

function daySuggestion(achieved, diff, daily, results, foodLookup, meals = []) {
  const tol = {
    p: Math.max(3, daily.proteinG * 0.02),
    c: Math.max(3, daily.carbG * 0.02),
    f: Math.max(2, daily.fatG * 0.03),
    kcal: Math.max(35, daily.calories * 0.015),
    fi: Math.max(3, daily.fiberG * 0.1),
  };
  const short = (k) => diff[k] < -tol[k];
  const over = (k) => diff[k] > tol[k];
  const fiberShort = daily.fiberG > 0 && diff.fi < -tol.fi;
  // Fat more than ~5g over target always earns the leaner-swap warning,
  // even when a large fat target makes 5g fall inside the % tolerance.
  const fatOverBudget = diff.f > 5;
  if (!short("p") && !over("p") && !short("c") && !over("c") && !short("f") && !over("f") &&
      !fatOverBudget && !short("kcal") && !over("kcal") && !fiberShort) {
    return null;
  }
  const hasFoods = results.some((r) => (r.foods || []).length);
  if (!hasFoods) return "Add foods to at least one meal — with no foods selected the day targets can't be reached.";

  const issues = [];
  for (const { key, label } of DAY_MACROS) {
    if (short(key)) issues.push(`${Math.round(-diff[key])}g short on ${label}`);
    else if (over(key) || (key === "f" && fatOverBudget)) issues.push(`${Math.round(diff[key])}g over on ${label}`);
  }
  if (fiberShort) issues.push(`${Math.round(-diff.fi)}g short on fiber`);
  if (!issues.length && (short("kcal") || over("kcal"))) {
    issues.push(`${Math.round(Math.abs(diff.kcal))} kcal ${short("kcal") ? "short" : "over"}`);
  }

  // Foods can't fit the fat budget: over by >5g, or fat-heavy foods at
  // even their minimum portions already bust it. Name leaner swaps for
  // the foods actually chosen (beef -> 99% lean turkey/chicken breast,
  // whole eggs -> egg whites, ...).
  const bustsAtMinPortions = daily.fatG > 0 && meals.length > 0 && minPortionFatG(meals, foodLookup) > daily.fatG;
  const swaps =
    fatOverBudget || (over("f") && bustsAtMinPortions) || (short("p") && over("f"))
      ? leanFatSwaps(results, foodLookup, meals)
      : [];
  const swapAdvice = swaps.length
    ? `these foods don't fit a ${Math.round(daily.fatG)}g fat budget — leaner swaps that keep the protein: ${swaps
        .map((s) => `${s.food} → ${s.swap}`)
        .join("; ")}${
        daily.fatG <= 65
          ? " — or raise the fat target and trade carbs for it (the fat floor is a minimum, not a target; 75–85g of fat suits many people)"
          : ""
      }`
    : null;

  const advice = [];
  if (short("p") && over("f")) {
    advice.push(
      swapAdvice ||
        "supplement the selected foods with a lean protein (protein powder, tofu, egg whites, chicken or deli turkey) or swap a fattier protein for a leaner one, and trim added fats/sauces — the current foods can't add protein without adding fat"
    );
  } else if (short("p")) {
    advice.push("supplement the selected foods with a lean protein food (or a larger protein portion)");
  } else if (over("p")) {
    advice.push("trim the largest protein portions (or drop a whey scoop)");
  }
  if (short("c")) {
    advice.push("supplement the selected foods with a scalable carb (rice, pasta, oats, cereal, potato or bread) — produce and unit carbs are portion-capped and can't absorb much more");
  } else if (over("c")) {
    advice.push("trim scalable carbs (rice/pasta/cereal/oats) or drop a unit carb");
  }
  if (short("f")) {
    advice.push("supplement the selected foods with a fat source (oil, nuts, nut butter, avocado, cheese or a fattier protein) — the current foods are too lean to reach the fat target");
  } else if ((over("f") || fatOverBudget) && !short("p")) {
    advice.push(swapAdvice || "trim added fats/sauces or swap a fattier protein for a leaner one");
  }
  if (fiberShort) advice.push("supplement the selected foods with a high-fiber food (legumes, vegetables, oats, berries or a high-fiber tortilla)");
  if (!advice.length && short("kcal")) advice.push("supplement the selected foods with a scalable carb or fat source");
  if (!advice.length && over("kcal")) advice.push("trim scalable carbs or added fats");

  const capped = [];
  for (const r of results) {
    for (const f of r.foods || []) {
      const profile = portionProfile(foodLookup[f.foodId]);
      if (f.grams >= profile.hardMaxG * 0.98 && f.name && !capped.includes(f.name)) capped.push(f.name);
    }
  }
  let text = `Day is ${issues.join(" and ")}.`;
  if (advice.length) {
    const joined = advice.join("; ");
    text += ` ${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
  }
  if (capped.length) text += ` Portions already at their caps: ${capped.slice(0, 4).join(", ")}.`;
  return text;
}

// meals: same shape as solveMeal (pctOfDay, proteinFood/carbFood/fatFood,
// extras, optional time/name/id). dailyTargets: computeDailyTargets shape
// { calories, proteinG, carbG, fatG, fiberG }. opts: { trainingTime,
// carbTiming, iterations = 8, step = 0.95 }.
// Returns { meals, achieved, diff, exact, suggestion, targets, iterations,
// score } where meals[i] is the solveMeal result for that meal
// (foods/grams, achieved, diff vs its rebalanced target) plus id/name and
// `targets` { mealP, mealC, mealF, mealFi }; achieved/diff are day totals
// incl. fi + kcal (and micros on achieved); `targets` is the normalized
// daily target; exact means within ~2% on P/C, ~3% on fat, ~1.5% on kcal
// and fiber not materially short; suggestion is null when exact,
// otherwise a plain-language explanation of which macro/fiber is
// short/over and what food to supplement with or trim.
export function solveDay(meals, dailyTargets, foodLookup = {}, opts = {}) {
  const mealList = Array.isArray(meals) ? meals : [];
  const daily = normalizeDailyTargets(dailyTargets);
  const bounds = mealTargetBounds(mealList, daily);
  const iterations = Math.min(12, Math.max(0, Math.round(Number(opts.iterations ?? 8)) || 0));
  const step = clamp(opts.step ?? 0.95, 0.1, 1);

  const initial = computeMealTargets(mealList, daily, opts);
  let targets = initial.map((t, i) => ({
    mealP: clamp(t.mealP, bounds[i].p.lo, bounds[i].p.hi),
    mealC: clamp(t.mealC, bounds[i].c.lo, bounds[i].c.hi),
    mealF: clamp(t.mealF, bounds[i].f.lo, bounds[i].f.hi),
    // Fiber share stays at the pct split; it's a soft floor per meal,
    // not rebalanced like P/C/F.
    mealFi: (daily.fiberG * clamp(mealList[i]?.pctOfDay, 0, 100)) / 100,
  }));

  const evaluate = (mealTargets) => {
    const results = mealList.map((meal, i) => solveMeal(meal, null, foodLookup, mealTargets[i]));
    const achieved = { p: 0, c: 0, f: 0, fi: 0, kcal: 0, micros: { na: 0, k: 0, ca: 0, fe: 0, vc: 0, vd: 0 } };
    let portion = 0;
    let mealMiss = 0;
    results.forEach((r, i) => {
      // A meal far from its own target (eggs asked for 47g protein,
      // delivering 28g) is a worse plan than the same day totals with
      // targets each meal can actually meet.
      if (r.diff) {
        for (const { mealKey, key } of DAY_MACROS) {
          mealMiss += (r.diff[key] / Math.max(mealTargets[i][mealKey], 20)) ** 2;
        }
      }
      // A meal with only locked extras (or no foods) still contributes
      // its locked macros to the day.
      const a = r.achieved || { ...selectedMealFoods(mealList[i], foodLookup).locked, micros: null };
      achieved.p += a.p || 0;
      achieved.c += a.c || 0;
      achieved.f += a.f || 0;
      achieved.fi += a.fi || 0;
      if (a.micros) for (const k of Object.keys(achieved.micros)) achieved.micros[k] += a.micros[k] || 0;
      for (const f of r.foods || []) portion += portionPenalty(f.grams, portionProfile(foodLookup[f.foodId]));
    });
    achieved.kcal = achieved.p * 4 + achieved.c * 4 + achieved.f * 9;
    const diff = {
      p: achieved.p - daily.proteinG,
      c: achieved.c - daily.carbG,
      f: achieved.f - daily.fatG,
      fi: achieved.fi - daily.fiberG,
      kcal: achieved.kcal - daily.calories,
    };
    const rel = (d, t) => d / Math.max(t, 1);
    let score =
      rel(diff.p, daily.proteinG) ** 2 +
      rel(diff.c, daily.carbG) ** 2 +
      rel(diff.f, daily.fatG) ** 2 +
      0.5 * rel(diff.kcal, daily.calories) ** 2 +
      portion * 0.3 +
      mealMiss * 0.03;
    if (daily.fiberG > 0) {
      score += (diff.fi < 0 ? 0.8 : 0.02) * rel(diff.fi, daily.fiberG) ** 2;
    }
    // Prefer staying near the requested splits/carb timing when the day
    // fit is otherwise equal.
    mealTargets.forEach((t, i) => {
      for (const { key, mealKey } of DAY_MACROS) {
        score += 0.002 * ((t[mealKey] - initial[i][mealKey]) / Math.max(bounds[i][key].even, 10)) ** 2;
      }
    });
    return { results, achieved, diff, score, targets: mealTargets.map((t) => ({ ...t })) };
  };

  const softCaps = mealList.map((meal) => softCapMacros(meal, foodLookup));
  let current = evaluate(targets);
  let best = current;
  let iterationsRun = 0;
  // No early exit on an exact day total: the first exact iteration often
  // got there with strained portions (2 tortillas, 1.5 bananas), and
  // later iterations trade those for sane plates at the same totals.
  // Best-by-score keeps whichever iteration actually balances both.
  for (let iter = 0; iter < iterations; iter++) {
    const capacities = mealList.map((meal, i) =>
      absorbCapacity(meal, current.results[i], foodLookup, current.diff, daily)
    );
    const next = targets.map((t) => ({ ...t }));
    let maxChange = 0;
    for (const { key, mealKey, dailyKey } of DAY_MACROS) {
      // 1) Shed target a meal can only meet past its foods' soft caps --
      //    or is simply missing by a lot (lunch asked for 84g protein,
      //    delivering 66g because the fat budget binds first) -- to
      //    meals with soft-cap headroom / absorb capacity (net-zero).
      const shed = targets.map((t, i) => {
        const achieved = current.results[i]?.achieved?.[key] ?? 0;
        const miss = t[mealKey] - achieved - Math.max(2, t[mealKey] * 0.08);
        return Math.min(
          Math.max(0, t[mealKey] - softCaps[i][key], miss),
          Math.max(0, t[mealKey] - bounds[i][key].lo)
        ) * 0.6;
      });
      const totalShed = shed.reduce((a, v) => a + v, 0);
      if (totalShed > 0.1) {
        const headroom = targets.map((t, i) => Math.max(0, softCaps[i][key] - t[mealKey]));
        const weights = headroom.map((h, i) => (shed[i] > 0 ? 0 : h + 0.5 * capacities[i].up[key]));
        const rooms = weights.map((w, i) =>
          Math.min(headroom[i] + capacities[i].up[key], bounds[i][key].hi - next[i][mealKey])
        );
        const gains = distributeNeed(totalShed, weights, rooms);
        const gained = gains.reduce((a, v) => a + v, 0);
        const shedScale = gained > 0 ? gained / totalShed : 0;
        shed.forEach((s, i) => { next[i][mealKey] -= s * shedScale; });
        gains.forEach((g, i) => {
          next[i][mealKey] += g;
          maxChange = Math.max(maxChange, Math.abs(g), shed[i] * shedScale);
        });
      }
      // 2) Move the day-level miss to meals whose foods can absorb it.
      const need = daily[dailyKey] - current.achieved[key];
      if (Math.abs(need) < 0.25) continue;
      const weights = capacities.map(
        (cap, i) => cap[need > 0 ? "up" : "down"][key] + 0.002 * Math.max(bounds[i][key].even, 1)
      );
      const rooms = next.map((t, i) =>
        need > 0 ? bounds[i][key].hi - t[mealKey] : t[mealKey] - bounds[i][key].lo
      );
      const deltas = distributeNeed(need * step, weights, rooms);
      deltas.forEach((d, i) => {
        next[i][mealKey] += d;
        maxChange = Math.max(maxChange, Math.abs(d));
      });
    }
    if (maxChange < 0.05) break;
    targets = next;
    current = evaluate(targets);
    iterationsRun++;
    if (current.score < best.score) best = current;
  }

  const suggestion = daySuggestion(best.achieved, best.diff, daily, best.results, foodLookup, mealList);
  return {
    meals: best.results.map((r, i) => ({
      ...r,
      id: mealList[i]?.id ?? null,
      name: mealList[i]?.name ?? null,
      targets: best.targets[i],
    })),
    achieved: best.achieved,
    diff: best.diff,
    exact: suggestion === null,
    suggestion,
    targets: daily,
    iterations: iterationsRun,
    score: best.score,
  };
}
