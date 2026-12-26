"use client";

import { useState } from "react";
import { computeDailyTargets } from "@/lib/solver";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 16 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const input = { width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none" };

// First run: targets must exist before the dashboard means anything.
// Sensible defaults prefilled; everything editable later on Strategy.
export default function Onboarding({ today, onDone, onSwitch }) {
  const [draft, setDraft] = useState({
    bodyWeight: 215, lbm: 178, calories: 2400, proteinRatio: 1.0, fatPct: 25, fiberG: 30,
    goalWeight: 195, targetRate: 1.7, startDate: today,
  });
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value === "" ? "" : e.target.type === "date" ? e.target.value : Number(e.target.value) }));
  const targets = computeDailyTargets({
    calories: Number(draft.calories) || 0,
    lbm: Number(draft.lbm) || 0,
    proteinRatioPerLbLbm: Number(draft.proteinRatio) || 0,
    fatPctOfCalories: Number(draft.fatPct) || 0,
    fiberG: Number(draft.fiberG) || 0,
  });
  const valid = targets.calories > 0 && targets.proteinG > 0 && draft.startDate;

  const done = () =>
    onDone({
      inputs: {
        calories: Number(draft.calories), bodyWeight: Number(draft.bodyWeight), lbm: Number(draft.lbm),
        proteinRatio: Number(draft.proteinRatio), fatPct: Number(draft.fatPct), fiberG: Number(draft.fiberG),
      },
      targets,
      phase: {
        startDate: draft.startDate, startWeight: Number(draft.bodyWeight),
        goalWeight: Number(draft.goalWeight), targetRate: Number(draft.targetRate),
      },
    });

  const field = (name, key, step = "1", type = "number") => (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}</div>
      <input type={type} step={step} value={draft[key]} onChange={set(key)} onFocus={(e) => e.target.select?.()} style={input} />
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <section style={card}>
        <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 6 }}>Set up your cut</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: "#888", lineHeight: 1.5, marginBottom: 14 }}>
          Daily targets first — then build your meals once and the plan auto-logs itself every day.
          Protein and fat stay fixed; carbs are the dial you adjust as the loss rate changes.
        </div>
        <div style={{ ...label, marginBottom: 8 }}>Daily targets</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
          {field("Calories", "calories")}
          {field("Body wt (lb)", "bodyWeight")}
          {field("LBM (lb)", "lbm")}
          {field("Protein (g/lb LBM)", "proteinRatio", "0.1")}
          {field("Fat (% cal)", "fatPct")}
          {field("Fiber (g)", "fiberG")}
        </div>
        <div style={{ fontSize: 14, fontWeight: 900, marginTop: 12 }}>
          {Math.round(targets.calories)} cal · {Math.round(targets.proteinG)}P {Math.round(targets.carbG)}C {Math.round(targets.fatG)}F {Math.round(targets.fiberG)} fiber
        </div>
      </section>
      <section style={card}>
        <div style={{ ...label, marginBottom: 8 }}>Phase</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
          {field("Start date", "startDate", undefined, "date")}
          {field("Goal wt (lb)", "goalWeight")}
          {field("Loss (lb/wk)", "targetRate", "0.1")}
        </div>
      </section>
      <button
        onClick={done}
        disabled={!valid}
        style={{ background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 14, padding: "14px 20px", fontSize: 15, fontWeight: 900, cursor: "pointer", opacity: valid ? 1 : 0.3 }}
      >
        Start — build my meals
      </button>
      <button onClick={onSwitch} style={{ background: "none", border: "none", fontSize: 12, fontWeight: 800, color: "#888", cursor: "pointer" }}>
        Switch person
      </button>
    </div>
  );
}
