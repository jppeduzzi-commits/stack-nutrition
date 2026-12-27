"use client";

import { useState } from "react";
import { formatTime, MAX_MEALS, MEAL_NAMES, pctSum } from "@/lib/meals";
import BarcodeLookup from "./BarcodeLookup";
import { dayEntries, formatKey, itemsFromMeal, makeItem, newId, shiftKey, sumItems } from "@/lib/log";
import ExtraFoodSearch from "./ExtraFoodSearch";
import MacroSummary from "./MacroSummary";

// One sheet, MacroFactor-style: compact day totals, one Calculate day
// button, then each meal once with its foods inline. There is no separate
// plan list and eaten list -- the auto-logged plan entry IS the meal's
// entry, and editing its rows edits that day. Foods added to a meal on
// today/a future day join the daily plan (Calculate day sets their
// grams); on a past day, or a day already edited by hand, added foods go
// to that day only so history is never rewritten.

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 16, padding: "14px", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" };
const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "6px 12px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", flexShrink: 0, fontFamily: "inherit" };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };
const danger = { ...pill, color: "#a4302a", borderColor: "#e5c4c1" };
// 16px so iOS doesn't zoom the page when the field is selected.
const gramsInput = { width: 68, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "5px 7px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", textAlign: "right", fontFamily: "inherit" };
const r = Math.round;

export function macroLine(t) {
  return `${r(t.kcal)} cal · ${r(t.p)}P ${r(t.c)}C ${r(t.f)}F${t.fi > 0.5 ? ` ${r(t.fi)} fiber` : ""}`;
}

