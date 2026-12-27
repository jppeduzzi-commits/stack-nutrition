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
const PACKAGED_EXCEPTIONS = {
  protein: [
    { id: "whey_protein_powder", name: "Whey protein powder", p: 0.8, c: 0.08, f: 0.02, fi: 0 },
    { id: "egg_whole_large", name: "Egg, whole, large", p: 0.126, c: 0.007, f: 0.095, fi: 0 },
    { id: "egg_boiled", name: "Egg, boiled (hard-boiled)", p: 0.126, c: 0.011, f: 0.106, fi: 0 },
    { id: "egg_scrambled", name: "Egg, scrambled", p: 0.1, c: 0.016, f: 0.11, fi: 0 },
    { id: "egg_fried", name: "Egg, fried", p: 0.136, c: 0.008, f: 0.148, fi: 0 },
    { id: "egg_white", name: "Egg white", p: 0.109, c: 0.007, f: 0.002, fi: 0 },
    { id: "chicken_breast_cooked", name: "Chicken breast, cooked", p: 0.31, c: 0, f: 0.036, fi: 0 },
    { id: "ground_beef_93_cooked", name: "Ground beef 93% lean, cooked", p: 0.26, c: 0, f: 0.1, fi: 0 },
    { id: "greek_yogurt_nonfat", name: "Greek yogurt, plain, nonfat", p: 0.1, c: 0.036, f: 0.004, fi: 0 },
  ],
  carb: [
    { id: "flour_tortilla", name: "Flour tortilla", p: 0.08, c: 0.5, f: 0.07, fi: 0.03 },
    { id: "oats_rolled_dry", name: "Oats, rolled, dry", p: 0.132, c: 0.676, f: 0.069, fi: 0.101 },
    { id: "rice_white_cooked", name: "Rice, white, cooked", p: 0.027, c: 0.28, f: 0.003, fi: 0.004 },
    { id: "potato_cooked", name: "Potato, cooked", p: 0.02, c: 0.21, f: 0.001, fi: 0.022 },
    { id: "banana", name: "Banana", p: 0.011, c: 0.228, f: 0.003, fi: 0.026 },
    { id: "broccoli_raw", name: "Broccoli, raw", p: 0.028, c: 0.066, f: 0.004, fi: 0.026 },
    { id: "cantaloupe_raw", name: "Cantaloupe, raw", p: 0.008, c: 0.082, f: 0.002, fi: 0.009 },
  ],
  fat: [
    { id: "olive_oil", name: "Olive oil", p: 0, c: 0, f: 1.0, fi: 0 },
    { id: "walnuts", name: "Walnuts", p: 0.152, c: 0.137, f: 0.652, fi: 0.067 },
    { id: "peanut_butter", name: "Peanut butter", p: 0.25, c: 0.2, f: 0.5, fi: 0.06 },
  ],
  extra: [],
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
