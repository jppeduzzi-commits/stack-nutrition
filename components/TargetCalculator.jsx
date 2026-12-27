"use client";

import { ACTIVITY_LEVELS, calculateTargets } from "@/lib/solver";

const inputStyle = {
  width: "100%",
  border: "1.5px solid #e8e8e8",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 16, // below 16 iOS zooms the page on focus
  fontWeight: 700,
  color: "#0a0a0a",
  outline: "none",
  background: "#fff",
};

const PHASES = [
  { key: "cut", label: "Cutting" },
  { key: "maintain", label: "Maintaining" },
  { key: "gain", label: "Gaining" },
];

function segBtn(active) {
  return {
    flex: 1,
    padding: "8px 6px",
    borderRadius: 10,
    border: `1.5px solid ${active ? "#0a0a0a" : "#e8e8e8"}`,
    background: active ? "#0a0a0a" : "#fff",
    color: active ? "#fff" : "#0a0a0a",
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
    fontFamily: "inherit",
  };
}

function Field({ label, value, onChange, step = "1", disabled, hint }) {
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{label}</div>
      <input
        type="number"
        min="0"
        step={step}
        value={value ?? ""}
        disabled={disabled}
        onChange={onChange}
        onFocus={(e) => e.target.select()}
        style={{ ...inputStyle, opacity: disabled ? 0.55 : 1 }}
      />
      {hint && <div style={{ fontSize: 9, fontWeight: 600, color: "#bbb", marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

// Shared calculator fields for Strategy and Onboarding. `draft` holds the
// raw inputs; the preview shows exactly how the numbers are derived so the
// baseline is never a black box. Applying is the parent's job (button).
export default function TargetCalculator({ draft, onChange }) {
  const set = (key) => (e) => {
    const raw = e.target.value;
    onChange({ ...draft, [key]: raw === "" ? "" : Number(raw) });
  };
  const calc = calculateTargets(draft);
  const lbmMode = draft.lbmMode === "direct" ? "direct" : "bf";
  const phaseType = calc.phaseType;
  const t = calc.targets;
  const fmt = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : "—");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 6 }}>
        {PHASES.map((p) => (
          <button key={p.key} onClick={() => onChange({ ...draft, phaseType: p.key })} style={segBtn(phaseType === p.key)}>
            {p.label}
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
        <Field label="Body wt (lb)" value={draft.bodyWeight} onChange={set("bodyWeight")} />
        {lbmMode === "bf" ? (
          <Field
            label="Body fat % (est.)"
            value={draft.bodyFatPct ?? (calc.bodyFatPct ? Math.round(calc.bodyFatPct * 10) / 10 : "")}
            onChange={set("bodyFatPct")}
            step="0.5"
            hint={calc.lbm > 0 ? `→ LBM ≈ ${fmt(calc.lbm)} lb` : "estimate is fine"}
          />
        ) : (
          <Field label="LBM (lb)" value={draft.lbm} onChange={set("lbm")} hint={calc.bodyFatPct > 0 ? `≈ ${Math.round(calc.bodyFatPct * 10) / 10}% body fat` : undefined} />
        )}
        {phaseType !== "maintain" && (
          <Field
            label={phaseType === "cut" ? "Lose (lb/wk)" : "Gain (lb/wk)"}
            value={draft.rateLbPerWeek}
            onChange={set("rateLbPerWeek")}
            step="0.1"
          />
        )}
        <Field label="Protein (g/lb LBM)" value={draft.proteinRatio} onChange={set("proteinRatio")} step="0.1"
          hint={phaseType === "cut" ? "cut: 1.2–1.4 suggested" : "maintain/gain: ~1.0 suggested"} />
        <Field label="Fat (% cal)" value={draft.fatPct} onChange={set("fatPct")}
          hint={calc.lbm > 0 ? `floor ≈ ${Math.round(Math.max(0.3 * (Number(draft.bodyWeight) || calc.lbm), t.calories * 0.2 / 9))}g for hormones` : "keep ≥20% for hormones"} />
        <Field label="Fiber (g)" value={draft.fiberG ?? 30} onChange={set("fiberG")} hint={t.calories > 0 ? `~14g/1000 cal ≈ ${Math.round(t.calories * 0.014)}g` : "~14g per 1000 cal"} />
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button
          onClick={() =>
            onChange(
              lbmMode === "bf"
                ? { ...draft, lbmMode: "direct", lbm: calc.lbm > 0 ? Math.round(calc.lbm) : draft.lbm }
                : // Carry the edited LBM across as the equivalent body-fat %
                  // so switching modes doesn't resurrect a stale estimate.
                  { ...draft, lbmMode: "bf", bodyFatPct: calc.bodyFatPct > 0 ? Math.round(calc.bodyFatPct * 10) / 10 : draft.bodyFatPct }
            )
          }
          style={{ background: "none", border: "none", padding: 0, fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit" }}
        >
          {lbmMode === "bf" ? "Know your LBM? Enter it directly" : "Use body fat % instead"}
        </button>
        <div style={{ flex: 1 }} />
        <select
          aria-label="Activity level"
          value={calc.activity.key}
          onChange={(e) => onChange({ ...draft, activity: e.target.value })}
          style={{ ...inputStyle, width: "auto", fontSize: 12, padding: "6px 8px" }}
        >
          {ACTIVITY_LEVELS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
            </option>
          ))}
        </select>
      </div>

      <div style={{ background: "#fafafa", border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "10px 12px", fontSize: 12, fontWeight: 600, color: "#555", lineHeight: 1.6 }}>
        {calc.lbm > 0 ? (
          <>
            LBM ≈ <b>{fmt(calc.lbm)} lb</b> · BMR ≈ {fmt(calc.bmr)} cal (370 + 21.6 × LBM in kg) · estimated TDEE (maintenance) ≈{" "}
            <b>{fmt(calc.maintenance)} cal</b> (× {calc.activity.mult} activity)
            {phaseType !== "maintain" && (
              <>
                {" "}· {phaseType === "cut" ? "deficit" : "surplus"} {fmt(Math.abs(calc.adjustment))} cal for {calc.rateLbPerWeek} lb/wk
              </>
            )}
            <div style={{ fontSize: 14, fontWeight: 900, color: "#0a0a0a", marginTop: 4 }}>
              = {fmt(t.calories)} cal · {fmt(t.proteinG)}P {fmt(t.carbG)}C {fmt(t.fatG)}F {fmt(t.fiberG)} fiber
            </div>
            {calc.carbsSqueezed && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>
                Protein + fat alone exceed that calorie goal, so carbs hit zero and the numbers don&rsquo;t add up.
                Lower the rate, protein, or fat % — or raise calories manually after calculating.
              </div>
            )}
            {phaseType === "cut" && Number(draft.proteinRatio) > 0 && Number(draft.proteinRatio) < 1.1 && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>Protein looks low for a cut — 1.2–1.4 g/lb LBM protects muscle, especially aggressive cuts.</div>
            )}
            {t.fatG > 0 && t.fatG < Math.max(0.3 * (Number(draft.bodyWeight) || 0), t.calories * 0.2 / 9) && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>Fat is below the usual floor (~0.3 g/lb body weight or 20% of calories) — hormones need a baseline.</div>
            )}
            {phaseType === "gain" && calc.rateLbPerWeek > 0.5 && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>Gain rate over 0.5 lb/wk mostly adds fat — lean gains are slow. Consider 0.25–0.5.</div>
            )}
            {!calc.carbsSqueezed && !(Number(draft.proteinRatio) > 0) && <div>Set protein (g/lb LBM) to finish the calculation.</div>}
            {!calc.carbsSqueezed && Number(draft.proteinRatio) > 0 && !(Number(draft.fatPct) > 0) && (
              <div>Set fat (% of calories) to finish the calculation.</div>
            )}
          </>
        ) : (
          "Enter body weight and a body-fat estimate (or LBM) to calculate your baseline."
        )}
      </div>
    </div>
  );
}