export default function LogPage({
  date, today, onDateChange, day, ready, dayError, onRetryDay, targets, meals, daySolution,
  foodLookup, allFoods, saving, calcStale, onCalculateDay, onSaveEntry, onDeleteEntry,
  onRemoveEntryItem, onSkipMeal, onRestoreMeal, onMealPatch, onAddMeal, onDeleteMeal,
  onSetPct, onToggleLock, onSortMeals, customFoods, onAddCustomFood, onDeleteCustomFood, focusMealId, onBack, backLabel,
  savedMeals, onSaveRecipe, onDeleteRecipe,
}) {
  const entries = dayEntries(day);
  const skipped = day?.planSkipped || {};
  const isFuture = date > today;
  const isPast = date < today;

  // Each plan meal claims at most one entry (its plan entry if present,
  // else a manual entry for that meal). Every other entry -- ungrouped
  // foods, second helpings, meals since deleted from the plan -- gets its
  // own section below, so nothing is hidden and nothing shows twice.
  const claimed = new Set();
  const sections = meals.map((meal, i) => {
    const entry =
      entries.find((e) => e.mealId === meal.id && e.plan && !claimed.has(e.id)) ||
      entries.find((e) => e.mealId === meal.id && !claimed.has(e.id)) ||
      null;
    if (entry) claimed.add(entry.id);
    // No entry yet on today/a future day: show the solved plan itself.
    // Editing those rows materializes an edited entry for that day.
    const previewItems = !entry && !isPast && !skipped[meal.id]
      ? itemsFromMeal(meal, daySolution?.meals?.[i], foodLookup)
      : null;
    return { meal, entry, previewItems, skipped: !!skipped[meal.id] && !entry };
  });
  const extraEntries = entries.filter((e) => !claimed.has(e.id));

  const shownItems = [
    ...sections.flatMap((s) => s.entry?.items || s.previewItems || []),
    ...extraEntries.flatMap((e) => e.items),
  ];
  const totals = sumItems(shownItems);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {onBack && (
        <button type="button" onClick={onBack} style={{ ...dark, alignSelf: "flex-start", padding: "10px 14px", fontSize: 13 }}>
          ← Back to {backLabel || "Dashboard"}
        </button>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <button type="button" style={{ ...pill, minHeight: 44, padding: "8px 12px", touchAction: "manipulation" }} aria-label="Previous day" onClick={() => onDateChange((prev) => shiftKey(prev, -1))}>‹ Prev day</button>
        <div style={{ textAlign: "center", minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 900 }}>{formatKey(date, today)}</div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#888", visibility: saving ? "visible" : "hidden" }}>Saving…</div>
          {date !== today && (
            <button type="button" onClick={() => onDateChange(today)} style={{ background: "none", border: "none", padding: 2, fontSize: 11, fontWeight: 900, color: "#555", cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>
              Jump to today
            </button>
          )}
        </div>
        <button type="button" style={{ ...pill, minHeight: 44, padding: "8px 12px", touchAction: "manipulation" }} aria-label="Next day" onClick={() => onDateChange((prev) => shiftKey(prev, 1))}>Next day ›</button>
      </div>

      <MacroSummary title={isFuture ? "Planned nutrition" : "Day nutrition"} totals={totals} targets={targets} planned={isFuture} />
      {ready && (
        <ActionsToolbar
          meals={meals}
          sections={sections}
          allFoods={allFoods}
          customFoods={customFoods || []}
          savedMeals={savedMeals || []}
          onAddCustomFood={onAddCustomFood}
          onDeleteCustomFood={onDeleteCustomFood}
          onSaveEntry={onSaveEntry}
          onMealPatch={onMealPatch}
          onSaveRecipe={onSaveRecipe}
          onDeleteRecipe={onDeleteRecipe}
          isPast={isPast}
        />
      )}

      {!ready ? (
        dayError ? (
          <div style={{ ...card, textAlign: "center", fontSize: 13, fontWeight: 700, color: "#888" }}>
            <div style={{ marginBottom: 10 }}>Couldn&rsquo;t load this day. Nothing has been changed.</div>
            <button style={dark} onClick={onRetryDay}>Try again</button>
          </div>
        ) : (
          <div style={{ textAlign: "center", color: "#bbb", padding: 30, fontSize: 13 }}>Loading…</div>
        )
      ) : (
        <>
          {!isPast && (
            <div>
              <button
                onClick={onCalculateDay}
                disabled={!daySolution}
                style={{
                  width: "100%", background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 14,
                  padding: "13px 20px", fontSize: 15, fontWeight: 900, cursor: "pointer", fontFamily: "inherit",
                  opacity: daySolution ? 1 : 0.3,
                }}
              >
                Calculate day{calcStale && daySolution ? " · changes pending" : ""}
              </button>
              {daySolution && !daySolution.exact && daySolution.suggestion && (
                <div style={{ background: "#fffbeb", borderRadius: 10, padding: "9px 12px", fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.55, marginTop: 8 }}>
                  {daySolution.suggestion}
                </div>
              )}
              {calcStale && daySolution && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "#F59E0B", marginTop: 6, textAlign: "center" }}>
                  Foods or targets changed — tap Calculate day to save the new gram amounts.
                </div>
              )}
            </div>
          )}
          {isPast && (
            <div style={{ fontSize: 11, fontWeight: 700, color: "#aaa", textAlign: "center" }}>
              Past day — edits here change this day only, never your plan.
            </div>
          )}

          {sections.map((s) => (
            <MealSection
              key={s.meal.id}
              section={s}
              date={date}
              isPast={isPast}
              isFuture={isFuture}
              meals={meals}
              allFoods={allFoods}
              foodLookup={foodLookup}
              customFoods={customFoods || []}
              onAddCustomFood={onAddCustomFood}
              onDeleteCustomFood={onDeleteCustomFood}
              onSaveEntry={onSaveEntry}
              onDeleteEntry={onDeleteEntry}
              onRemoveEntryItem={onRemoveEntryItem}
              onSkipMeal={onSkipMeal}
              onRestoreMeal={onRestoreMeal}
              onMealPatch={onMealPatch}
              onDeleteMeal={onDeleteMeal}
              onSetPct={onSetPct}
              onToggleLock={onToggleLock}
              onSortMeals={onSortMeals}
              autoOpen={focusMealId === s.meal.id}
            />
          ))}

          {extraEntries.map((e) => (
            <ExtraEntrySection
              key={e.id}
              entry={e}
              allFoods={allFoods}
              foodLookup={foodLookup}
              customFoods={customFoods || []}
              onAddCustomFood={onAddCustomFood}
              onDeleteCustomFood={onDeleteCustomFood}
              onSaveEntry={onSaveEntry}
              onDeleteEntry={onDeleteEntry}
              onRemoveEntryItem={onRemoveEntryItem}
            />
          ))}

          <button
            onClick={onAddMeal}
            disabled={meals.length >= MAX_MEALS}
            style={{ ...pill, alignSelf: "center", padding: "9px 18px", opacity: meals.length >= MAX_MEALS ? 0.3 : 1 }}
          >
            + Add meal
          </button>
          {Math.abs(pctSum(meals) - 100) > 0.05 && (
            <div style={{ fontSize: 11, fontWeight: 800, color: "#E4574C", textAlign: "center" }}>
              Meal shares add to {r(pctSum(meals))}% — open a meal&rsquo;s Edit to adjust them to 100%.
            </div>
          )}
        </>
      )}
    </div>
  );
}


