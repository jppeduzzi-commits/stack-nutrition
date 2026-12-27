"use client";

import { averagesSummary } from "@/lib/averages";
import { formatKey } from "@/lib/log";
import { fmtLb } from "@/lib/weight";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const r = Math.round;
const SIGNAL_COLORS = { ontrack: "#10B981", slow: "#E4574C", fast: "#F59E0B", collecting: "#888", upcoming: "#888" };

function Row({ name, a, b }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: "1px solid #f0f0f0", padding: "7px 0", fontSize: 13, fontWeight: 700 }}>
      <span style={{ color: "#888" }}>{name}</span>
      <span>
        {a}
        {b != null && <span style={{ color: "#bbb", fontWeight: 600 }}> · {b}</span>}
      </span>
    </div>
  );
}

const intake = (x) => (x ? `${r(x.kcal)} cal · ${r(x.p)}P ${r(x.c)}C ${r(x.f)}F ${r(x.fi)} fiber` : "—");

// The numbers that run a cut: average intake, average weight/steps, and
// actual loss rate vs target. Left value = last 7 days, right = phase.
export default function AveragesCard({ days, weights, steps, phase, today, maintenance, targetCalories }) {
  const s = averagesSummary({ days, weights, steps, phase, today });
  const p = s.phase;
  return (
    <section style={card}>
      <div style={{ ...label, marginBottom: 4 }}>Expenditure, goal & averages</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, margin: "10px 0 4px" }}>
        <div style={{ background: "#fafafa", border: "1px solid #eee", borderRadius: 12, padding: 12 }}>
          <div style={label}>Est. expenditure</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>
            {s.adaptive ? `${r(s.adaptive.tdee).toLocaleString()}` : maintenance > 0 ? `${r(maintenance).toLocaleString()}` : "—"}
            <span style={{ fontSize: 12, color: "#888", fontWeight: 800 }}> cal/day</span>
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 2 }}>{s.adaptive ? "Adaptive from intake + weight trend" : "Calculated estimate for now"}</div>
        </div>
        <div style={{ background: "#fafafa", border: "1px solid #eee", borderRadius: 12, padding: 12 }}>
          <div style={label}>Goal progress</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>
            {p && p.toGoal !== null && p.goal > 0 ? (p.toGoal > 0.05 ? `${fmtLb(p.toGoal)} lb` : "Reached") : s.weightAvg !== null ? `${fmtLb(s.weightAvg)} lb` : "—"}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 2 }}>
            {p && p.toGoal !== null && p.goal > 0 ? `to ${fmtLb(p.goal)} lb goal${p.weeksLeft ? ` · ~${Math.ceil(p.weeksLeft)} wks` : ""}` : "7-day average weight"}
          </div>
        </div>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginBottom: 6 }}>
        Last 7 days · phase to date (from {formatKey(s.phaseFrom, today)})
      </div>
      <Row name="Intake / day" a={intake(s.last7)} b={s.phaseAvg ? `${intake(s.phaseAvg)} (${s.phaseAvg.days}d)` : null} />
      <Row
        name="Steps / day"
        a={s.steps7 ? r(s.steps7.avg).toLocaleString() : "—"}
        b={s.stepsPhase ? r(s.stepsPhase.avg).toLocaleString() : null}
      />
      <Row name="Weight (7-day avg)" a={s.weightAvg !== null ? `${fmtLb(s.weightAvg)} lb` : "—"} />
      <Row
        name="Est. TDEE"
        a={
          s.adaptive
            ? `${r(s.adaptive.tdee).toLocaleString()} cal`
            : maintenance > 0
              ? `${r(maintenance).toLocaleString()} cal`
              : "—"
        }
        b={
          s.adaptive
            ? `adaptive: intake + weight trend${targetCalories > 0 ? ` · target ${r(targetCalories).toLocaleString()}` : ""}`
            : maintenance > 0
              ? "calculated estimate — adapts after ~2 wks of logs + weigh-ins"
              : null
        }
      />
      {p ? (
        <>
          <Row
            name={p.type === "gain" ? "Gain rate" : p.type === "maintain" ? "Weight change" : "Loss rate"}
            a={
              p.type === "maintain"
                ? p.changeRate !== null
                  ? `${p.changeRate >= 0 ? "+" : ""}${p.changeRate.toFixed(1)} lb/wk`
                  : "—"
                : p.rate !== null
                  ? `${p.rate.toFixed(1)} lb/wk`
                  : "—"
            }
            b={p.type !== "maintain" && p.target > 0 ? `target ${p.target.toFixed(1)}` : null}
          />
          {p.toGoal !== null && p.goal > 0 && (
            <Row
              name="To goal"
              a={p.toGoal > 0.05 ? `${fmtLb(p.toGoal)} lb to ${fmtLb(p.goal)}` : "Goal reached"}
              b={p.weeksLeft ? `~${Math.ceil(p.weeksLeft)} wks at this rate` : null}
            />
          )}
          {p.signal && (
            <div style={{ marginTop: 10, fontSize: 13, fontWeight: 800, color: SIGNAL_COLORS[p.signal.kind] || "#0a0a0a", lineHeight: 1.45 }}>
              {p.signal.text}
            </div>
          )}
        </>
      ) : (
        <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 }}>
          Set a phase in Settings (start/goal weight, target loss rate) to track rate vs target here.
        </div>
      )}
    </section>
  );
}
