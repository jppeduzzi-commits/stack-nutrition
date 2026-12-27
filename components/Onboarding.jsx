"use client";

import { useState } from "react";
import { calculateTargets } from "@/lib/solver";
import TargetCalculator from "./TargetCalculator";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 16 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const input = { width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none" };

// First run: targets must exist before the dashboard means anything.
// Sensible defaults prefilled; everything editable later on Strategy.
export default function Onboarding({ today, onDone, onSwitch }) {
  const [draft, setDraft] = useState({
    bodyWeight: 215, bodyFatPct: 17, lbm: 178, lbmMode: "bf", phaseType: "cut",
    rateLbPerWeek: 1.7, activity: "moderate", proteinRatio: 1.3, fatPct: 25, fiberG: 30,
    goalWeight: 195, targetRate: 1.7, startDate: today,
  });
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value === "" ? "" : e.target.type === "date" ? e.target.value : Number(e.target.value) }));
  const calc = calculateTargets(draft);
  const targets = calc.targets;
  const valid =
    calc.valid && draft.startDate && Number(draft.goalWeight) > 0 &&
    (draft.phaseType === "maintain" || Number(draft.targetRate) > 0);

  const done = () =>
    onDone({
      inputs: {
        calories: calc.calories, bodyWeight: Number(draft.bodyWeight),
        bodyFatPct: draft.bodyFatPct === "" ? "" : Number(draft.bodyFatPct),
        lbm: Math.round(calc.lbm * 10) / 10, lbmMode: draft.lbmMode, phaseType: draft.phaseType,
        rateLbPerWeek: Number(draft.rateLbPerWeek), activity: draft.activity,
        proteinRatio: Number(draft.proteinRatio), fatPct: Number(draft.fatPct), fiberG: Number(draft.fiberG),
      },
      targets,
      phase: {
        startDate: draft.startDate, startWeight: Number(draft.bodyWeight),
        goalWeight: Number(draft.goalWeight), targetRate: Number(draft.targetRate) || 0,
        type: draft.phaseType,
      },
    });

  const field = (name, key, step = "1", type = "number") => (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}</div>
      <input type={type} min={type === "number" ? "0" : undefined} step={step} value={draft[key]} onChange={set(key)} onFocus={(e) => e.target.select?.()} style={input} />
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <section style={card}>
        <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 6 }}>
          Set up your {draft.phaseType === "gain" ? "gain" : draft.phaseType === "maintain" ? "maintenance" : "cut"}
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: "#888", lineHeight: 1.5, marginBottom: 14 }}>
          Daily targets first — then build your meals once and the plan auto-logs itself every day.
          Protein and fat stay fixed; carbs are the dial you adjust as the loss rate changes.
        </div>
        <div style={{ ...label, marginBottom: 8 }}>Daily targets</div>
        <TargetCalculator
          draft={draft}
          onChange={(next) =>
            setDraft(next.rateLbPerWeek !== draft.rateLbPerWeek ? { ...next, targetRate: next.rateLbPerWeek } : next)
          }
        />
        <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 8, lineHeight: 1.4 }}>
          Not sure of your body fat? Estimate it — you can adjust everything later in Settings, or type targets manually there. Activity level sets your starting TDEE estimate; it adapts from your logs and weigh-ins.
        </div>
      </section>
      <section style={card}>
        <div style={{ ...label, marginBottom: 8 }}>Phase</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
          {field("Start date", "startDate", undefined, "date")}
          {field("Goal wt (lb)", "goalWeight")}
          {draft.phaseType !== "maintain" &&
            field(draft.phaseType === "gain" ? "Gain (lb/wk)" : "Loss (lb/wk)", "targetRate", "0.1")}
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