// One actions toolbar for every way to add food: search, barcode, custom,
// quick add (bare macros), and saved recipes. It adds to the meal you pick
// here; each meal section below also keeps its own inline add.
function ActionsToolbar({ meals, sections, allFoods, customFoods, savedMeals, onAddCustomFood, onDeleteCustomFood, onSaveEntry, onMealPatch, onSaveRecipe, onDeleteRecipe, isPast }) {
  const [mode, setMode] = useState(null); // search | barcode | custom | quick | recipes
  const [mealId, setMealId] = useState(meals[0]?.id || "");
  const meal = meals.find((m) => m.id === mealId) || meals[0];
  const section = sections.find((x) => x.meal.id === meal?.id);
  if (!meal) return null;

  const addPicked = (picked) => {
    const grams = Math.round(picked.servingSizeG || 100);
    const addToPlan = !isPast && (!section?.entry || (section.entry.plan && !section.entry.edited));
    if (addToPlan) {
      if ((meal.extras || []).some((e) => e.food === picked.food) || [meal.proteinFood, meal.carbFood, meal.fatFood].includes(picked.food)) {
        window.alert(`${picked.name} is already in ${meal.name}.`);
        return;
      }
      onMealPatch(meal.id, { extras: [...(meal.extras || []), { food: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, ...(picked.micros ? { micros: picked.micros } : {}), ...(picked.servingSizeG ? { serving: picked.servingSizeG } : {}), grams, locked: false, section: "extra" }] });
    } else {
      const item = makeItem({ id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros }, grams);
      if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, item] });
      else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
    }
  };

  const addQuick = ({ name, kcal, p, c, f, fi }) => {
    const item = { id: newId("item"), foodId: "quick-add", name: name || "Quick add", grams: 1, p, c: c || (p || f ? 0 : kcal / 4), f, fi: fi || 0 };
    if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, item] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
    setMode(null);
  };

  const addRecipe = (recipe) => {
    const items = recipe.items.map((i) => ({ ...i, id: newId("item") }));
    if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, ...items] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items });
    setMode(null);
  };

  const saveCurrentAsRecipe = () => {
    const items = section?.entry?.items || section?.previewItems || [];
    if (!items.length) { window.alert(`${meal.name} has no foods to save yet.`); return; }
    const name = window.prompt("Recipe name", meal.name);
    if (name?.trim()) onSaveRecipe({ id: newId("recipe"), name: name.trim(), items: items.map((i) => ({ ...i, id: newId("item") })) });
  };

  const modes = [["search", "Search"], ["barcode", "Barcode"], ["custom", "Custom"], ["quick", "Quick add"], ["recipes", "Recipes"]];
  return (
    <section style={{ ...card, padding: "10px 12px" }} aria-label="Add food actions">
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 900 }}>Add to</span>
        <select value={meal.id} aria-label="Meal to add food to" onChange={(e) => setMealId(e.target.value)}
          style={{ border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "8px 10px", fontSize: 16, fontWeight: 800, background: "#fff", fontFamily: "inherit" }}>
          {meals.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {modes.map(([key, lbl]) => (
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(mode === key ? null : key)} style={mode === key ? dark : pill}>{lbl}</button>
        ))}
      </div>
      {mode === "search" && (
        <div style={{ marginTop: 10 }}>
          <ExtraFoodSearch localList={allFoods} value={null} onChange={(picked) => { addPicked(picked); }} onClear={() => {}} placeholder={`Search food for ${meal.name}…`} />
          <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 4 }}>Picked foods join {meal.name}; Calculate day sets plan grams.</div>
        </div>
      )}
      {mode === "barcode" && (
        <div style={{ marginTop: 10 }}>
          <BarcodeLookup onFood={(f) => { onAddCustomFood(f); addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null }); setMode(null); }} />
        </div>
      )}
      {mode === "custom" && (
        <div style={{ marginTop: 10 }}>
          <CustomFoodForm onAdd={(f) => { onAddCustomFood(f); addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, servingSizeG: null }); setMode(null); }} />
          {customFoods.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {customFoods.map((f) => (
                <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                  <button style={pill} onClick={() => addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null })}>{f.name}</button>
                  <button aria-label={`Delete custom food ${f.name}`} onClick={() => { if (window.confirm(`Delete custom food "${f.name}"?`)) onDeleteCustomFood(f.id); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}>×</button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {mode === "quick" && <QuickAddForm mealName={meal.name} onAdd={addQuick} />}
      {mode === "recipes" && (
        <div style={{ marginTop: 10 }}>
          {savedMeals.length === 0 ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 }}>No saved recipes yet. Build a meal, then save it here to reuse it in one tap.</div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {savedMeals.map((recipe) => (
                <span key={recipe.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                  <button style={pill} onClick={() => addRecipe(recipe)}>{recipe.name} · {macroLine(sumItems(recipe.items))}</button>
                  <button aria-label={`Delete recipe ${recipe.name}`} onClick={() => { if (window.confirm(`Delete recipe "${recipe.name}"?`)) onDeleteRecipe(recipe.id); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}>×</button>
                </span>
              ))}
            </div>
          )}
          <button style={{ ...pill, marginTop: 10 }} onClick={saveCurrentAsRecipe}>Save {meal.name} as recipe</button>
        </div>
      )}
    </section>
  );
}

