"use client";

import { useState } from "react";
import { MAX_MEALS, MEAL_NAMES, pctSum } from "@/lib/meals";
import MacroBadge from "./MacroBadge";
import TargetCalculator from "./TargetCalculator";
import { calculateTargets } from "@/lib/solver";

const card = {
  background: "#fff",
  border: "1.5px solid #e8e8e8",
  borderRadius: 14,
  padding: 14,
};

const sectionLabel = {
  fontSize: 10,
  fontWeight: 800,
  color: "#bbb",
  letterSpacing: "0.1em",
  textTransform: "uppercase",
};

const inputStyle = {
  border: "1.5px solid #e8e8e8",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 16, // below 16 iOS zooms the page on focus
  fontWeight: 700,
  color: "#0a0a0a",
  outline: "none",
  background: "#fff",
};


const CARB_TIMING_OPTIONS = [
  { key: "even", label: "Even split" },
  { key: "shift", label: "Near workout" },
];

// Settings only: daily targets, phase, auto-log, carb timing. Meals are
// built and logged in one place on the Food Log tab (MacroFactor-style),
// so there are not two pages doing the same job.
export default function StrategyPage({
  inputs,
  targets,
  onRecalc,
  onEditTargets,
  meals,
  onAddMeal,
  onRemoveLastMeal,
  onSelect,
  onMealPatch,
  onSetPct,
  onToggleLock,
  onSortMeals,
  trainingTime,
  onTrainingTimeChange,
  carbTiming,
  onCarbTimingChange,
  phase,
  onPhaseChange,
  autoLog,
  onAutoLogChange,
}) {
  const [draft, setDraft] = useState(() => ({
    bodyFatPct: "", lbmMode: "bf", phaseType: "cut", rateLbPerWeek: 1.0, activity: "moderate",
    ...inputs,
  }));
  const [adjustOpen, setAdjustOpen] = useState(!targets.calories); // open until targets are set


  const setTargetField = (key) => (e) => {
    const raw = e.target.value;
    // Clamp: a negative or NaN target would poison every calculation.
    const next = { ...targets, [key]: raw === "" ? 0 : Math.max(0, Number(raw) || 0) };
    // Macros typed straight in with no calorie goal: calories follow the macros.
    if (!inputs.calories) next.calories = next.proteinG * 4 + next.carbG * 4 + next.fatG * 9;
    onEditTargets(next);
  };

  const fmt = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : "—");
  const calc = calculateTargets(draft);
  const isManual =
    calc.calories > 0 &&
    (Math.abs(targets.calories - calc.targets.calories) > 1 ||
      Math.abs(targets.proteinG - calc.targets.proteinG) > 1 ||
      Math.abs(targets.carbG - calc.targets.carbG) > 1 ||
      Math.abs(targets.fatG - calc.targets.fatG) > 1);
  const pctTotal = pctSum(meals);
  const pctOk = Math.abs(pctTotal - 100) < 0.05;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
          <div style={sectionLabel}>Daily targets</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {isManual && <span style={{ fontSize: 9, fontWeight: 800, color: "#F59E0B", letterSpacing: "0.08em" }}>MANUAL</span>}
            <input type="number" aria-label="Calories per day" value={Math.round(targets.calories)} onChange={setTargetField("calories")} onFocus={(e) => e.target.select()} style={{ ...inputStyle, width: 84, textAlign: "right" }} />
            <span style={{ fontSize: 11, fontWeight: 800, color: "#888" }}>kcal</span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <MacroStat macro="protein" value={targets.proteinG} onChange={setTargetField("proteinG")} />
          <MacroStat macro="carb" value={targets.carbG} onChange={setTargetField("carbG")} />
          <MacroStat macro="fat" value={targets.fatG} onChange={setTargetField("fatG")} />
          <MacroStat macro="fiber" value={targets.fiberG || 0} onChange={setTargetField("fiberG")} />
        </div>

        <button
          onClick={() => setAdjustOpen((v) => !v)}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            marginTop: 10,
            fontSize: 11,
            fontWeight: 800,
            color: "#888",
            cursor: "pointer",
          }}
        >
          {adjustOpen ? "Hide inputs ▲" : "Adjust inputs ▾"}
        </button>

        {adjustOpen && (
          <>
            <div style={{ marginTop: 10 }}>
              <TargetCalculator draft={draft} onChange={setDraft} />
            </div>
            <button
              onClick={() => onRecalc(draft)}
              disabled={!calc.valid}
              style={{
                marginTop: 10,
                background: "#0a0a0a",
                color: "#fff",
                border: "none",
                borderRadius: 16,
                padding: "9px 18px",
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                cursor: "pointer",
                opacity: calc.valid ? 1 : 0.3,
              }}
            >
              Calculate targets
            </button>
            <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 6, lineHeight: 1.4 }}>
              {calc.valid
                ? "Applies the calculated numbers above. You can also type any target manually — it stays until you calculate again."
                : "Fill in body weight, body fat (or LBM), protein and fat % above to calculate — or type targets manually."}
            </div>
          </>
        )}
      </section>

      <section style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={sectionLabel}>Phase &amp; auto-log</div>
          <button
            onClick={() => onAutoLogChange(!autoLog)}
            aria-pressed={!!autoLog}
            style={{ border: `1.5px solid ${autoLog ? "#0a0a0a" : "#e8e8e8"}`, background: autoLog ? "#0a0a0a" : "#fff", color: autoLog ? "#fff" : "#888", borderRadius: 16, padding: "6px 12px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
          >
            Auto-log {autoLog ? "on" : "off"}
          </button>
        </div>
        <div style={{ fontSize: 11, fontWeight: 600, color: "#888", lineHeight: 1.5, marginBottom: 10 }}>
          Same meals every day? The plan logs itself from the phase start date. Delete or edit a meal on a
          given day to log an exception — the plan itself doesn&rsquo;t change.
        </div>
        <PhaseFields phase={phase} onChange={onPhaseChange} />
      </section>

      <section style={card}>
        <div style={{ ...sectionLabel, marginBottom: 8 }}>Carb &amp; fat timing</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>Training time</div>
            <input
              type="time"
              value={trainingTime}
              onChange={(e) => onTrainingTimeChange(e.target.value)}
              style={{ ...inputStyle, width: 124 }}
            />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {CARB_TIMING_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => onCarbTimingChange(opt.key)}
                style={{
                  padding: "7px 12px",
                  borderRadius: 16,
                  border: `1.5px solid ${carbTiming === opt.key ? "#0a0a0a" : "#e8e8e8"}`,
                  background: carbTiming === opt.key ? "#0a0a0a" : "#fff",
                  color: carbTiming === opt.key ? "#fff" : "#0a0a0a",
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 8, lineHeight: 1.4 }}>
          {carbTiming === "shift"
            ? "Carbs shift toward meals closest to training time; fat shifts toward meals farther away. Calories and protein per meal don't change."
            : "Carbs and fat split evenly across meals in proportion to each meal's % of day."}
        </div>
      </section>
    </div>
  );
}

