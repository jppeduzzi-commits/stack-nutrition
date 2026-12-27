// Real whole-food macro database, generated from USDA FoodData Central
// Foundation Foods (CC0 public domain) via usda_to_stack_nutrition.py.
// p/c/f are grams of that macro per gram of food.
//
// Foundation Foods has no pure-fat or protein-powder entries (oils and
// supplements aren't "foundation" ingredients), so a couple of packaged
// exceptions are added by hand per the spec's whey-protein-powder allowance.

import usdaFoods from "./usda-foods.json";

// p/c/f/fi are grams per gram of food. Staples the USDA foundation list
// buries or misses (whole egg, tortilla) plus fiber values for common
// cut foods, since the generated USDA table carries no fiber column.
// Portion metadata drives the sensible-portion solver: `serving`/`unit`
// for unit foods (1 bagel, 2 eggs, 1 tortilla -- not 173g of bagel),
// minG/softMaxG/hardMaxG for realistic per-meal amounts. `micros` are
// per-gram estimates (na/k/ca/vc in mg, fe in mg, vd in mcg) from typical
// USDA values for these staples; foods without micros simply don't
// contribute to micronutrient totals (shown as partial data in the UI).
const PACKAGED_EXCEPTIONS = {
  protein: [
    { id: "whey_protein_powder", name: "Whey protein powder", p: 0.8, c: 0.08, f: 0.02, fi: 0, serving: 30, unit: "scoop", unitStep: 0.5, minG: 15, softMaxG: 60, hardMaxG: 95, micros: { na: 2.0, k: 4.0, ca: 4.0, fe: 0.005, vc: 0, vd: 0 } },
    { id: "egg_whole_large", name: "Egg, whole, large", p: 0.126, c: 0.007, f: 0.095, fi: 0, serving: 50, unit: "egg", minG: 50, softMaxG: 250, hardMaxG: 350, micros: { na: 1.24, k: 1.38, ca: 0.56, fe: 0.0175, vc: 0, vd: 0.022 } },
    { id: "egg_boiled", name: "Egg, boiled (hard-boiled)", p: 0.126, c: 0.011, f: 0.106, fi: 0, serving: 50, unit: "egg", minG: 50, softMaxG: 250, hardMaxG: 350, micros: { na: 1.24, k: 1.26, ca: 0.5, fe: 0.012, vc: 0, vd: 0.022 } },
    { id: "egg_scrambled", name: "Egg, scrambled", p: 0.1, c: 0.016, f: 0.11, fi: 0, serving: 50, unit: "egg", unitStep: 0.5, minG: 50, softMaxG: 300, hardMaxG: 400, micros: { na: 1.45, k: 1.32, ca: 0.66, fe: 0.014, vc: 0, vd: 0.02 } },
    { id: "egg_fried", name: "Egg, fried", p: 0.136, c: 0.008, f: 0.148, fi: 0, serving: 50, unit: "egg", minG: 50, softMaxG: 250, hardMaxG: 350, micros: { na: 2.07, k: 1.32, ca: 0.58, fe: 0.018, vc: 0, vd: 0.022 } },
    { id: "egg_white", name: "Egg white", p: 0.109, c: 0.007, f: 0.002, fi: 0, serving: 33, unit: "egg white", unitStep: 0.5, minG: 33, softMaxG: 300, hardMaxG: 450, micros: { na: 1.66, k: 1.63, ca: 0.07, fe: 0.0008, vc: 0, vd: 0 } },
    { id: "chicken_breast_cooked", name: "Chicken breast, cooked", p: 0.31, c: 0, f: 0.036, fi: 0, minG: 60, softMaxG: 300, hardMaxG: 420, micros: { na: 0.74, k: 2.56, ca: 0.15, fe: 0.0104, vc: 0, vd: 0 } },
    { id: "ground_beef_93_cooked", name: "Ground beef 93% lean, cooked", p: 0.26, c: 0, f: 0.1, fi: 0, minG: 60, softMaxG: 280, hardMaxG: 400, micros: { na: 0.72, k: 3.18, ca: 0.18, fe: 0.026, vc: 0, vd: 0 } },
    { id: "deli_turkey_sliced", name: "Deli turkey, sliced", p: 0.179, c: 0.036, f: 0.018, fi: 0, serving: 28, unit: "slice", minG: 56, softMaxG: 170, hardMaxG: 260, micros: { na: 8.5, k: 2.5, ca: 0.1, fe: 0.008, vc: 0, vd: 0 } },
    { id: "greek_yogurt_nonfat", name: "Greek yogurt, plain, nonfat", p: 0.1, c: 0.036, f: 0.004, fi: 0, serving: 170, unit: "cup", unitStep: 0.5, minG: 85, softMaxG: 340, hardMaxG: 510, micros: { na: 0.36, k: 1.41, ca: 1.1, fe: 0.0007, vc: 0, vd: 0 } },
  ],
  carb: [
    { id: "bagel_plain", name: "Bagel, plain", p: 0.095, c: 0.505, f: 0.014, fi: 0.019, serving: 105, unit: "bagel", unitStep: 0.5, minG: 52, softMaxG: 115, hardMaxG: 215, micros: { na: 4.48, k: 1.1, ca: 0.6, fe: 0.032, vc: 0, vd: 0 } },
    { id: "flour_tortilla", name: "Flour tortilla (large wrap)", p: 0.08, c: 0.5, f: 0.07, fi: 0.03, serving: 95, unit: "tortilla", unitStep: 0.5, minG: 48, softMaxG: 105, hardMaxG: 150, micros: { na: 5.8, k: 1.2, ca: 0.9, fe: 0.02, vc: 0, vd: 0 } },
    { id: "rice_krispie_treat", name: "Rice Krispie treat", p: 0.045, c: 0.773, f: 0.091, fi: 0, serving: 22, unit: "treat", minG: 22, softMaxG: 45, hardMaxG: 66, micros: { na: 4.77, k: 0.3, ca: 0.2, fe: 0.025, vc: 0, vd: 0 } },
    { id: "rice_krispies_cereal", name: "Rice Krispies cereal", p: 0.075, c: 0.875, f: 0, fi: 0, serving: 40, unit: "serving", unitStep: 0.5, minG: 20, softMaxG: 90, hardMaxG: 140, micros: { na: 6.75, k: 0.3, ca: 0, fe: 0.2, vc: 0, vd: 0.05 } },
    { id: "oats_rolled_dry", name: "Oats, rolled, dry", p: 0.132, c: 0.676, f: 0.069, fi: 0.101, serving: 40, unit: "serving", unitStep: 0.5, minG: 20, softMaxG: 100, hardMaxG: 160, micros: { na: 0.02, k: 4.29, ca: 0.54, fe: 0.047, vc: 0, vd: 0 } },
    { id: "rice_white_cooked", name: "Rice, white, cooked", p: 0.027, c: 0.28, f: 0.003, fi: 0.004, minG: 60, softMaxG: 350, hardMaxG: 500, micros: { na: 0.01, k: 0.35, ca: 0.1, fe: 0.002, vc: 0, vd: 0 } },
    { id: "potato_cooked", name: "Potato, cooked", p: 0.02, c: 0.21, f: 0.001, fi: 0.022, serving: 150, unit: "potato", unitStep: 0.5, minG: 75, softMaxG: 350, hardMaxG: 500, micros: { na: 0.06, k: 4.21, ca: 0.12, fe: 0.008, vc: 0.13, vd: 0 } },
    { id: "banana", name: "Banana", p: 0.011, c: 0.228, f: 0.003, fi: 0.026, serving: 118, unit: "banana", unitStep: 0.5, minG: 59, softMaxG: 240, hardMaxG: 360, micros: { na: 0.01, k: 3.58, ca: 0.05, fe: 0.0026, vc: 0.087, vd: 0 } },
    { id: "peas_green_cooked", name: "Peas, green, cooked", p: 0.054, c: 0.156, f: 0.003, fi: 0.055, minG: 40, softMaxG: 200, hardMaxG: 320, micros: { na: 0.05, k: 2.44, ca: 0.25, fe: 0.015, vc: 0.4, vd: 0 } },
    { id: "broccoli_raw", name: "Broccoli, raw", p: 0.028, c: 0.066, f: 0.004, fi: 0.026, minG: 40, softMaxG: 300, hardMaxG: 450, micros: { na: 0.33, k: 3.16, ca: 0.47, fe: 0.0073, vc: 0.89, vd: 0 } },
    { id: "cantaloupe_raw", name: "Cantaloupe, raw", p: 0.008, c: 0.082, f: 0.002, fi: 0.009, serving: 160, unit: "cup", unitStep: 0.5, minG: 80, softMaxG: 320, hardMaxG: 500, micros: { na: 0.16, k: 2.67, ca: 0.09, fe: 0.0021, vc: 0.367, vd: 0 } },
  ],
  fat: [
    { id: "olive_oil", name: "Olive oil", p: 0, c: 0, f: 1.0, fi: 0, serving: 14, unit: "tbsp", unitStep: 0.5, minG: 5, softMaxG: 30, hardMaxG: 50, micros: { na: 0.02, k: 0.01, ca: 0.01, fe: 0.0006, vc: 0, vd: 0 } },
    { id: "walnuts", name: "Walnuts", p: 0.152, c: 0.137, f: 0.652, fi: 0.067, serving: 28, unit: "oz", unitStep: 0.5, minG: 14, softMaxG: 60, hardMaxG: 90, micros: { na: 0.02, k: 4.41, ca: 0.98, fe: 0.029, vc: 0.013, vd: 0 } },
    { id: "peanut_butter", name: "Peanut butter", p: 0.25, c: 0.2, f: 0.5, fi: 0.06, serving: 32, unit: "serving", unitStep: 0.5, minG: 16, softMaxG: 65, hardMaxG: 100, micros: { na: 4.59, k: 6.49, ca: 0.43, fe: 0.019, vc: 0, vd: 0 } },
    { id: "honey_mustard", name: "Honey mustard sauce", p: 0.01, c: 0.23, f: 0.3, fi: 0, serving: 30, unit: "serving", unitStep: 0.5, minG: 10, softMaxG: 40, hardMaxG: 70, micros: { na: 8.0, k: 0.6, ca: 0.2, fe: 0.005, vc: 0, vd: 0 } },
  ],
  extra: [
    { id: "tomato_raw", name: "Tomato, raw", p: 0.009, c: 0.039, f: 0.002, fi: 0.012, serving: 123, unit: "tomato", unitStep: 0.5, minG: 40, softMaxG: 250, hardMaxG: 400, micros: { na: 0.05, k: 2.37, ca: 0.1, fe: 0.0027, vc: 0.137, vd: 0 } },
    { id: "onion_raw", name: "Onion, raw", p: 0.011, c: 0.093, f: 0.001, fi: 0.017, minG: 20, softMaxG: 100, hardMaxG: 180, micros: { na: 0.04, k: 1.46, ca: 0.23, fe: 0.0021, vc: 0.074, vd: 0 } },
  ],
};

