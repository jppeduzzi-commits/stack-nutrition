"use client";

import { useState } from "react";
import { ACTIVITY_LEVELS, EXPERIENCE_STYLES, calculateTargets, experienceStyleDefaults } from "@/lib/solver";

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

// Experience / goal style: sets protein + fat defaults so nobody needs
// to know the numbers. Beginner = higher fat, moderate protein, less
// strict; athlete = balanced; contest-style = high protein, fat pushed
// low toward (never below) the fat floor. Labels adapt to the phase;
// the stored key (inputs.experienceStyle) is the same either way.
const STYLE_COPY = {
  beginner: {
    cut: "Beginner weight loss",
    other: "Beginner",
    sub: "New to this — more fat for satiety, moderate protein, less strict. Close enough counts.",
  },
  athlete: {
    cut: "Athlete fat loss",
    other: "Athlete",
    sub: "Training hard — balanced fat and carbs to fuel performance while you lean out.",
  },
  contest: {
    cut: "Bodybuilder contest-style",
    other: "Bodybuilder",
    sub: "Very lean goal — high protein, fat pushed low (never below the minimum). Strict, lean foods required.",
  },
};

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

function Field({ label, value, onChange, step = "1", disabled, hint, placeholder }) {
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{label}</div>
      <input
        type="number"
        min="0"
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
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
// Onboarding renders its own prominent goal selector + phase rate at the
// top, so it hides those two controls here (hidePhaseSelector / hideRate)
// instead of showing duplicates. Strategy uses the defaults and is
// unaffected; saved inputs render exactly as before, and empty values
// (a brand-new user) show placeholders with a graceful preview.
//
// The experience-style selector (showStyleSelector, on by default so
// Strategy gets it too; pass false to hide) writes draft.experienceStyle
// and applies that style's protein/fat defaults. Fields the user typed
// by hand are never overwritten -- by re-picking a style, changing phase,
// or the fat-% auto-adjust that keeps a style default above the fat
// floor as weight/calories are entered. onChange receives a second
// `meta` arg ({ source, edited }) so parents can tell a typed edit from
// an applied default; existing one-arg handlers ignore it.
export default function TargetCalculator({ draft, onChange, hidePhaseSelector = false, hideRate = false, showStyleSelector = true }) {
  // Which macro fields were typed by hand in this session, and whether a
  // style was explicitly picked here (vs. merely loaded from saved
  // inputs, whose protein/fat may be manual values from before).
  const [touched, setTouched] = useState({ proteinRatio: false, fatPct: false });
  const [stylePicked, setStylePicked] = useState(false);
  const calc = calculateTargets(draft);
  const lbmMode = draft.lbmMode === "direct" ? "direct" : "bf";
  // No goal picked yet (new user): don't pretend it's a cut. Strategy
  // drafts always carry a phase, so this only affects empty onboarding.
  const phaseType = ["cut", "maintain", "gain"].includes(draft.phaseType) ? draft.phaseType : null;
  const rate = Number(draft.rateLbPerWeek) || 0;
  // Fat floor scales with lean body mass, not total weight: fat mass
  // itself doesn't need dietary fat to support it. 0.3 g/lb LBM
  // (180 lb LBM -> 54 g). It is a MINIMUM, not a target -- most people
  // should eat well above it (75-85 g is fine for many, trading carbs).
  const fatFloorG = calc.lbm > 0 ? Math.round(0.3 * calc.lbm) : 0;
  const t = calc.targets;
  const fmt = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : "—");
  const styleKey = EXPERIENCE_STYLES.some((s) => s.key === draft.experienceStyle) ? draft.experienceStyle : null;
  const styleDefaults = styleKey ? experienceStyleDefaults(styleKey, { ...draft, phaseType: phaseType || "cut" }) : null;
  const styleBaseFatPct = styleKey
    ? EXPERIENCE_STYLES.find((s) => s.key === styleKey).fatPct[phaseType || "cut"]
    : null;

  // Apply the chosen style's protein/fat defaults to `next`. A field is
  // only (re)set when it wasn't typed by hand AND either the user just
  // picked the style / picked it this session, or its current value is
  // exactly the style's previous default (so saved manual values loaded
  // from a previous session survive phase/weight edits).
  const withStyleDefaults = (next, { force = false } = {}) => {
    if (!next.experienceStyle) return next;
    const defaults = experienceStyleDefaults(next.experienceStyle, next);
    if (!defaults) return next;
    const prevDefaults = experienceStyleDefaults(next.experienceStyle, draft);
    const out = { ...next };
    for (const key of ["proteinRatio", "fatPct"]) {
      const wasDefault = prevDefaults && Number(draft[key]) === prevDefaults[key];
      if (!touched[key] && (force || stylePicked || wasDefault)) {
        out[key] = defaults[key];
      }
    }
    return out;
  };

  const set = (key) => (e) => {
    const raw = e.target.value;
    const next = { ...draft, [key]: raw === "" ? "" : Number(raw) };
    if (key === "proteinRatio" || key === "fatPct") {
      setTouched((prev) => ({ ...prev, [key]: true }));
      onChange(next, { source: "field", edited: key });
    } else {
      // Weight / body fat / LBM / rate move calories and the fat floor,
      // so a style's fat % default re-clamps above the floor.
      onChange(withStyleDefaults(next), { source: "field", edited: key });
    }
  };

  const pickStyle = (key) => {
    setStylePicked(true);
    onChange(withStyleDefaults({ ...draft, experienceStyle: key }, { force: true }), {
      source: "style",
      edited: null,
    });
  };

  const pickPhase = (key) => {
    onChange(withStyleDefaults({ ...draft, phaseType: key }), { source: "phase", edited: null });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {!hidePhaseSelector && (
        <div style={{ display: "flex", gap: 6 }}>
          {PHASES.map((p) => (
            <button key={p.key} onClick={() => pickPhase(p.key)} style={segBtn(phaseType === p.key)}>
              {p.label}
            </button>
          ))}
        </div>
      )}

      {showStyleSelector && (
        <div>
          <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 4 }}>
            Which sounds like you? <span style={{ color: "#bbb", fontWeight: 600 }}>Sets protein &amp; fat for you — edit them anytime.</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {EXPERIENCE_STYLES.map((s) => {
              const copy = STYLE_COPY[s.key];
              const active = styleKey === s.key;
              return (
                <button
                  key={s.key}
                  onClick={() => pickStyle(s.key)}
                  aria-pressed={active}
                  style={{
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: `1.5px solid ${active ? "#0a0a0a" : "#e8e8e8"}`,
                    background: active ? "#0a0a0a" : "#fff",
                    color: active ? "#fff" : "#0a0a0a",
                    cursor: "pointer",
                    fontFamily: "inherit",
                    textAlign: "left",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 900 }}>{phaseType === "cut" || !phaseType ? copy.cut : copy.other}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.65, marginTop: 1, lineHeight: 1.4 }}>{copy.sub}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 8 }}>
        <Field label="Body wt (lb)" value={draft.bodyWeight} onChange={set("bodyWeight")} placeholder="e.g. 180" />
        {lbmMode === "bf" ? (
          <Field
            label="Body fat % (est.)"
            value={draft.bodyFatPct ?? (calc.bodyFatPct ? Math.round(calc.bodyFatPct * 10) / 10 : "")}
            onChange={set("bodyFatPct")}
            step="0.5"
            placeholder="e.g. 15"
            hint={calc.lbm > 0 ? `→ LBM ≈ ${fmt(calc.lbm)} lb` : "estimate is fine"}
          />
        ) : (
          <Field label="LBM (lb)" value={draft.lbm} onChange={set("lbm")} placeholder="e.g. 150" hint={calc.bodyFatPct > 0 ? `≈ ${Math.round(calc.bodyFatPct * 10) / 10}% body fat` : "lean body mass"} />
        )}
        {!hideRate && phaseType && phaseType !== "maintain" && (
          <Field
            label={phaseType === "cut" ? "Lose (lb/wk)" : "Gain (lb/wk)"}
            value={draft.rateLbPerWeek}
            onChange={set("rateLbPerWeek")}
            step="0.1"
            placeholder={phaseType === "cut" ? "e.g. 1.0" : "e.g. 0.25"}
          />
        )}
        <Field label="Protein (g/lb LBM)" value={draft.proteinRatio} onChange={set("proteinRatio")} step="0.05" placeholder="e.g. 1.2"
          hint={styleDefaults ? `${STYLE_COPY[styleKey].other.toLowerCase()}: ~${styleDefaults.proteinRatio} suggested — edit freely` : phaseType === "cut" ? "cut: 1.2–1.4 suggested" : phaseType ? "maintain/gain: ~1.0 suggested" : "1.0–1.4 depending on goal"} />
        <Field label="Fat (% cal)" value={draft.fatPct} onChange={set("fatPct")} placeholder="e.g. 25"
          hint={fatFloorG > 0 ? `minimum ≈ ${fatFloorG}g — not a target, most eat well above` : "minimum ≈ 0.3g/lb LBM — not a target"} />
        <Field label="Fiber (g)" value={draft.fiberG ?? 30} onChange={set("fiberG")} placeholder="e.g. 30" hint={t.calories > 0 ? `~14g/1000 cal ≈ ${Math.round(t.calories * 0.014)}g` : "~14g per 1000 cal"} />
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button
          onClick={() =>
            onChange(
              withStyleDefaults(
                lbmMode === "bf"
                  ? { ...draft, lbmMode: "direct", lbm: calc.lbm > 0 ? Math.round(calc.lbm) : draft.lbm }
                  : // Carry the edited LBM across as the equivalent body-fat %
                    // so switching modes doesn't resurrect a stale estimate.
                    { ...draft, lbmMode: "bf", bodyFatPct: calc.bodyFatPct > 0 ? Math.round(calc.bodyFatPct * 10) / 10 : draft.bodyFatPct }
              ),
              { source: "lbmMode", edited: null }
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
          onChange={(e) => onChange(withStyleDefaults({ ...draft, activity: e.target.value }), { source: "activity", edited: null })}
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
            {phaseType && phaseType !== "maintain" && rate > 0 && (
              <>
                {" "}· {phaseType === "cut" ? "deficit" : "surplus"} {fmt(Math.abs(calc.adjustment))} cal for {calc.rateLbPerWeek} lb/wk
              </>
            )}
            <div style={{ fontSize: 14, fontWeight: 900, color: "#0a0a0a", marginTop: 4 }}>
              = {fmt(t.calories)} cal · {fmt(t.proteinG)}P {fmt(t.carbG)}C {fmt(t.fatG)}F {fmt(t.fiberG)} fiber
            </div>
            {styleDefaults && (
              <div>
                {phaseType === "cut" || !phaseType ? STYLE_COPY[styleKey].cut : STYLE_COPY[styleKey].other} defaults: protein{" "}
                {styleDefaults.proteinRatio} g/lb LBM, fat {styleDefaults.fatPct}% of calories
                {styleDefaults.fatPct > styleBaseFatPct
                  ? ` (raised from ${styleBaseFatPct}% so fat stays above your ${fatFloorG}g minimum)`
                  : ""}
                . Type over either field and your numbers stick.
                {styleKey === "beginner" && " Hit calories and protein most days — exact fat/carbs matter less."}
              </div>
            )}
            {fatFloorG > 0 && (
              <div>
                Fat floor ≈ {fatFloorG}g (0.3 g/lb LBM) is a <b>minimum</b> for hormones, not a target — most people
                should eat well above it. 75–85g of fat is fine for many; just trade carbs to keep calories the same.
                {t.fatG >= fatFloorG && t.fatG < fatFloorG * 1.15 && (
                  <> Your {fmt(t.fatG)}g is close to that minimum — contest-style territory, only if that&rsquo;s intentional and sustainable for you.</>
                )}
              </div>
            )}
            {calc.carbsSqueezed && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>
                Protein + fat alone exceed that calorie goal, so carbs hit zero and the numbers don&rsquo;t add up.
                Lower the rate, protein, or fat % — or raise calories manually after calculating.
              </div>
            )}
            {phaseType === "cut" && Number(draft.proteinRatio) > 0 &&
              Number(draft.proteinRatio) < (styleKey === "beginner" ? 0.9 : 1.1) && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>Protein looks low for a cut — {styleKey === "beginner" ? "~1.1" : "1.2–1.4"} g/lb LBM protects muscle, especially aggressive cuts.</div>
            )}
            {t.fatG > 0 && fatFloorG > 0 && t.fatG < fatFloorG && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>
                Fat is below the minimum (~0.3 g/lb lean body mass ≈ {fatFloorG}g for you) — that floor is the least
                hormones need, not a goal. Raise fat % (most people do well well above the floor, e.g. 75–85g) and
                let carbs come down.
              </div>
            )}
            {phaseType === "gain" && calc.rateLbPerWeek > 0.5 && (
              <div style={{ color: "#a4302a", fontWeight: 700 }}>Gain rate over 0.5 lb/wk mostly adds fat — lean gains are slow. Consider 0.25–0.5.</div>
            )}
            {phaseType && phaseType !== "maintain" && !(rate > 0) && (
              <div>Enter a weekly {phaseType === "cut" ? "loss" : "gain"} rate to set your {phaseType === "cut" ? "deficit" : "surplus"} — showing maintenance calories for now.</div>
            )}
            {!phaseType && <div>Pick cutting, maintaining or gaining to finish the calculation.</div>}
            {!calc.carbsSqueezed && !(Number(draft.proteinRatio) > 0) && <div>Set protein (g/lb LBM) to finish the calculation.</div>}
            {!calc.carbsSqueezed && Number(draft.proteinRatio) > 0 && !(Number(draft.fatPct) > 0) && (
              <div>Set fat (% of calories) to finish the calculation.</div>
            )}
          </>
        ) : (
          "Enter body weight and a body-fat estimate (or LBM) to calculate your baseline. Pick a style above and protein/fat set themselves — the fat floor we'll show is a minimum, not a target; most people eat well above it."
        )}
      </div>
    </div>
  );
}