function MacroStat({ macro, value, onChange }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ marginBottom: 4 }}>
        <MacroBadge macro={macro} />
      </div>
      <input type="number" step="0.1" value={Math.round(value * 10) / 10} onChange={onChange} onFocus={(e) => e.target.select()} style={{ ...inputStyle, width: "100%" }} />
      <div style={{ fontSize: 9, fontWeight: 700, color: "#bbb", marginTop: 2 }}>g/day</div>
    </div>
  );
}

function Stepper({ value, min, max, onChange }) {
  const atMin = value <= min;
  const atMax = value >= max;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={atMin} style={stepBtnStyle(atMin)}>
        &minus;
      </button>
      <div style={{ fontSize: 16, fontWeight: 900, width: 16, textAlign: "center" }}>{value}</div>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={atMax} style={stepBtnStyle(atMax)}>
        +
      </button>
    </div>
  );
}

function stepBtnStyle(disabled) {
  return {
    width: 26,
    height: 26,
    borderRadius: 8,
    border: "1.5px solid #e8e8e8",
    background: disabled ? "#f5f5f5" : "#fff",
    color: disabled ? "#ddd" : "#0a0a0a",
    fontSize: 15,
    fontWeight: 800,
    cursor: disabled ? "default" : "pointer",
    fontFamily: "inherit",
    lineHeight: 1,
  };
}

