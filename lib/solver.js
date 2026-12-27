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
  else if (p >= 0.15) inferred = { minG: 60, softMaxG: 300, hardMaxG: 420 }; // meats
  else inferred = { minG: 40, softMaxG: 350, hardMaxG: 520 }; // produce, cooked grains, dairy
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
  };
}

// Cost of an amount, in the same units as weighted macro error (a 5% miss
// on all three macros costs ~0.0075). Exceeding the soft max by half costs
// ~0.01 -- worth a small macro miss, not a big one.
function portionPenalty(x, profile) {
  if (x <= 0) return 0.015; // selected but absent: the plate should include it
  let cost = 0;
  if (x > profile.softMaxG) cost += ((x - profile.softMaxG) / profile.softMaxG)     ** 2 * 0.8;
  if (profile.serving && x >= profile.serving * 0.6) {
    const step = profile.serving * profile.unitStep;
    const nearest = Math.max(step, Math.round(x / step) * step);
    // Strong enough to land on whole units (1 or 2 tortillas, not 1.7);
    // scaled down for small servings (a half slice of deli turkey is fine).
    cost += ((x - nearest) / profile.serving) ** 2 * 0.6 * Math.min(1, profile.serving / 50);
  }
  return cost;
}

// columns: array of [p,c,f] per gram; target: [P,C,F]; weights per macro.
// Exact search over bound states (absent / free / at-min / at-max per food,
// <= 64 combos for 3 foods), solving weighted least squares for the free
// variables in each state and scoring macro error + portion penalty.
function portionSolve(columns, target, weights, profiles, fixed = {}) {
  const n = columns.length;
  const macroCost = (x) =>
    weights.reduce((sum, w, r) => {
      const achieved = columns.reduce((a, col, i) => a + col[r] * x[i], 0);
      return sum + (w * (achieved - target[r])) ** 2;
    }, 0);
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
  // Snap pass: the continuous optimum rarely lands on whole unit foods
  // (1.7 tortillas), and bound-state enumeration never evaluates exactly
  // 2 tortillas with the rest re-solved. Try the nearest serving
  // multiples for each unit food and keep any that lower total cost.
  if (!Object.keys(fixed).length) {
    // Joint snap: try floor/ceil serving multiples for ALL unit foods
    // together (eggs+bagel+cantaloupe), re-solving the rest each time.
    const unitIdx = profiles.map((pr,i)=>pr.serving&&best.x[i]>0?i:-1).filter(i=>i>=0);
    const candLists = unitIdx.map(i=>{
      const step=profiles[i].serving*profiles[i].unitStep;
      return [...new Set([Math.floor(best.x[i]/step)*step,Math.ceil(best.x[i]/step)*step])]
        .filter(v=>v>=profiles[i].minG&&v<=profiles[i].hardMaxG);
    });
    const combos = candLists.reduce((a,l)=>a*Math.max(1,l.length),1);
    for(let code=0;code<combos;code++){
      let tmp=code; const fx={};
      unitIdx.forEach((i,k)=>{const l=candLists[k]; if(l.length) fx[i]=l[tmp%l.length]; tmp=Math.floor(tmp/Math.max(1,l.length));});
      if(!Object.keys(fx).length) continue;
      const trial=portionSolve(columns,target,weights,profiles,fx);
      if(trial.cost<best.cost) best=trial;
    }
  }
  return best;
}

const macro = (food, k) => Math.max(0, Number(food?.[k]) || 0);

export function solveMeal(meal, dailyTargets, foodLookup, mealTargetsOverride) {
  if (!meal || (!mealTargetsOverride && !dailyTargets)) return { error: "missing_targets", mealP: 0, mealC: 0, mealF: 0 };
  const pct = clamp(meal.pctOfDay, 0, 100);
  const mealP = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealP : ((Number(dailyTargets.proteinG) || 0) * pct) / 100) || 0);
  const mealC = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealC : ((Number(dailyTargets.carbG) || 0) * pct) / 100) || 0);
  const mealF = Math.max(0, Number(mealTargetsOverride ? mealTargetsOverride.mealF : ((Number(dailyTargets.fatG) || 0) * pct) / 100) || 0);

  // Extras are scalable by the solver by default -- fixing them forced
  // primaries to extremes (480g cantaloupe to compensate a fixed bagel).
  // Only extras explicitly locked (e.locked) stay fixed-quantity.
  let extraP = 0, extraC = 0, extraF = 0, extraFi = 0;
  const scalableExtras = [];
  (meal.extras || []).forEach((e, extraIndex) => {
    const base = e.p != null ? e : foodLookup[e.food];
    if (!base) return;
    const food = { ...foodLookup[e.food], ...base, name: base.name || foodLookup[e.food]?.name };
    if (e.locked) {
      const grams = Math.max(0, Number(e.grams) || 0);
      extraP += macro(food, "p") * grams;
      extraC += macro(food, "c") * grams;
      extraF += macro(food, "f") * grams;
      extraFi += macro(food, "fi") * grams;
    } else if (e.food) {
      scalableExtras.push({ role: e.section || "carb", foodId: e.food, food, extraIndex });
    }
  });

  // Selected primaries, any subset of slots; same food picked twice merges.
  const selected = [];
  for (const role of ["protein", "carb", "fat"]) {
    const id = meal[`${role}Food`];
    const food = id ? foodLookup[id] : null;
    if (!food) continue;
    if (!selected.some((s) => s.foodId === id)) selected.push({ role, foodId: id, food });
  }
  for (const ex of scalableExtras) if (!selected.some((s2) => s2.foodId === ex.foodId)) selected.push(ex);
  if (!selected.length) return { error: "missing_food", mealP, mealC, mealF };

  const target = [mealP - extraP, mealC - extraC, mealF - extraF];
  // Floor the denominator: a near-zero macro target (e.g. fat shifted away
  // from a pre-workout meal) must not make a few grams of it outweigh a
  // huge miss on the meal's main macro.
  const weights = [mealP, mealC, mealF].map((t) => 1 / Math.max(Math.abs(t), 20));
  const columns = selected.map(({ food }) => [macro(food, "p"), macro(food, "c"), macro(food, "f")]);
  const profiles = selected.map(({ food }) => portionProfile(food));
  const grams = portionSolve(columns, target, weights, profiles).x;

  const foods = selected.map((s, i) => ({
    role: s.role,
    extraIndex: s.extraIndex ?? null,
    foodId: s.foodId,
    name: s.food.name,
    grams: grams[i],
    unit: profiles[i].unit,
    serving: profiles[i].serving,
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
