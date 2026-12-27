"use client";

import { useMemo, useState } from "react";
import { solveMeal } from "@/lib/solver";
import { MACRO_COLORS } from "@/lib/constants";
import MacroBadge from "./MacroBadge";
import FoodSearch from "./FoodSearch";
import ExtraFoodSearch from "./ExtraFoodSearch";

const card = {
  background: "#fff",
  border: "1.5px solid #e8e8e8",
  borderRadius: 16,
  padding: 20,
};

const sectionLabel = {
  fontSize: 11,
  fontWeight: 800,
  color: "#bbb",
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  marginBottom: 14,
};

const selectStyle = {
  width: "100%",
  border: "1.5px solid #e8e8e8",
  borderRadius: 10,
  padding: "8px 10px",
  fontSize: 16,
  fontWeight: 700,
  color: "#0a0a0a",
  outline: "none",
  background: "#fff",
};

const ALL_ROLES = ["protein", "carb", "fat"];

// Each macro gets one card: a primary food the solver fits exactly, plus as
// many other foods as you want typed in right there -- no more dumping
// everything that isn't the one primary pick into a separate misc bucket.
// Those extra picks are fixed-quantity and just get subtracted from the
// meal's target before the primary is solved for.
function MacroSection({ macro, foods, foodLookup, primaryValue, onPrimaryChange, extras, onAddExtra, onUpdateExtra, onRemoveExtra, allFoods, resultGrams, resultLabel }) {
  const fmt = (n) => (Number.isFinite(n) ? Math.round(n) : "—");
  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <MacroBadge macro={macro} />
        {Number.isFinite(resultGrams) && (
          <div style={{ fontSize: 22, fontWeight: 900, color: MACRO_COLORS[macro] }}>{fmt(resultGrams)}g</div>
        )}
      </div>

      <FoodSearch list={foods} value={primaryValue} onChange={onPrimaryChange} placeholder="Search any food… (optional)" />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "#bbb" }}>
          Optional — every food counts all its macros (eggs = protein + fat).
        </span>
        {primaryValue ? (
          <button
            onClick={() => onPrimaryChange("")}
            style={{ background: "none", border: "none", color: "#888", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", padding: 0 }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {resultLabel && Number.isFinite(resultGrams) && (
        <div style={{ fontSize: 12, fontWeight: 800, color: "#0a0a0a", marginTop: 6 }}>
          Eat {fmt(resultGrams)}g of {resultLabel}
        </div>
      )}

      {extras.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
          {extras.map(({ ex, i }) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <ExtraFoodSearch
                  localList={allFoods}
                  value={ex}
                  onChange={(picked) =>
                    onUpdateExtra(i, {
                      ...picked,
                      // A picked extra with 0g would silently not count.
                      grams: Number(ex.grams) > 0 ? ex.grams : picked.servingSizeG || 100,
                    })
                  }
                  onClear={() => {
                    // Once only -- onClear fires per keystroke, and each
                    // update is a Firestore write.
                    if (ex.food) onUpdateExtra(i, { food: "", name: "", p: null, c: null, f: null, fi: null });
                  }}
                  placeholder="Search foods…"
                />
              </div>
              <input
                type="number"
                min="0"
                aria-label="Extra food grams"
                value={ex.grams}
                onChange={(e) => onUpdateExtra(i, { grams: e.target.value === "" ? "" : Number(e.target.value) })}
                style={{ ...selectStyle, width: 64 }}
              />
              <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
              <button onClick={() => onUpdateExtra(i, { locked: !ex.locked })} title={ex.locked ? "Locked at these grams — tap to let Calculate scale it" : "Calculate scales this food — tap to lock grams"}
                style={{ background: ex.locked ? "#0a0a0a" : "#fff", color: ex.locked ? "#fff" : "#888", border: "1.5px solid #e8e8e8", borderRadius: 20, padding: "4px 8px", fontSize: 10, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
                {ex.locked ? "Locked" : "Auto"}
              </button>
              <button
                onClick={() => onRemoveExtra(i)}
                style={{ background: "none", border: "none", color: "#bbb", fontSize: 17, cursor: "pointer", padding: "0 2px" }}
              >
                &times;
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={onAddExtra}
        style={{
          marginTop: 12,
          background: "none",
          border: "1.5px solid #e8e8e8",
          borderRadius: 20,
          padding: "5px 12px",
          fontSize: 11,
          fontWeight: 800,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        + Add another {macro} food
      </button>
    </section>
  );
}

export default function MealBuilder({ meal, mealTargets, time, foods, foodLookup, onUpdate }) {
  // Custom foods appear in every role list; dedupe so search doesn't show
  // the same food four times (and React keys stay unique).
  const allFoods = useMemo(() => {
    const seen = new Set();
    return ALL_ROLES.concat("extra")
      .flatMap((r) => foods[r] || [])
      .filter((f) => (seen.has(f.id) ? false : seen.add(f.id)));
  }, [foods]);

  const result = solveMeal(meal, null, foodLookup, mealTargets);
  // Grams only show after an explicit Calculate tap, and go stale (hidden)
  // the moment foods, extras, or targets change -- no silent numbers.
  const calcKey = JSON.stringify([meal.proteinFood, meal.carbFood, meal.fatFood, meal.extras || [], mealTargets]);
  // A previously saved meal shows its gram amounts immediately on reload
  // (the solve is deterministic); changing foods/targets makes it stale.
  const [calculatedKey, setCalculatedKey] = useState(() => (meal.solvedGrams ? calcKey : null));
  // "Saved" only if the saved solution was for exactly these foods/targets.
  const [savedKey, setSavedKey] = useState(() => (meal.solvedKey === calcKey ? calcKey : null));
  const fresh = calculatedKey === calcKey && result && !result.error;
  const stale = calculatedKey && calculatedKey !== calcKey;

  const setPrimary = (role) => (id) => onUpdate({ [`${role}Food`]: id });

  const extrasBySection = (section) =>
    (meal.extras || [])
      .map((ex, i) => ({ ex, i }))
      // Extras saved before this per-section layout existed have no `section`
      // tag -- surface them under Protein rather than silently dropping them.
      .filter(({ ex }) => (ex.section || "protein") === section);

  const addExtra = (section) => onUpdate({ extras: [...(meal.extras || []), { food: "", grams: 0, section }] });

  const updateExtra = (idx, patch) => {
    const extras = (meal.extras || []).map((ex, i) => (i === idx ? { ...ex, ...patch } : ex));
    onUpdate({ extras });
  };

  const removeExtra = (idx) => {
    const extras = (meal.extras || []).filter((_, i) => i !== idx);
    onUpdate({ extras });
  };

  const fmt = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : "—");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <div style={{ fontSize: 20, fontWeight: 900, color: "#0a0a0a", letterSpacing: "-0.01em" }}>{meal.name}</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#bbb" }}>
          {time ? `${time} · ` : ""}
          {meal.pctOfDay || 0}% of day
        </div>
      </div>

      {result?.error === "missing_targets" && (
        <div style={{ ...card, color: "#bbb", fontSize: 13, fontWeight: 600 }}>
          Set your daily targets on Strategy first — then this meal can be calculated.
        </div>
      )}
      {result?.error === "missing_food" && (
        <div style={{ ...card, color: "#bbb", fontSize: 13, fontWeight: 600 }}>
          Pick at least one food below — any slot. Foods count all their macros, so eggs alone cover protein and fat; leave a slot blank if it&rsquo;s already covered.
        </div>
      )}



      <section style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#888", lineHeight: 1.5, marginBottom: 10 }}>
          Meal target: {fmt(mealTargets?.mealP)}g protein · {fmt(mealTargets?.mealC)}g carbs · {fmt(mealTargets?.mealF)}g fat.
          Pick your foods below, then calculate exactly how many grams of each to eat.
        </div>
        <button
          onClick={() => { setCalculatedKey(calcKey); setSavedKey(null); }}
          disabled={!result || !!result.error}
          style={{
            width: "100%", background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 14,
            padding: "14px 20px", fontSize: 15, fontWeight: 900, cursor: "pointer",
            opacity: !result || result.error ? 0.3 : 1, fontFamily: "inherit",
          }}
        >
          {stale ? "Recalculate grams" : "Calculate grams"}
        </button>
        {stale && (
          <div style={{ fontSize: 11, fontWeight: 700, color: "#F59E0B", marginTop: 8 }}>
            Foods or targets changed — tap Recalculate grams for updated amounts.
          </div>
        )}
        {fresh && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            {(result.foods || []).map((f) => (
              <div key={f.foodId} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#555" }}>
                  {f.name}
                  {f.units && f.grams > 0 && (
                    <span style={{ color: "#bbb", fontWeight: 600 }}>
                      {" "}· ≈ {Math.round(f.units * 2) / 2} {f.unit}
                      {Math.round(f.units * 2) / 2 !== 1 ? "s" : ""}
                    </span>
                  )}
                </span>
                <span style={{ fontSize: 20, fontWeight: 900, color: MACRO_COLORS[f.role] }}>{Math.round(f.grams)}g</span>
              </div>
            ))}
            {(meal.extras || []).filter((ex) => ex.locked && ex.food && Number(ex.grams) > 0).map((ex, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#555" }}>{ex.name || foodLookup[ex.food]?.name || ex.food} (locked)</span>
                <span style={{ fontSize: 20, fontWeight: 900, color: "#888" }}>{Math.round(Number(ex.grams))}g</span>
              </div>
            ))}
            {result.achieved && (
              <div style={{ background: result.exact ? "#f0fdf4" : "#fffbeb", borderRadius: 10, padding: "10px 12px", fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.6 }}>
                {result.exact ? "Hits the meal target: " : "Closest fit with these foods: "}
                {Math.round(result.achieved.kcal)} cal · {fmt(result.achieved.p)}g protein · {fmt(result.achieved.c)}g carbs · {fmt(result.achieved.f)}g fat
                {result.achieved.fi > 0 ? ` · ${fmt(result.achieved.fi)}g fiber` : ""}
                {!result.exact && (
                  <div>
                    vs target: protein {result.diff.p >= 0 ? "+" : ""}{fmt(result.diff.p)}g · carbs {result.diff.c >= 0 ? "+" : ""}{fmt(result.diff.c)}g · fat {result.diff.f >= 0 ? "+" : ""}{fmt(result.diff.f)}g.
                    {(result.foods || []).some((f) => f.capped)
                      ? " Portions are kept realistic, so the gap stays — add or swap a food if you want it closer, or save as-is."
                      : " Add or swap a food if you want it closer — or save as-is."}
                  </div>
                )}
                {result.achieved.micros && (result.achieved.micros.na > 0 || result.achieved.micros.k > 0) && (
                  <div style={{ color: "#888", fontSize: 11 }}>
                    Micros (partial data): sodium {Math.round(result.achieved.micros.na)}mg · potassium {Math.round(result.achieved.micros.k)}mg ·
                    calcium {Math.round(result.achieved.micros.ca)}mg · iron {result.achieved.micros.fe.toFixed(1)}mg ·
                    vit C {Math.round(result.achieved.micros.vc)}mg · vit D {result.achieved.micros.vd.toFixed(1)}mcg
                  </div>
                )}
              </div>
            )}
            <button
              onClick={() => {
                onUpdate({
                  extras: (meal.extras || []).map((ex, i) => {
                    const solved = (result.foods || []).find((f) => f.extraIndex === i);
                    return solved ? { ...ex, grams: Math.round(solved.grams) } : ex;
                  }),
                  solvedGrams: {
                    protein: Math.round(result.proteinFoodGrams),
                    carb: Math.round(result.carbFoodGrams),
                    fat: Math.round(result.fatFoodGrams),
                  },
                  solvedAt: Date.now(),
                  solvedKey: calcKey,
                });
                setSavedKey(calcKey);
              }}
              style={{
                marginTop: 6, background: savedKey === calcKey ? "#10B981" : "#fff",
                color: savedKey === calcKey ? "#fff" : "#0a0a0a",
                border: "1.5px solid #0a0a0a", borderRadius: 14, padding: "11px 20px",
                fontSize: 13, fontWeight: 900, cursor: "pointer", fontFamily: "inherit",
              }}
            >
              {savedKey === calcKey ? "Saved to plan ✓" : "Save meal to plan"}
            </button>
            <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", lineHeight: 1.4 }}>
              Saving keeps these foods in your daily plan — it auto-logs every day, and gram amounts follow your targets if they change.
            </div>
          </div>
        )}
      </section>

      {ALL_ROLES.map((role) => (
        <MacroSection
          key={role}
          macro={role}
          foods={allFoods}
          foodLookup={foodLookup}
          primaryValue={meal[`${role}Food`]}
          onPrimaryChange={setPrimary(role)}
          extras={extrasBySection(role)}
          onAddExtra={() => addExtra(role)}
          onUpdateExtra={updateExtra}
          onRemoveExtra={removeExtra}
          allFoods={allFoods}
          resultGrams={fresh ? result[`${role}FoodGrams`] : undefined}
          resultLabel={fresh ? foodLookup[meal[`${role}Food`]]?.name : undefined}
        />
      ))}
    </div>
  );
}