// Time edits save as they're made; the list only re-sorts after leaving the
// field, so the row doesn't jump while it's being edited.
function MealRow({ meal, taken, onSelect, onPatch, onSetPct, onToggleLock, onSort }) {
  const names = MEAL_NAMES.includes(meal.name) ? MEAL_NAMES : [meal.name, ...MEAL_NAMES];
  return (
    <div style={{ padding: 8, borderRadius: 10, border: "1.5px solid #e8e8e8", background: "#fafafa" }}>
      <div style={{ display: "flex", gap: 6 }}>
        <select value={meal.name} aria-label="Meal name" onChange={(e) => onPatch({ name: e.target.value })} style={{ ...inputStyle, flex: 1, minWidth: 0 }}>
          {names.map((n) => (
            <option key={n} value={n} disabled={taken.includes(n)}>{n}</option>
          ))}
        </select>
        <input type="time" value={meal.time} aria-label={`${meal.name} time`} onChange={(e) => e.target.value && onPatch({ time: e.target.value })} onBlur={onSort} style={{ ...inputStyle, width: 124 }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
        <PctField key={meal.pctOfDay} value={meal.pctOfDay} name={meal.name} onCommit={onSetPct} />
        <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>%</span>
        <button
          onClick={onToggleLock}
          aria-pressed={!!meal.locked}
          aria-label={`${meal.locked ? "Unlock" : "Lock"} ${meal.name}`}
          style={{ border: `1.5px solid ${meal.locked ? "#0a0a0a" : "#e8e8e8"}`, background: meal.locked ? "#0a0a0a" : "#fff", color: meal.locked ? "#fff" : "#888", borderRadius: 16, padding: "6px 12px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
        >
          {meal.locked ? "Locked" : "Auto"}
        </button>
        <div style={{ flex: 1 }} />
        <button onClick={onSelect} style={{ border: "1.5px solid #e8e8e8", background: "#fff", color: "#0a0a0a", borderRadius: 16, padding: "6px 12px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>
          Foods ›
        </button>
      </div>
    </div>
  );
}

function PctField({ value, name, onCommit }) {
  const [v, setV] = useState(String(value));
  const commit = () => {
    const n = Math.round(Number(v));
    if (v.trim() === "" || !Number.isFinite(n) || n === Number(value)) return setV(String(value));
    onCommit(n);
    setV(String(value)); // if the change was capped back to the same value
  };
  return (
    <input type="number" inputMode="numeric" min="0" max="100" value={v} aria-label={`${name} percent of day`} onFocus={(e) => e.target.select()}
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} style={{ ...inputStyle, width: 64 }} />
  );
}

function PhaseFields({ phase, onChange }) {
  const p = phase || { startDate: "", startWeight: "", goalWeight: "", targetRate: "", type: "cut" };
  const type = ["gain", "maintain"].includes(p.type) ? p.type : "cut";
  const set = (key, fieldType) => (e) => {
    const raw = e.target.value;
    onChange({ ...p, [key]: fieldType === "date" ? raw : raw === "" ? "" : Math.max(0, Number(raw) || 0) });
  };
  const field = (name, key, type = "number", step = "1") => (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}</div>
      <input type={type} step={step} value={p[key] ?? ""} onChange={set(key, type)} onFocus={(e) => e.target.select?.()} style={{ ...inputStyle, width: "100%" }} />
    </div>
  );
  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {[["cut", "Cut"], ["maintain", "Maintain"], ["gain", "Gain"]].map(([key, lbl]) => (
          <button
            key={key}
            onClick={() => onChange({ ...p, type: key })}
            aria-pressed={type === key}
            style={{
              flex: 1, padding: "7px 6px", borderRadius: 10, fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit",
              border: `1.5px solid ${type === key ? "#0a0a0a" : "#e8e8e8"}`,
              background: type === key ? "#0a0a0a" : "#fff", color: type === key ? "#fff" : "#0a0a0a",
            }}
          >
            {lbl}
          </button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
        {field("Start date", "startDate", "date")}
        {field("Start wt (lb)", "startWeight")}
        {field(type === "gain" ? "Weight cap (lb)" : "Goal wt (lb)", "goalWeight")}
        {type !== "maintain" && field(type === "gain" ? "Gain (lb/wk)" : "Loss (lb/wk)", "targetRate", "number", "0.1")}
      </div>
      {type === "gain" && (
        <div style={{ fontSize: 11, fontWeight: 600, color: "#888", lineHeight: 1.5, marginTop: 8 }}>
          Lean gain guardrails: cap the phase at a top weight (e.g. start 195 → cap 210–215 after glycogen refill)
          and keep the rate slow — about 0.25–0.5 lb/wk. Muscle grows slower than fat, so faster mostly adds fat.
          {Number(p.targetRate) > 0.5 && <span style={{ color: "#a4302a", fontWeight: 800 }}> {p.targetRate} lb/wk is aggressive for a lean gain.</span>}
        </div>
      )}
      {type === "cut" && Number(p.targetRate) > 2 && (
        <div style={{ fontSize: 11, fontWeight: 700, color: "#a4302a", marginTop: 8 }}>Over 2 lb/wk is very aggressive — hunger and muscle loss climb fast. High protein helps.</div>
      )}
      <button onClick={() => onChange({ ...p, startDate: new Date().toISOString().slice(0, 10) })}
        style={{ marginTop: 10, border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "7px 14px", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
        Start new phase today
      </button>
      <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 6, lineHeight: 1.4 }}>
        Changing phase? Pick Cut / Maintain / Gain above, set the goal/cap and rate, tap Start new phase today,
        then Calculate targets above with the matching phase selected. Your meals and foods stay the same — gram amounts recalculate automatically to the new targets; if a macro or fiber can no longer be covered, the Food Log day summary will tell you what to add.
      </div>
    </div>
  );
}
