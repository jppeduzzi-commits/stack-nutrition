import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTypedMeal, typedItemMacros } from "../lib/typeMeal.js";

// Stub list mirroring the real DB rows the parser targets (foods.js
// imports JSON that plain Node can't load). Also assert every id the
// parser can return actually exists in lib/foods.js.
const F = (id, name, p, c, f, serving, unit, extra = {}) => ({ id, name, p, c, f, fi: 0, serving, unit, curated: true, ...extra });
const ALL = [
  F("egg_boiled", "Egg, boiled (hard-boiled)", 0.126, 0.011, 0.106, 50, "egg"),
  F("egg_whole_large", "Egg, whole, large", 0.126, 0.007, 0.095, 50, "egg"),
  F("cantaloupe_raw", "Cantaloupe, raw", 0.008, 0.082, 0.002, 160, "cup"),
  F("strawberries_raw", "Strawberries, raw", 0.007, 0.077, 0.003, null, null, { softMaxG: 150 }),
  F("banana", "Banana", 0.011, 0.228, 0.003, 118, "banana"),
  F("chicken_breast_cooked", "Chicken breast, cooked", 0.31, 0, 0.036, null, null, { softMaxG: 300 }),
  F("rice_white_cooked", "Rice, white, cooked", 0.027, 0.28, 0.003, null, null, { softMaxG: 350 }),
  F("whey_protein_powder", "Whey protein powder", 0.8, 0.08, 0.02, 30, "scoop"),
  F("ground_beef_93_cooked", "Ground beef 93% lean, cooked", 0.26, 0, 0.1, null, null, { softMaxG: 280 }),
  F("mcd_mcdouble", "McDonald's McDouble", 22/145, 33/145, 20/145, 145, "sandwich"),
  F("mcd_fries_large", "McDonald's fries, large", 6/144, 65/144, 23/144, 144, "large fries"),
  F("mcd_shake_medium", "McDonald's milkshake, medium", 10/473, 86/473, 15/473, 473, "medium shake"),
  F("mcd_nugget", "McDonald's Chicken McNugget", 0.144, 0.156, 0.156, 16, "nugget"),
  F("chipotle_white_rice", "Chipotle white rice", 4/113, 40/113, 4/113, 113, "serving"),
  F("chipotle_black_beans", "Chipotle black beans", 8/113, 22/113, 2/113, 113, "serving"),
  F("chipotle_barbacoa", "Chipotle barbacoa", 24/113, 2/113, 7/113, 113, "serving"),
  F("chipotle_lettuce", "Chipotle lettuce", 0, 1/28, 0, 28, "serving"),
  F("chipotle_cheese", "Chipotle cheese", 6/28, 1/28, 8/28, 28, "serving"),
  F("chipotle_tomato_salsa", "Chipotle fresh tomato salsa", 0, 4/99, 0, 99, "serving"),
];
const foodsSrc = readFileSync(new URL("../lib/foods.js", import.meta.url), "utf8");
for (const f of ALL) assert.ok(foodsSrc.includes(`id: "${f.id}"`), `${f.id} missing from foods.js`);
const ids = (r) => r.items.map((i) => i.food.id);

test("breakfast line", () => {
  const r = parseTypedMeal("boiled eggs, cantaloupe, strawberries", ALL);
  assert.deepEqual(ids(r), ["egg_boiled", "cantaloupe_raw", "strawberries_raw"]);
  assert.equal(r.items[0].grams, 100); // 2 eggs
  assert.deepEqual(r.unmatched, []);
});

test("chipotle bowl", () => {
  const r = parseTypedMeal("Chipotle bowl: white rice, black beans, barbacoa, lettuce, cheese, salsa", ALL);
  assert.equal(r.title, "Chipotle bowl");
  assert.deepEqual(ids(r), ["chipotle_white_rice", "chipotle_black_beans", "chipotle_barbacoa", "chipotle_lettuce", "chipotle_cheese", "chipotle_tomato_salsa"]);
  const kcal = r.items.reduce((s, i) => s + typedItemMacros(i).kcal, 0);
  assert.ok(kcal > 600 && kcal < 800, `kcal ${kcal}`);
});

test("mcdonalds with quantities and sizes", () => {
  const r = parseTypedMeal("2 McDoubles, large fries, medium milkshake", ALL);
  assert.deepEqual(ids(r), ["mcd_mcdouble", "mcd_fries_large", "mcd_shake_medium"]);
  assert.equal(r.items[0].grams, 290);
  const kcal = r.items.reduce((s, i) => s + typedItemMacros(i).kcal, 0);
  assert.ok(Math.abs(kcal - (800 + 480 + 530)) < 15, `kcal ${kcal}`);
});

test("explicit measures", () => {
  const r = parseTypedMeal("200g chicken breast, 1 cup rice, 2 scoops whey, 6 oz ground beef", ALL);
  assert.deepEqual(ids(r), ["chicken_breast_cooked", "rice_white_cooked", "whey_protein_powder", "ground_beef_93_cooked"]);
  assert.equal(r.items[0].grams, 200);
  assert.equal(r.items[1].grams, 186);
  assert.equal(r.items[2].grams, 60);
  assert.equal(r.items[3].grams, 170);
});

test("word quantities and nuggets", () => {
  const r = parseTypedMeal("four boiled eggs and chicken nuggets", ALL);
  assert.deepEqual(ids(r), ["egg_boiled", "mcd_nugget"]);
  assert.equal(r.items[0].grams, 200);
  assert.equal(r.items[1].grams, 96);
});

test("unmatched reported, matched kept", () => {
  const r = parseTypedMeal("banana, unicorn steak surprise", ALL);
  assert.equal(r.items[0].food.id, "banana");
  assert.equal(r.unmatched.length, 1);
});

test("cheese pizza is mozzarella slices; typed-meal detection", async () => {
  const { looksLikeTypedMeal } = await import("../lib/typeMeal.js");
  const foods = [
    { id: "cheese_pizza_slice", name: "Cheese pizza (mozzarella), large slice", p: 0.096, c: 0.288, f: 0.08, fi: 0.02, serving: 125, unit: "slice" },
  ];
  const r = parseTypedMeal("2 slices large cheese pizza", foods);
  assert.equal(r.items[0].food.id, "cheese_pizza_slice");
  assert.equal(r.items[0].grams, 250);
  assert.equal(looksLikeTypedMeal("2 slices large cheese pizza"), true);
  assert.equal(looksLikeTypedMeal("boiled eggs, cantaloupe"), true);
  assert.equal(looksLikeTypedMeal("boiled egg"), false);
});