function QuickAddForm({ mealName, onAdd }) {
  const [v, setV] = useState({ name: "", kcal: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  const num = (k) => Math.max(0, Number(v[k]) || 0);
  const valid = num("kcal") > 0 || num("p") + num("c") + num("f") > 0;
  const field = (lbl, k) => (
    <div style={{ flex: 1, minWidth: 62 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{lbl}</div>
      <input type="number" inputMode="decimal" min="0" value={v[k]} onChange={set(k)} aria-label={`Quick add ${lbl}`} style={{ ...gramsInput, width: "100%" }} />
    </div>
  );
  return (
    <div style={{ marginTop: 10 }}>
      <input type="text" value={v.name} onChange={set("name")} placeholder={`Quick add to ${mealName} (optional name)`} aria-label="Quick add name"
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, background: "#fff", outline: "none", marginBottom: 8, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", flexWrap: "wrap" }}>
        {field("Calories", "kcal")}{field("Protein g", "p")}{field("Carbs g", "c")}{field("Fat g", "f")}{field("Fiber g", "fi")}
        <button disabled={!valid} style={{ ...dark, opacity: valid ? 1 : 0.3 }} onClick={() => onAdd({ name: v.name.trim(), kcal: num("kcal"), p: num("p"), c: num("c"), f: num("f"), fi: num("fi") })}>Add</button>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 6 }}>Bare numbers for restaurant or untracked food. Calories are calculated from macros when you enter them.</div>
    </div>
  );
}

function MealMacroChips({ totals }) {
  const chips = [
    ["Protein", totals.p, "#3B82F6"],
    ["Carbs", totals.c, "#F59E0B"],
    ["Fat", totals.f, "#10B981"],
    ["Fiber", totals.fi, "#8B5CF6"],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
      <span style={{ fontSize: 11, fontWeight: 900, background: "#0a0a0a", color: "#fff", borderRadius: 999, padding: "4px 8px" }}>{r(totals.kcal)} cal</span>
      {chips.map(([name, value, color]) => (
        <span key={name} style={{ fontSize: 11, fontWeight: 800, background: "#fafafa", border: "1px solid #eee", borderRadius: 999, padding: "4px 8px" }}>
          <span style={{ color }}>{name}</span> {r(value)}g
        </span>
      ))}
    </div>
  );
}

function MealSection({
  section, date, isPast, isFuture, meals, allFoods, foodLookup, customFoods, onAddCustomFood,
  onDeleteCustomFood, onSaveEntry, onDeleteEntry, onRemoveEntryItem, onSkipMeal, onRestoreMeal,
  onMealPatch, onDeleteMeal, onSetPct, onToggleLock, onSortMeals, autoOpen,
}) {
  const { meal, entry, previewItems, skipped } = section;
  const [editingOverride, setEditingOverride] = useState(null);
  const editing = editingOverride ?? !!autoOpen;
  const setEditing = (v) => setEditingOverride(typeof v === "function" ? v(editing) : v);
  const items = entry?.items || previewItems || [];
  const isPreview = !entry && !!previewItems;
  // Adding a food joins the plan only when this meal is still the plan
  // (today/future, untouched). A hand-edited or past meal is an exception:
  // the food goes to that day's entry instead.
  const addToPlan = !isPast && (!entry || (entry.plan && !entry.edited));

  const previewEntry = () => ({
    id: `plan_${meal.id}`, name: meal.name, mealId: meal.id, plan: true,
    loggedAt: 0, items: previewItems || [],
  });

  const setItemGrams = (item, grams) => {
    if (entry) {
      onSaveEntry({ ...entry, items: entry.items.map((i) => (i.id === item.id ? { ...i, grams } : i)) });
    } else {
      const base = previewEntry();
      onSaveEntry(
        { ...base, edited: true, items: base.items.map((i) => (i.id === item.id ? { ...i, grams } : i)) },
        { undoEntry: base, label: item.name }
      );
    }
  };

  const removeItem = (item) => {
    if (entry) return onRemoveEntryItem(entry.id, item.id);
    const base = previewEntry();
    if (base.items.length <= 1) return onSkipMeal(meal, base);
    onSaveEntry(
      { ...base, edited: true, items: base.items.filter((i) => i.id !== item.id) },
      { undoEntry: base, label: item.name }
    );
  };

  const addFood = (picked) => {
    const grams = Math.round(picked.servingSizeG || foodLookup[picked.food]?.serving || 100);
    if (addToPlan) {
      if ((meal.extras || []).some((e) => e.food === picked.food) ||
          [meal.proteinFood, meal.carbFood, meal.fatFood].includes(picked.food)) {
        window.alert(`${picked.name} is already in ${meal.name}.`);
        return;
      }
      onMealPatch(meal.id, {
        extras: [...(meal.extras || []), {
          food: picked.food, name: picked.name,
          p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0,
          ...(picked.micros ? { micros: picked.micros } : {}),
          ...(picked.servingSizeG ? { serving: picked.servingSizeG } : {}),
          grams, locked: false, section: "extra",
        }],
      });
    } else {
      const food = picked.p != null
        ? { id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros || foodLookup[picked.food]?.micros }
        : foodLookup[picked.food];
      if (!food) return;
      const item = makeItem(food, grams);
      if (entry) onSaveEntry({ ...entry, items: [...entry.items, item] });
      else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
    }
  };

  const removeFromPlan = (kind, key) => {
    if (kind === "slot") onMealPatch(meal.id, { [`${key}Food`]: "" });
    else onMealPatch(meal.id, { extras: (meal.extras || []).filter((_, i) => i !== key) });
  };

  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 900 }}>
            <span style={{ color: "#888", fontWeight: 700 }}>{formatTime(meal.time)}</span> {meal.name}
          </span>
          {entry?.plan && (
            <span style={{ fontSize: 9, fontWeight: 800, color: entry.edited ? "#F59E0B" : "#10B981", marginLeft: 6, letterSpacing: "0.06em" }}>
              {entry.edited ? "PLAN · EDITED" : "PLAN"}
            </span>
          )}
          {isPreview && <span style={{ fontSize: 9, fontWeight: 800, color: "#10B981", marginLeft: 6, letterSpacing: "0.06em" }}>PLAN</span>}
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>
            {skipped ? "Removed from this day" : items.length ? macroLine(sumItems(items)) : "No foods yet"}
          </div>
          {!skipped && items.length > 0 && <MealMacroChips totals={sumItems(items)} />}
        </div>
        <button style={editing ? dark : pill} onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit"}</button>
      </div>

      {skipped ? (
        <button style={{ ...pill, marginTop: 10 }} onClick={() => onRestoreMeal(meal.id)}>Restore {meal.name} this day</button>
      ) : (
        <>
          <div style={{ marginTop: items.length ? 6 : 0 }}>
            {items.map((item) => (
              <FoodRow key={item.id} item={item} onGrams={(g) => setItemGrams(item, g)} onRemove={() => removeItem(item)} />
            ))}
          </div>
          <AddFoodInline
            mealName={meal.name}
            hint={addToPlan ? "Adds to your daily plan — Calculate day sets the grams." : "Adds to this day only."}
            allFoods={allFoods}
            customFoods={customFoods}
            onAddCustomFood={onAddCustomFood}
            onDeleteCustomFood={onDeleteCustomFood}
            onPick={addFood}
          />
        </>
      )}

      {editing && (
        <MealEdit
          meal={meal}
          meals={meals}
          foodLookup={foodLookup}
          isPast={isPast}
          hasEntry={!!entry || isPreview}
          onMealPatch={onMealPatch}
          onSetPct={onSetPct}
          onToggleLock={onToggleLock}
          onSortMeals={onSortMeals}
          onRemoveFromPlan={removeFromPlan}
          onRemoveThisDay={() => {
            if (entry) onDeleteEntry(entry.id);
            else if (isPreview) onSkipMeal(meal, previewEntry());
            setEditing(false);
          }}
          onDeleteMeal={() => {
            if (window.confirm(`Delete ${meal.name} from your plan? It comes out of today and future days. Past days keep what was logged.`)) {
              onDeleteMeal(meal);
            }
          }}
        />
      )}
    </section>
  );
}