// Multi-word search: every typed word must appear in the name, so
// "chicken breast" finds "Chicken, breast, boneless, skinless, raw".
export function matchesQuery(name, query) {
  const hay = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const tokens = String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.every((t) => hay.includes(t));
}

// USDA "carbs by difference" is negative for a few meats; macros can't be
// below zero, and fiber is missing from the generated table (defaults 0).
const clean = (f) => ({
  ...f,
  p: Math.max(0, Number(f.p) || 0),
  c: Math.max(0, Number(f.c) || 0),
  f: Math.max(0, Number(f.f) || 0),
  fi: Math.max(0, Number(f.fi) || 0),
});

export const FOODS = {
  protein: [...PACKAGED_EXCEPTIONS.protein, ...usdaFoods.protein].map(clean),
  carb: [...PACKAGED_EXCEPTIONS.carb, ...usdaFoods.carb].map(clean),
  fat: [...PACKAGED_EXCEPTIONS.fat, ...usdaFoods.fat].map(clean),
  extra: [...PACKAGED_EXCEPTIONS.extra, ...usdaFoods.extra].map(clean),
};

export const FOOD_LOOKUP = Object.fromEntries(
  Object.values(FOODS).flat().map((f) => [f.id, f])
);

export function foodRole(id) {
  for (const [role, list] of Object.entries(FOODS)) {
    if (list.some((f) => f.id === id)) return role;
  }
  return null;
}
