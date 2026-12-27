"use client";

import { useState } from "react";
import { MACRO_COLORS } from "@/lib/constants";

const r = Math.round;
const ROWS = [
  ["protein", "Protein", "p", "proteinG"],
  ["carb", "Carbs", "c", "carbG"],
  ["fat", "Fat", "f", "fatG"],
  ["fiber", "Fiber", "fi", "fiberG"],
];

const remainingText = (diff, unit) =>
  diff >= 0 ? `${diff.toLocaleString()} ${unit} remaining` : `${Math.abs(diff).toLocaleString()} ${unit} over target`;

// Readable nutrition banner shared by Dashboard and Food Log. Every
// remaining/over number is labeled with what it refers to -- never a bare
// "8 over".
export default function MacroSummary({ totals, targets, title = null, compact = false }) {
  const [view, setView] = useState("totals"); // totals | remaining
  const cal = Math.max(0, Number(targets.calories) || 0);
  const kcal = Math.max(0, Number(totals.kcal) || 0);
  const left = r(cal) - r(kcal);
  const pct = cal > 0 ? Math.min(100, Math.max(0, (kcal / cal) * 100)) : 0;
  return (
    <section aria-label={title || "Nutrition totals"} style={{ background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: compact ? 12 : 16, padding: compact ? "9px 11px" : 16, boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: compact ? 4 : 8 }}>
        <div style={{ fontSize: 10, fontWeight: 800, color: "#999", letterSpacing: "0.1em", textTransform: "uppercase" }}>{title || "Nutrition"}</div>
        <div role="group" aria-label="Nutrition banner view" style={{ display: "flex", background: "#f3f3f3", borderRadius: 999, padding: 3 }}>
          {[["totals", "Consumed"], ["remaining", "Remaining"]].map(([key, lbl]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              style={{ border: "none", borderRadius: 999, padding: compact ? "3px 9px" : "5px 11px", fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", background: view === key ? "#0a0a0a" : "transparent", color: view === key ? "#fff" : "#777" }}>
              {lbl}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#888" }}>
            {view === "remaining" ? (left >= 0 ? "Calories remaining" : "Calories over target") : "Calories eaten"}
          </div>
          <div style={{ fontSize: compact ? 24 : 34, lineHeight: 1.05, fontWeight: 900, letterSpacing: "-0.02em" }}>
            {(view === "remaining" ? Math.abs(left) : r(kcal)).toLocaleString()}
            <span style={{ fontSize: 15, color: "#888", fontWeight: 800 }}>
              {view === "remaining" ? ` cal ${left >= 0 ? "left" : "over"} · target ${r(cal).toLocaleString()}` : ` / ${r(cal).toLocaleString()} cal target`}
            </span>
          </div>
        </div>
        {cal > 0 && (
          <div style={{ fontSize: 14, fontWeight: 900, padding: compact ? "5px 10px" : "8px 12px", borderRadius: 999, background: left >= 0 ? "#ecfdf5" : "#fff1f0", color: left >= 0 ? "#047857" : "#b42318" }}>
            {remainingText(left, "cal")}
          </div>
        )}
      </div>
      {cal > 0 && (
        <div aria-hidden="true" style={{ height: compact ? 6 : 9, background: "#f0f0f0", borderRadius: 999, overflow: "hidden", marginTop: compact ? 7 : 12 }}>
          <div style={{ height: "100%", width: `${pct}%`, background: kcal > cal ? "#E4574C" : "#0a0a0a", borderRadius: 999 }} />
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: compact ? "repeat(4, 1fr)" : "repeat(auto-fit, minmax(132px, 1fr))", gap: compact ? 5 : 8, marginTop: compact ? 7 : 12 }}>
        {ROWS.map(([macro, name, k, tk]) => {
          const goal = Math.max(0, Number(targets[tk]) || 0);
          const eaten = Math.max(0, Number(totals[k]) || 0);
          const diff = r(goal) - r(eaten);
          const width = goal > 0 ? Math.min(100, Math.max(0, (eaten / goal) * 100)) : 0;
          return (
            <div key={macro} style={{ background: "#fafafa", border: "1px solid #eee", borderRadius: 10, padding: compact ? "6px 7px" : "10px 11px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
                <span style={{ fontSize: compact ? 11 : 13, fontWeight: 900, color: MACRO_COLORS[macro] }}>{name}</span>
                <span style={{ fontSize: compact ? 11 : 13, fontWeight: 900, whiteSpace: "nowrap" }}>
                  {view === "remaining" ? Math.abs(diff) : r(eaten)}
                  <span style={{ color: "#888", fontWeight: 700 }}>{view === "remaining" ? `g ${diff >= 0 ? "left" : "over"}` : ` / ${r(goal)}g`}</span>
                </span>
              </div>
              <div aria-hidden="true" style={{ height: 6, background: "#ececec", borderRadius: 999, overflow: "hidden", margin: compact ? "5px 0 3px" : "8px 0 6px" }}>
                <div style={{ height: "100%", width: `${width}%`, background: MACRO_COLORS[macro] }} />
              </div>
              <div style={{ fontSize: compact ? 9 : 11, fontWeight: 800, color: diff >= 0 ? "#666" : "#b42318", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {goal > 0 ? (view === "remaining" ? `${r(eaten)}g eaten of ${r(goal)}g target` : remainingText(diff, "g")) : "No target set"}
              </div>
            </div>
          );
        })}
      </div>
      {totals.micros && (totals.micros.na > 0 || totals.micros.k > 0) && (
        <div style={{ fontSize: 11, fontWeight: 600, color: "#888", marginTop: 10, lineHeight: 1.5 }}>
          Micros (partial data): sodium {Math.round(totals.micros.na)}mg · potassium {Math.round(totals.micros.k)}mg ·
          calcium {Math.round(totals.micros.ca)}mg ({Math.round((totals.micros.ca / 1000) * 100)}% DV) ·
          iron {totals.micros.fe.toFixed(1)}mg ({Math.round((totals.micros.fe / 18) * 100)}% DV) ·
          vit C {Math.round(totals.micros.vc)}mg ({Math.round((totals.micros.vc / 90) * 100)}% DV) ·
          vit D {totals.micros.vd.toFixed(1)}mcg ({Math.round((totals.micros.vd / 20) * 100)}% DV)
        </div>
      )}
    </section>
  );
}