// Ungrouped / extra entries (a snack logged on its own, a second entry for
// a meal, a meal since deleted from the plan): same rows, same editing,
// delete removes the entry. Nothing here duplicates a meal section.
function ExtraEntrySection({ entry, allFoods, customFoods, onAddCustomFood, onDeleteCustomFood, onSaveEntry, onDeleteEntry, onRemoveEntryItem }) {
  const [confirming, setConfirming] = useState(false);
  const addFood = (picked) => {
    const grams = Math.round(picked.servingSizeG || 100);
    const food = { id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros };
    onSaveEntry({ ...entry, items: [...entry.items, makeItem(food, grams)] });
  };
  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 900 }}>{entry.name}</span>
          {entry.plan && <span style={{ fontSize: 9, fontWeight: 800, color: entry.edited ? "#F59E0B" : "#10B981", marginLeft: 6 }}>{entry.edited ? "PLAN · EDITED" : "PLAN"}</span>}
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{macroLine(sumItems(entry.items))}</div>
          <MealMacroChips totals={sumItems(entry.items)} />
        </div>
        {confirming ? (
          <>
            <button style={danger} onClick={() => onDeleteEntry(entry.id)}>Remove</button>
            <button style={pill} onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <button style={pill} onClick={() => setConfirming(true)}>Edit</button>
        )}
      </div>
      <div style={{ marginTop: 6 }}>
        {entry.items.map((item) => (
          <FoodRow
            key={item.id}
            item={item}
            onGrams={(g) => onSaveEntry({ ...entry, items: entry.items.map((i) => (i.id === item.id ? { ...i, grams: g } : i)) })}
            onRemove={() => onRemoveEntryItem(entry.id, item.id)}
          />
        ))}
      </div>
      <AddFoodInline
        mealName={entry.name}
        hint="Adds to this day only."
        allFoods={allFoods}
        customFoods={customFoods}
        onAddCustomFood={onAddCustomFood}
        onDeleteCustomFood={onDeleteCustomFood}
        onPick={addFood}
      />
    </section>
  );
}

