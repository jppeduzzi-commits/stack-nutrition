// Unit tests for experience-level migration and meal time ordering.
// Run: npm test  (node --test scripts/test-meals-experience.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXPERIENCE_STYLES,
  experienceStyleDefaults,
  normalizeExperienceStyle,
} from "../lib/solver.js";
import {
  MAX_MEALS,
  addMealAtTime,
  moveMeal,
  patchMeal,
  sortMeals,
  sortMealsByTime,
} from "../lib/meals.js";

const meal = (id, name, time, order, pctOfDay = 25) => ({
  id, name, time, order, pctOfDay, locked: false,
});
const names = (meals) => meals.map((m) => m.name);
const orders = (meals) => meals.map((m) => m.order);

// --- Experience levels: Beginner / Intermediate / Advanced -------------

test("experience levels are beginner/intermediate/advanced", () => {
  assert.deepEqual(EXPERIENCE_STYLES.map((s) => s.key), ["beginner", "intermediate", "advanced"]);
});

test("legacy saved values migrate, beginner and new values pass through", () => {
  assert.equal(normalizeExperienceStyle("athlete"), "intermediate");
  assert.equal(normalizeExperienceStyle("contest"), "advanced");
  assert.equal(normalizeExperienceStyle("bodybuilder"), "advanced");
  assert.equal(normalizeExperienceStyle("beginner"), "beginner");
  assert.equal(normalizeExperienceStyle("intermediate"), "intermediate");
  assert.equal(normalizeExperienceStyle("advanced"), "advanced");
  assert.equal(normalizeExperienceStyle(""), "");
  assert.equal(normalizeExperienceStyle(undefined), "");
  assert.equal(normalizeExperienceStyle("nonsense"), "");
});

test("legacy keys get identical protein/fat defaults to their renamed level", () => {
  const inputs = { bodyWeight: 220, bodyFatPct: 17, phaseType: "cut", rateLbPerWeek: 1.7, activity: "moderate" };
  for (const [legacy, renamed] of [["athlete", "intermediate"], ["contest", "advanced"], ["bodybuilder", "advanced"]]) {
    const a = experienceStyleDefaults(legacy, inputs);
    const b = experienceStyleDefaults(renamed, inputs);
    assert.equal(a.proteinRatio, b.proteinRatio, legacy);
    assert.equal(a.fatPct, b.fatPct, legacy);
    assert.equal(a.experienceStyle, renamed, "defaults report the new key");
  }
  // Parameter differences between levels are unchanged.
  assert.equal(experienceStyleDefaults("beginner", inputs).proteinRatio, 1.1);
  assert.equal(experienceStyleDefaults("intermediate", inputs).proteinRatio, 1.25);
  assert.equal(experienceStyleDefaults("advanced", inputs).proteinRatio, 1.4);
  assert.equal(experienceStyleDefaults("unknown", inputs), null);
});

// --- Meal time auto-sort ------------------------------------------------

test("changing a time re-sorts chronologically (pre/post move above dinner)", () => {
  // Dinner first in a hand-dragged order; retiming pre/post pulls the
  // whole list back into time order.
  let meals = [
    meal("d", "Dinner", "18:30", 0),
    meal("pre", "Pre Workout", "12:00", 1),
    meal("post", "Post Workout", "13:00", 2),
    meal("b", "Breakfast", "08:00", 3),
  ];
  meals = patchMeal(meals, "pre", { time: "15:30" });
  assert.deepEqual(names(meals), ["Breakfast", "Post Workout", "Pre Workout", "Dinner"]);
  meals = patchMeal(meals, "post", { time: "17:45" });
  assert.deepEqual(names(meals), ["Breakfast", "Pre Workout", "Post Workout", "Dinner"]);
  assert.deepEqual(orders(meals), [0, 1, 2, 3], "order restamped so the sort persists");
  // Persisted order is what a reload shows.
  assert.deepEqual(names(sortMeals([...meals].reverse())), names(meals));
});

test("renaming does not re-sort; manual drag order holds until a time changes", () => {
  let meals = [
    meal("b", "Breakfast", "08:00", 0),
    meal("l", "Lunch", "12:30", 1),
    meal("d", "Dinner", "18:30", 2),
  ];
  meals = moveMeal(meals, 2, 0); // drag dinner to the top: manual override
  assert.deepEqual(names(meals), ["Dinner", "Breakfast", "Lunch"]);
  meals = patchMeal(meals, "d", { name: "Big Dinner" });
  assert.deepEqual(names(meals), ["Big Dinner", "Breakfast", "Lunch"], "rename keeps manual order");
  meals = patchMeal(meals, "l", { time: "12:30" }); // same time: no re-sort
  assert.deepEqual(names(meals), ["Big Dinner", "Breakfast", "Lunch"]);
  meals = patchMeal(meals, "l", { time: "12:45" }); // time change: chronological again
  assert.deepEqual(names(meals), ["Breakfast", "Lunch", "Big Dinner"]);
  assert.deepEqual(orders(meals), [0, 1, 2]);
});

test("same-time meals keep their previous relative order when re-sorting", () => {
  const meals = [
    meal("a", "Snack A", "15:00", 0),
    meal("b", "Snack B", "15:00", 1),
    meal("c", "Breakfast", "08:00", 2),
  ];
  const sorted = sortMealsByTime(meals);
  assert.deepEqual(names(sorted), ["Breakfast", "Snack A", "Snack B"]);
});

// --- Timeline add ---------------------------------------------------------

test("addMealAtTime inserts chronologically with a sensible free name", () => {
  const meals = [
    meal("b", "Breakfast", "08:00", 0, 34),
    meal("d", "Dinner", "18:30", 1, 33),
    meal("l", "Lunch", "12:30", 2, 33),
  ];
  const { meals: next, meal: added } = addMealAtTime(meals, "15:00");
  assert.ok(added);
  assert.equal(added.time, "15:00");
  assert.deepEqual(names(next), ["Breakfast", "Lunch", added.name, "Dinner"]);
  assert.deepEqual(orders(next), [0, 1, 2, 3]);
  assert.equal(next.reduce((s, m) => s + m.pctOfDay, 0), 100, "shares still sum to 100");

  // Morning slot suggests Breakfast when free; taken names fall back.
  const morning = addMealAtTime([meal("l", "Lunch", "12:30", 0, 100)], "07:00");
  assert.equal(morning.meal.name, "Breakfast");
  const taken = addMealAtTime(meals, "07:00");
  assert.notEqual(taken.meal.name, "Breakfast");
  assert.equal(new Set(taken.meals.map((m) => m.name)).size, taken.meals.length);
});

test("addMealAtTime refuses past MAX_MEALS or a bad time", () => {
  const full = Array.from({ length: MAX_MEALS }, (_, i) =>
    meal(`m${i}`, `Meal ${i + 1}`, `${String(6 + i).padStart(2, "0")}:00`, i, 12)
  );
  assert.equal(addMealAtTime(full, "20:00").meal, null);
  assert.equal(addMealAtTime(full.slice(0, 3), "8pm").meal, null);
});
