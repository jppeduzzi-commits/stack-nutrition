"use client";

import { useState } from "react";
import { calculateTargets, experienceStyleDefaults, normalizeExperienceStyle } from "@/lib/solver";
import TargetCalculator from "./TargetCalculator";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 16 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const input = { width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none" };

const GOALS = [
  { key: "cut", label: "Cutting", sub: "Lose fat" },
  { key: "maintain", label: "Maintaining", sub: "Hold weight" },
  { key: "gain", label: "Gaining", sub: "Build muscle" },
];

function goalBtn(active) {
  return {
    flex: 1,
    padding: "14px 6px",
    borderRadius: 12,
    border: `2px solid ${active ? "#0a0a0a" : "#e8e8e8"}`,
    background: active ? "#0a0a0a" : "#fff",
    color: active ? "#fff" : "#0a0a0a",
    cursor: "pointer",
    fontFamily: "inherit",
    textAlign: "center",
  };
}

// "2027-01-01" + n days -> "Apr 9, 2027" (parsed as a local date, not UTC,
// so the displayed day never shifts by timezone).
function goalDateLabel(startDate, days) {
  const [y, m, d] = String(startDate).split("-").map(Number);
  if (!y || !m || !d || !Number.isFinite(days)) return null;
  const date = new Date(y, m - 1, d + Math.round(days));
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// First run: targets must exist before the dashboard means anything.
// Personal numbers (weight, body fat, goal) start EMPTY — placeholders are
// examples, not someone else's stats. Only generic settings (activity,
// protein ratio, fat %, fiber) carry sensible defaults, and everything is
// editable later on Strategy.
export default function Onboarding({ today, onDone, onSwitch }) {
  const [draft, setDraft] = useState({
    bodyWeight: "", bodyFatPct: "", lbm: "", lbmMode: "bf", phaseType: "",
    rateLbPerWeek: "", activity: "moderate", proteinRatio: 1.3, fatPct: 25, fiberG: 30,
    experienceStyle: "", goalWeight: "", targetRate: "", startDate: today,
  });
  // Protein/fat typed by hand are never overwritten by goal or style
  // picks; untouched fields take the chosen style's defaults.
  const [proteinTouched, setProteinTouched] = useState(false);
  const [fatTouched, setFatTouched] = useState(false);
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value === "" ? "" : e.target.type === "date" ? e.target.value : Number(e.target.value) }));
  // The weekly rate lives in the phase section at the top; it drives both
  // the phase timeline and the calculator's deficit/surplus.
  const setRate = (e) => {
    const v = e.target.value === "" ? "" : Number(e.target.value);
    setDraft((d) => ({ ...d, rateLbPerWeek: v, targetRate: v }));
  };
  const pickGoal = (key) =>
    setDraft((d) => {
      // With a level chosen, untouched protein/fat take that level's
      // defaults for the new goal (beginner fat stays higher, advanced
      // fat drops toward -- never below -- the floor). Without a level,
      // just nudge the untouched protein default to match the goal.
      // Typed values are never overwritten either way.
      const defaults = d.experienceStyle
        ? experienceStyleDefaults(d.experienceStyle, { ...d, phaseType: key })
        : null;
      return {
        ...d,
        phaseType: key,
        proteinRatio: proteinTouched ? d.proteinRatio : defaults ? defaults.proteinRatio : key === "cut" ? 1.3 : 1.0,
        fatPct: fatTouched || !defaults ? d.fatPct : defaults.fatPct,
      };
    });

  const calc = calculateTargets(draft);
  const targets = calc.targets;
  const phase = draft.phaseType;
  const current = Number(draft.bodyWeight) || 0;
  const goal = Number(draft.goalWeight) || 0;
  const rate = Number(draft.targetRate) || 0;
  const delta = goal > 0 && current > 0 ? Math.abs(goal - current) : 0;
  const directionOk =
    phase === "maintain" || (phase === "cut" ? goal > 0 && goal < current : phase === "gain" ? goal > current : false);
  const weeks = phase !== "maintain" && delta > 0 && rate > 0 ? delta / rate : 0;
  const goalDate = weeks > 0 && draft.startDate ? goalDateLabel(draft.startDate, weeks * 7) : null;

  const missing = [];
  if (!phase) missing.push("pick a goal");
  if (!(current > 0)) missing.push("your body weight");
  if (!(calc.lbm > 0)) missing.push(draft.lbmMode === "direct" ? "your LBM" : "a body-fat estimate");
  if (phase && phase !== "maintain" && !(goal > 0)) missing.push("a goal weight");
  if (phase && phase !== "maintain" && !(rate > 0)) missing.push("a weekly rate");
  if (!draft.startDate) missing.push("a start date");

  const valid =
    calc.valid && !!phase && !!draft.startDate &&
    (phase === "maintain" || (goal > 0 && rate > 0 && directionOk));

  const done = () =>
    onDone({
      inputs: {
        calories: calc.calories, bodyWeight: current,
        bodyFatPct: draft.bodyFatPct === "" ? "" : Number(draft.bodyFatPct),
        lbm: Math.round(calc.lbm * 10) / 10, lbmMode: draft.lbmMode, phaseType: phase,
        rateLbPerWeek: phase === "maintain" ? 0 : rate, activity: draft.activity,
        proteinRatio: Number(draft.proteinRatio), fatPct: Number(draft.fatPct), fiberG: Number(draft.fiberG),
        experienceStyle: normalizeExperienceStyle(draft.experienceStyle),
      },
      targets,
      phase: {
        startDate: draft.startDate, startWeight: current,
        goalWeight: goal > 0 ? goal : current,
        targetRate: phase === "maintain" ? 0 : rate,
        type: phase,
      },
    });

  const field = (name, key, { step = "1", type = "number", placeholder, onChange } = {}) => (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}</div>
      <input
        type={type}
        min={type === "number" ? "0" : undefined}
        step={step}
        placeholder={placeholder}
        value={draft[key]}
        onChange={onChange || set(key)}
        onFocus={(e) => e.target.select?.()}
        style={input}
      />
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <section style={card}>
        <div style={{ fontSize: 24, fontWeight: 900, marginBottom: 6 }}>Pick your goal</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: "#888", lineHeight: 1.5, marginBottom: 14 }}>
          Daily targets first — then add your meals on the Food Log. Each morning, copy yesterday&rsquo;s meals with one tap.
          Protein and fat stay fixed; carbs are the dial you adjust as your rate changes.
          Pick the level that sounds like you below and protein/fat set themselves — no need to know the numbers.
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {GOALS.map((g) => (
            <button key={g.key} onClick={() => pickGoal(g.key)} aria-pressed={phase === g.key} style={goalBtn(phase === g.key)}>
              <div style={{ fontSize: 15, fontWeight: 900 }}>{g.label}</div>
              <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, marginTop: 2 }}>{g.sub}</div>
            </button>
          ))}
        </div>

        <div style={{ ...label, marginBottom: 8 }}>Phase</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
          {field("Start date", "startDate", { type: "date" })}
          {field("Goal wt (lb)", "goalWeight", {
            placeholder: phase === "maintain" ? "same as now" : phase === "gain" ? "e.g. 190" : "e.g. 165",
          })}
          {phase !== "maintain" &&
            field(phase === "gain" ? "Gain (lb/wk)" : "Loss (lb/wk)", "targetRate", {
              step: "0.1",
              placeholder: phase === "gain" ? "e.g. 0.25" : "e.g. 1.0",
              onChange: setRate,
            })}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.5, marginTop: 10 }}>
          {!phase ? (
            "Pick cutting, maintaining or gaining above to set your timeline."
          ) : phase === "maintain" ? (
            <>Maintaining — no goal date. {current > 0 ? `Hold around ${current} lb` : "Hold your current weight"} and adjust calories if the trend drifts.</>
          ) : weeks > 0 && directionOk ? (
            <>
              {current} → {goal} lb is {Math.round(delta * 10) / 10} lb at {rate} lb/wk ≈{" "}
              <b>{Math.round(weeks * 10) / 10} weeks</b>
              {goalDate ? <> — goal around <b>{goalDate}</b></> : null}.
            </>
          ) : goal > 0 && current > 0 && !directionOk ? (
            <span style={{ color: "#a4302a" }}>
              Goal weight is {goal === current ? "the same as" : phase === "cut" ? "above" : "below"} your current weight — check the direction for a {phase === "cut" ? "cut" : "gain"}.
            </span>
          ) : (
            "Enter your current weight below, plus a goal weight and weekly rate, to see your timeline."
          )}
        </div>

        <div style={{ ...label, margin: "16px 0 8px" }}>Your numbers · daily targets</div>
        <TargetCalculator
          draft={draft}
          hidePhaseSelector
          hideRate
          onChange={(next, meta) => {
            // Only a hand-typed protein/fat counts as touched; style
            // defaults and the fat-floor auto-adjust must not lock the
            // fields against later goal/style picks.
            if (meta?.edited === "proteinRatio" || (!meta && next.proteinRatio !== draft.proteinRatio)) setProteinTouched(true);
            if (meta?.edited === "fatPct" || (!meta && next.fatPct !== draft.fatPct)) setFatTouched(true);
            setDraft(next.rateLbPerWeek !== draft.rateLbPerWeek ? { ...next, targetRate: next.rateLbPerWeek } : next);
          }}
        />
        <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 8, lineHeight: 1.4 }}>
          Not sure of your body fat? Estimate it — you can adjust everything later in Settings, or type targets manually there. Activity level sets your starting TDEE estimate; it adapts from your logs and weigh-ins.
        </div>
      </section>
      <button
        onClick={done}
        disabled={!valid}
        style={{ background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 14, padding: "14px 20px", fontSize: 15, fontWeight: 900, cursor: "pointer", opacity: valid ? 1 : 0.3 }}
      >
        Start — build my meals
      </button>
      {!valid && missing.length > 0 && (
        <div style={{ fontSize: 12, fontWeight: 600, color: "#888", textAlign: "center" }}>
          To continue: {missing.join(", ")}.
        </div>
      )}
      <button onClick={onSwitch} style={{ background: "none", border: "none", fontSize: 12, fontWeight: 800, color: "#888", cursor: "pointer" }}>
        Switch person
      </button>
    </div>
  );
}