function FoodRow({ item, onGrams, onRemove }) {
  const t = sumItems([item]);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 0", borderTop: "1px solid #f5f5f5" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</div>
        <div style={{ fontSize: 10, fontWeight: 600, color: "#aaa" }}>{macroLine(t)}</div>
      </div>
      <GramsField key={item.grams} grams={item.grams} name={item.name} onCommit={onGrams} />
      <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
      <button
        aria-label={`Remove ${item.name} from this day`}
        title="Remove from this day"
        onClick={onRemove}
        style={{ background: "none", border: "1.5px solid #f0d9d7", borderRadius: 8, color: "#a4302a", fontSize: 14, fontWeight: 800, minWidth: 36, minHeight: 36, touchAction: "manipulation", cursor: "pointer", fontFamily: "inherit" }}
      >
        ×
      </button>
    </div>
  );
}

// Search + barcode/custom, inside the meal it adds to. Picking a food adds
// it right away; its grams are edited on its row (or set by Calculate day
// when it joined the plan).
function AddFoodInline({ mealName, hint, allFoods, customFoods, onAddCustomFood, onDeleteCustomFood, onPick }) {
  const [round, setRound] = useState(0);
  const [customOpen, setCustomOpen] = useState(false);
  const pick = (picked) => {
    onPick(picked);
    setRound((n) => n + 1);
  };
  return (
    <div style={{ marginTop: 8 }}>
      <ExtraFoodSearch
        key={round}
        localList={allFoods}
        value={null}
        onChange={pick}
        onClear={() => {}}
        placeholder={`+ Add food to ${mealName}…`}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: "#bbb" }}>{hint}</span>
        <button
          onClick={() => setCustomOpen((v) => !v)}
          style={{ background: "none", border: "none", padding: "6px 0", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}
        >
          {customOpen ? "Hide barcode / custom" : "Barcode / custom food"}
        </button>
      </div>
      {customOpen && (
        <div>
          <BarcodeLookup onFood={(f) => {
            onAddCustomFood(f);
            pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null });
            setCustomOpen(false);
          }} />
          <CustomFoodForm onAdd={(f) => {
            onAddCustomFood(f);
            pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, servingSizeG: null });
            setCustomOpen(false);
          }} />
          {customFoods.length > 0 && (
            <div style={{ marginTop: 10, borderTop: "1px solid #f0f0f0", paddingTop: 8 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                Your custom foods
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {customFoods.map((f) => (
                  <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                    <button style={pill} onClick={() => pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null })}>
                      {f.name}
                    </button>
                    <button
                      aria-label={`Delete custom food ${f.name}`}
                      onClick={() => {
                        if (window.confirm(`Delete custom food "${f.name}"? Meals using it will lose that food; past log entries keep their numbers.`))
                          onDeleteCustomFood(f.id);
                      }}
                      style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Meal settings, unobtrusive: name, time, share of day, plan foods,
// remove-from-this-day, delete-meal-from-plan. Plan food removal here is
// what takes a food out of the meal for today and future days; the × on a
// food row only removes it from the day you're looking at.
function MealEdit({ meal, meals, foodLookup, isPast, hasEntry, onMealPatch, onSetPct, onToggleLock, onSortMeals, onRemoveFromPlan, onRemoveThisDay, onDeleteMeal }) {
  const names = MEAL_NAMES.includes(meal.name) ? MEAL_NAMES : [meal.name, ...MEAL_NAMES];
  const taken = meals.filter((x) => x.id !== meal.id).map((x) => x.name);
  const planFoods = [
    ...["protein", "carb", "fat"]
      .filter((role) => meal[`${role}Food`])
      .map((role) => ({ kind: "slot", key: role, name: foodLookup[meal[`${role}Food`]]?.name || meal[`${role}Food`] })),
    ...(meal.extras || [])
      .map((e, i) => ({ kind: "extra", key: i, name: e.name || foodLookup[e.food]?.name || e.food, locked: e.locked, grams: e.grams }))
      .filter((f) => f.name),
  ];
  const input = { border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 16, fontWeight: 700, background: "#fff", fontFamily: "inherit" };
  return (
    <div style={{ marginTop: 10, borderTop: "1px solid #f0f0f0", paddingTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <select value={meal.name} aria-label="Meal name" onChange={(e) => onMealPatch(meal.id, { name: e.target.value })}
          style={{ ...input, flex: 1, minWidth: 130 }}>
          {names.map((n) => <option key={n} value={n} disabled={taken.includes(n)}>{n}</option>)}
        </select>
        <input type="time" value={meal.time} aria-label={`${meal.name} time`}
          onChange={(e) => e.target.value && onMealPatch(meal.id, { time: e.target.value })} onBlur={onSortMeals}
          style={{ ...input, width: 124 }} />
        <PctField key={meal.pctOfDay} value={meal.pctOfDay} name={meal.name} onCommit={(v) => onSetPct(meal.id, v)} />
        <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>% day</span>
        <button style={meal.locked ? dark : pill} aria-pressed={!!meal.locked} onClick={() => onToggleLock(meal.id)}>
          {meal.locked ? "Locked" : "Auto"}
        </button>
      </div>

      {!isPast && planFoods.length > 0 && (
        <div>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
            Foods in this meal&rsquo;s plan
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {planFoods.map((f) => (
              <span key={`${f.kind}-${f.key}`} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1.5px solid #e8e8e8", borderRadius: 16, padding: "5px 6px 5px 12px", fontSize: 12, fontWeight: 700 }}>
                {f.name}{f.locked ? ` · ${r(Number(f.grams) || 0)}g locked` : ""}
                <button
                  aria-label={`Remove ${f.name} from ${meal.name} plan`}
                  title="Remove from plan (today and future days)"
                  onClick={() => onRemoveFromPlan(f.kind, f.key)}
                  style={{ background: "none", border: "none", color: "#a4302a", fontSize: 15, fontWeight: 800, cursor: "pointer", padding: "0 4px", fontFamily: "inherit" }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 6, lineHeight: 1.5 }}>
            Removing a plan food takes it out of today and future days. The × on a food row above removes it from this day only.
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {hasEntry && (
          <button style={danger} onClick={onRemoveThisDay}>Remove {meal.name} from this day</button>
        )}
        {!isPast && meals.length > 1 && (
          <button style={danger} onClick={onDeleteMeal}>Delete meal from plan</button>
        )}
      </div>
    </div>
  );
}

function PctField({ value, name, onCommit }) {
  const [v, setV] = useState(String(value));
  return (
    <input type="number" inputMode="numeric" min="0" max="100" value={v} aria-label={`${name} percent of day`}
      onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)}
      onBlur={() => { const n = Math.round(Number(v)); if (v.trim() && Number.isFinite(n) && n !== Number(value)) onCommit(n); setV(String(value)); }}
      onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
      style={{ ...gramsInput, width: 64 }} />
  );
}

// Macros per 100g off the label; stored per gram like every other food.
function CustomFoodForm({ onAdd }) {
  const [v, setV] = useState({ name: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  const valid =
    v.name.trim() &&
    [v.p, v.c, v.f].every((x) => x !== "" && Number(x) >= 0 && Number(x) <= 100) &&
    (v.fi === "" || (Number(v.fi) >= 0 && Number(v.fi) <= 100));
  const field = (name, key) => (
    <div style={{ flex: 1, minWidth: 56 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}/100g</div>
      <input type="number" inputMode="decimal" min="0" value={v[key]} onChange={set(key)} aria-label={`${name} per 100 grams`} style={{ ...gramsInput, width: "100%" }} />
    </div>
  );
  return (
    <div style={{ borderTop: "1px solid #f0f0f0", marginTop: 10, paddingTop: 10 }}>
      <input type="text" value={v.name} onChange={set("name")} placeholder="Food name" aria-label="Custom food name"
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", marginBottom: 8, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
        {field("Protein", "p")}
        {field("Carbs", "c")}
        {field("Fat", "f")}
        {field("Fiber", "fi")}
        <button
          disabled={!valid}
          style={{ ...dark, opacity: valid ? 1 : 0.3 }}
          onClick={() =>
            onAdd({
              id: newId("custom"),
              name: v.name.trim(),
              p: Number(v.p) / 100, c: Number(v.c) / 100, f: Number(v.f) / 100, fi: (Number(v.fi) || 0) / 100,
            })
          }
        >
          Save
        </button>
      </div>
    </div>
  );
}

// Saves when you leave the field, not on every keystroke.
function GramsField({ grams, name, onCommit }) {
  const [v, setV] = useState(String(grams));
  const commit = () => {
    const n = Number(v);
    if (v.trim() === "" || !(n >= 0)) setV(String(grams));
    else if (n !== grams) onCommit(Math.round(n * 10) / 10);
  };
  return (
    <input type="number" inputMode="decimal" min="0" value={v} aria-label={`Grams of ${name}`} style={gramsInput}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} />
  );
}
