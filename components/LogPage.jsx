"use client";

import { useState } from "react";
import { formatTime, MAX_MEALS, MEAL_NAMES, pctSum } from "@/lib/meals";
import MealBuilder from "./MealBuilder";
import BarcodeLookup from "./BarcodeLookup";
import { dayEntries, dayTotals, formatKey, itemsFromMeal, makeItem, newId, shiftKey, sumItems } from "@/lib/log";
import { solveMeal } from "@/lib/solver";
import MacroSummary from "./MacroSummary";
import ExtraFoodSearch from "./ExtraFoodSearch";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 };
// 16px so iOS doesn't zoom the page when the field is selected.
const gramsInput = { width: 76, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", textAlign: "right" };
const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "6px 14px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", flexShrink: 0 };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };
const r = Math.round;

export function macroLine(t) {
  return `${r(t.kcal)} cal · ${r(t.p)}P ${r(t.c)}C ${r(t.f)}F${t.fi > 0.5 ? ` ${r(t.fi)} fiber` : ""}`;
}

export default function LogPage({ date, today, onDateChange, day, ready, dayError, onRetryDay, targets, meals, mealTargets, foodLookup, allFoods, saving, onSaveEntry, onDeleteEntry, onRemoveEntryItem, onEditMeal, autoLog, daySolution, foods, onMealPatch, onAddMeal, onRemoveLastMeal, onSetPct, onToggleLock, onSortMeals, onCalculateDay, savedMeals, yesterday, onSaveTemplate, onDeleteTemplate, customFoods, onAddCustomFood, onDeleteCustomFood }) {
  const entries = dayEntries(day);
  const totals = dayTotals(day);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <button type="button" style={{ ...pill, minWidth: 48, minHeight: 44, fontSize: 18, touchAction: "manipulation" }} aria-label="Previous day" onClick={() => onDateChange((prev) => shiftKey(prev, -1))}>‹</button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>{formatKey(date, today)}</div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#888", visibility: saving ? "visible" : "hidden" }}>Saving…</div>
        </div>
        <button type="button" style={{ ...pill, minWidth: 48, minHeight: 44, fontSize: 18, touchAction: "manipulation", opacity: date >= today ? 0.3 : 1 }} aria-label="Next day" disabled={date >= today} onClick={() => onDateChange((prev) => (prev >= today ? prev : shiftKey(prev, 1)))}>›</button>
      </div>

      <MacroSummary totals={totals} targets={targets} />

      {!(targets.calories > 0) && (
        <div style={{ ...card, fontSize: 13, fontWeight: 700, color: "#888" }}>Set your daily targets on the Settings to see what you have left.</div>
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
          {autoLog && (
            <div style={{ ...card, fontSize: 12, fontWeight: 700, color: "#888", lineHeight: 1.5 }}>
              Plan auto-logs every day. Only touch this page for exceptions — delete a meal you skipped,
              edit grams, or add what you ate instead.
            </div>
          )}

          <Templates
            savedMeals={savedMeals || []}
            yesterday={yesterday}
            entries={entries}
            onLog={(t, idx = 0) => onSaveEntry({ id: newId("entry"), name: t.name, mealId: t.mealId || null, loggedAt: Date.now() + idx, items: t.items.map((i) => ({ ...i, id: newId("item") })) })}
            onDeleteTemplate={onDeleteTemplate}
          />

          <PlanSection meals={meals} mealTargets={mealTargets} daySolution={daySolution} entries={entries}
            foodLookup={foodLookup} foods={foods} onSaveEntry={onSaveEntry} onMealPatch={onMealPatch}
            onAddMeal={onAddMeal} onRemoveLastMeal={onRemoveLastMeal} onSetPct={onSetPct}
            onToggleLock={onToggleLock} onSortMeals={onSortMeals} onCalculateDay={onCalculateDay} targets={targets} />

          <AddFood
            key={date}
            allFoods={allFoods}
            foodLookup={foodLookup}
            meals={meals}
            customFoods={customFoods || []}
            onAddCustomFood={onAddCustomFood}
            onDeleteCustomFood={onDeleteCustomFood}
            onAdd={(item, meal) => onSaveEntry({ id: newId("entry"), name: meal ? meal.name : item.name, mealId: meal?.id || null, loggedAt: Date.now(), items: [item] })}
          />

          <section style={card}>
            <div style={label}>Eaten</div>
            {entries.length === 0 && <div style={{ fontSize: 13, color: "#bbb", fontWeight: 600 }}>Nothing logged yet.</div>}
            {entries.map((e) => (
              <Entry key={e.id} entry={e} onSave={onSaveEntry} onDelete={() => onDeleteEntry(e.id)} onRemoveItem={(itemId) => onRemoveEntryItem(e.id, itemId)}
                onSaveTemplate={() => onSaveTemplate({ id: newId("template"), name: e.name, mealId: e.mealId || null, items: e.items })} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function PlanSection({ meals, mealTargets, daySolution, entries, foodLookup, foods, onSaveEntry, onMealPatch, onAddMeal, onRemoveLastMeal, onSetPct, onToggleLock, onSortMeals, onCalculateDay, targets }) {
  const [openId, setOpenId] = useState(null);
  const [calculated, setCalculated] = useState(false);
  const pctTotal = pctSum(meals);
  const sol = daySolution;
  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <div style={label}>Your meals — plan &amp; log in one place</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button style={pill} aria-label="Remove last meal" disabled={meals.length <= 1} onClick={onRemoveLastMeal}>− meal</button>
          <span style={{ fontSize: 13, fontWeight: 900 }}>{meals.length}</span>
          <button style={pill} aria-label="Add meal" disabled={meals.length >= MAX_MEALS} onClick={onAddMeal}>+ meal</button>
        </div>
      </div>
      <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5, marginBottom: 10 }}>
        Pick foods in each meal, then calculate the whole day at once — portions rebalance across meals to hit your daily targets.
        {Math.abs(pctTotal - 100) > 0.05 && <span style={{ color: "#E4574C", fontWeight: 800 }}> Meal shares add to {Math.round(pctTotal)}% — unlock a meal to reach 100%.</span>}
      </div>
      <button onClick={() => { onCalculateDay?.(); setCalculated(true); }}
        style={{ width: "100%", background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 14, padding: "13px 20px", fontSize: 15, fontWeight: 900, cursor: "pointer", marginBottom: 10 }}>
        Calculate whole day
      </button>
      {sol && (
        <div style={{ background: sol.exact ? "#f0fdf4" : "#fffbeb", borderRadius: 10, padding: "10px 12px", fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.6, marginBottom: 10 }}>
          Day total: {macroLine(sol.achieved)} vs target {Math.round(targets.calories)} cal · {Math.round(targets.proteinG)}P {Math.round(targets.carbG)}C {Math.round(targets.fatG)}F {Math.round(targets.fiberG || 0)} fiber
          {!sol.exact && sol.suggestion && <div>{sol.suggestion}</div>}
          {calculated && <div style={{ color: "#10B981" }}>Saved — today&rsquo;s plan entries updated.</div>}
        </div>
      )}
      {meals.map((m, i) => {
        const items = itemsFromMeal(m, sol?.meals?.[i] || solveMeal(m, null, foodLookup, mealTargets[i]), foodLookup);
        const logged = entries.some((e) => e.mealId === m.id);
        const open = openId === m.id;
        const names = MEAL_NAMES.includes(m.name) ? MEAL_NAMES : [m.name, ...MEAL_NAMES];
        const taken = meals.filter((x) => x.id !== m.id).map((x) => x.name);
        return (
          <div key={m.id} style={{ borderTop: i ? "1px solid #f0f0f0" : "none", padding: "10px 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}><span style={{ color: "#888" }}>{formatTime(m.time)}</span> {m.name}{logged && <span style={{ color: "#10B981" }}> ✓ logged</span>}</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{items ? macroLine(sumItems(items)) : "No foods picked yet."}</div>
                {items && <div style={{ fontSize: 11, fontWeight: 600, color: "#aaa" }}>{items.map((it) => `${it.name} ${Math.round(it.grams)}g`).join(" · ")}</div>}
              </div>
              <button style={open ? dark : pill} onClick={() => setOpenId(open ? null : m.id)}>{open ? "Close" : items ? "Edit foods" : "Build"}</button>
              {items && (
                <button style={logged ? pill : dark} onClick={() => {
                  if (logged && !window.confirm(`${m.name} is already logged today. Log it again? This adds its calories a second time. You can remove it below if it was a mistake.`)) return;
                  onSaveEntry({ id: newId("entry"), name: m.name, mealId: m.id, loggedAt: Date.now(), items });
                }}>{logged ? "Log again" : "Log meal"}</button>
              )}
            </div>
            {open && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <select value={m.name} aria-label="Meal name" onChange={(e) => onMealPatch(m.id, { name: e.target.value })}
                    style={{ flex: 1, minWidth: 130, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 16, fontWeight: 700, background: "#fff" }}>
                    {names.map((n) => <option key={n} value={n} disabled={taken.includes(n)}>{n}</option>)}
                  </select>
                  <input type="time" value={m.time} aria-label={`${m.name} time`} onChange={(e) => e.target.value && onMealPatch(m.id, { time: e.target.value })} onBlur={onSortMeals}
                    style={{ width: 124, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 16, fontWeight: 700, background: "#fff" }} />
                  <PctField key={m.pctOfDay} value={m.pctOfDay} name={m.name} onCommit={(v) => onSetPct(m.id, v)} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#888", alignSelf: "center" }}>% day</span>
                  <button style={m.locked ? dark : pill} aria-pressed={!!m.locked} onClick={() => onToggleLock(m.id)}>{m.locked ? "Locked" : "Auto"}</button>
                </div>
                <MealBuilder meal={m} mealTargets={sol?.meals?.[i] ? { mealP: sol.meals[i].mealP, mealC: sol.meals[i].mealC, mealF: sol.meals[i].mealF } : mealTargets[i]}
                  time={formatTime(m.time)} foods={foods} foodLookup={foodLookup} onUpdate={(patch) => onMealPatch(m.id, patch)} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function PctField({ value, name, onCommit }) {
  const [v, setV] = useState(String(value));
  return <input type="number" inputMode="numeric" min="0" max="100" value={v} aria-label={`${name} percent of day`}
    onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)}
    onBlur={() => { const n = Math.round(Number(v)); if (v.trim() && Number.isFinite(n) && n !== Number(value)) onCommit(n); setV(String(value)); }}
    onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
    style={{ width: 64, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 16, fontWeight: 700, background: "#fff" }} />;
}


function AddFood({ allFoods, foodLookup, meals, onAdd, customFoods, onAddCustomFood, onDeleteCustomFood }) {
  const [food, setFood] = useState(null);
  const [grams, setGrams] = useState("");
  const [mealId, setMealId] = useState("");
  const [round, setRound] = useState(0); // remounts the search box after each add
  const [customOpen, setCustomOpen] = useState(false);
  const g = Number(grams);
  const valid = food && g > 0 && g <= 10000;
  const pick = (v) => {
    const picked = v.p != null ? { id: v.food, name: v.name, p: v.p, c: v.c, f: v.f, fi: v.fi || 0, micros: v.micros || foodLookup[v.food]?.micros } : foodLookup[v.food];
    if (!picked) return;
    setFood(picked);
    if (v.servingSizeG) setGrams(String(Math.round(v.servingSizeG)));
  };
  const add = () => {
    if (!valid) return;
    onAdd(makeItem(food, g), meals.find((m) => m.id === mealId) || null);
    setFood(null);
    setGrams("");
    setRound((n) => n + 1);
  };
  return (
    <section style={card}>
      <div style={label}>Add a food</div>
      <ExtraFoodSearch key={round} localList={allFoods} value={food ? { food: food.id, name: food.name } : null} onChange={pick} onClear={() => setFood(null)} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <input type="number" inputMode="decimal" min="0" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="0" aria-label="Grams" style={gramsInput} />
        <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>g</span>
        <select value={mealId} aria-label="Assign to meal" onChange={(e) => setMealId(e.target.value)}
          style={{ border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "6px 8px", fontSize: 13, fontWeight: 700, color: "#0a0a0a", background: "#fff" }}>
          <option value="">No meal</option>
          {meals.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        <div style={{ flex: 1, fontSize: 11, fontWeight: 600, color: "#888" }}>{valid ? macroLine(sumItems([{ ...food, grams: g }])) : ""}</div>
        <button style={{ ...dark, opacity: valid ? 1 : 0.3 }} disabled={!valid} onClick={add}>Add</button>
      </div>
      <button onClick={() => setCustomOpen((v) => !v)} style={{ background: "none", border: "none", padding: "8px 0 0", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer" }}>
        {customOpen ? "Hide custom / barcode food" : "+ Create custom food / scan barcode"}
      </button>
      {customOpen && (<>
        <BarcodeLookup onFood={(f) => { onAddCustomFood(f); setFood(f); if (f.serving) setGrams(String(Math.round(f.serving))); setCustomOpen(false); setRound((n) => n + 1); }} />
        <CustomFoodForm onAdd={(f) => { onAddCustomFood(f); setFood(f); setCustomOpen(false); setRound((n) => n + 1); }} />
      </>)}
      {customFoods.length > 0 && (
        <div style={{ marginTop: 10, borderTop: "1px solid #f0f0f0", paddingTop: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
            Your custom foods
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {customFoods.map((f) => (
              <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                <span style={{ ...pill, cursor: "default" }}>{f.name}</span>
                <button
                  aria-label={`Delete custom food ${f.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete custom food "${f.name}"? Meals using it will lose that food; past log entries keep their numbers.`))
                      onDeleteCustomFood(f.id);
                  }}
                  style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2 }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// Macros per 100g off the label; stored per gram like every other food.
function CustomFoodForm({ onAdd }) {
  const [v, setV] = useState({ name: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  // Per 100g off the label: each macro 0-100, fiber included.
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
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", marginBottom: 8 }} />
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

function Entry({ entry, onSave, onDelete, onRemoveItem, onSaveTemplate }) {
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const setGrams = (id, grams) => onSave({ ...entry, items: entry.items.map((i) => (i.id === id ? { ...i, grams } : i)) });
  return (
    <div style={{ borderTop: "1px solid #f0f0f0", padding: "10px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {(entry.mealId || entry.plan) && (
            <div style={{ fontSize: 14, fontWeight: 800 }}>
              {entry.name}
              {entry.plan && <span style={{ fontSize: 10, fontWeight: 800, color: entry.edited ? "#F59E0B" : "#10B981", marginLeft: 6 }}>{entry.edited ? "PLAN · EDITED" : "PLAN"}</span>}
            </div>
          )}
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{macroLine(sumItems(entry.items))}</div>
        </div>
        {confirming ? (
          <>
            <button style={{ ...pill, color: "#a4302a", borderColor: "#a4302a" }} onClick={onDelete}>Remove</button>
            <button style={pill} onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <button aria-label={`Remove ${entry.name}`} style={{ ...pill, color: "#a4302a", padding: "6px 10px" }} onClick={() => setConfirming(true)}>Remove</button>
        )}
      </div>
      {entry.items.map((i) => (
        <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0" }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>{i.name}</div>
          <GramsField key={i.grams} grams={i.grams} name={i.name} onCommit={(g) => setGrams(i.id, g)} />
          <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
          <button aria-label={`Remove ${i.name}`} title={`Remove ${i.name}`}
            onClick={() => onRemoveItem(i.id)}
            style={{ background: "none", border: "1.5px solid #f0d9d7", borderRadius: 8, color: "#a4302a", fontSize: 14, fontWeight: 800, padding: "4px 8px", minWidth: 36, minHeight: 36, touchAction: "manipulation", cursor: "pointer" }}>×</button>
        </div>
      ))}
      <button
        onClick={() => { onSaveTemplate(); setSaved(true); }}
        style={{ background: "none", border: "none", padding: "4px 0 0", fontSize: 11, fontWeight: 800, color: saved ? "#10B981" : "#bbb", cursor: "pointer" }}
      >
        {saved ? "Saved as template ✓" : "Save as template"}
      </button>
    </div>
  );
}

function Templates({ savedMeals, yesterday, entries, onLog, onDeleteTemplate }) {
  const yEntries = dayEntries(yesterday);
  if (!savedMeals.length && !yEntries.length) return null;
  return (
    <section style={card}>
      <div style={label}>Quick add</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {yEntries.length > 0 && (
          <button
            style={dark}
            onClick={() => {
              if (entries.length > 0 && !window.confirm("Copy yesterday on top of what's already logged today?")) return;
              yEntries.forEach((e, i) => onLog({ name: e.name, mealId: e.mealId, items: e.items }, i));
            }}
          >
            Copy yesterday ({yEntries.length})
          </button>
        )}
        {savedMeals.map((t) => (
          <span key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
            <button style={pill} onClick={() => onLog(t)}>{t.name}</button>
            <button aria-label={`Delete template ${t.name}`} onClick={() => { if (window.confirm(`Delete template "${t.name}"?`)) onDeleteTemplate(t.id); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2 }}>×</button>
          </span>
        ))}
      </div>
      {entries.length > 0 && yEntries.length > 0 && (
        <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 8 }}>Copy yesterday adds on top of what&rsquo;s already logged.</div>
      )}
    </section>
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
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} />
  );
}
