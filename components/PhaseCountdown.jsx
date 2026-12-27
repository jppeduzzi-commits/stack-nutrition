"use client";

import { parseKey } from "@/lib/log";
import { phaseCountdown } from "@/lib/phase";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const fmtDate = (key) =>
  key ? parseKey(key).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
const TYPE_LABEL = { cut: "Cut", gain: "Gain", maintain: "Maintain" };
const PACE_STYLE = {
  ontrack: ["#ecfdf5", "#047857"],
  ahead: ["#ecfdf5", "#047857"],
  behind: ["#fffbeb", "#b45309"],
  collecting: ["#f5f5f5", "#888"],
  upcoming: ["#f5f5f5", "#888"],
};

// The phase countdown, identical on the Dashboard and in Settings:
// start, total length, day X of Y, days left, goal date, pace vs the
// expected trend, and whether a calorie adjustment is suggested.
// `bare` renders without its own card for embedding in the Settings
// check-in panel, which owns the Accept-adjustment button.
export default function PhaseCountdown({ phase, weights, today, bare = false }) {
  const c = phaseCountdown(phase, weights, today);
  if (!c) return null;
  const [paceBg, paceFg] = PACE_STYLE[c.pace.kind] || PACE_STYLE.collecting;
  const tile = (lbl, value, sub) => (
    <div style={{ background: "#fafafa", border: "1px solid #eee", borderRadius: 12, padding: "10px 12px", minWidth: 0 }}>
      <div style={label}>{lbl}</div>
      <div style={{ fontSize: 17, fontWeight: 900, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</div>
      {sub && <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 1, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );

  const body = (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={label}>Phase countdown · {TYPE_LABEL[c.type]}</div>
        <span style={{ background: paceBg, color: paceFg, borderRadius: 999, padding: "4px 10px", fontSize: 11, fontWeight: 900 }}>
          {c.pace.label}
        </span>
      </div>
      <div style={{ fontSize: 24, fontWeight: 900, marginTop: 8, lineHeight: 1.2 }}>
        {!c.started
          ? `Starts in ${c.daysUntilStart} day${c.daysUntilStart === 1 ? "" : "s"}`
          : c.totalDays
            ? `Day ${c.dayNumber} of ${c.totalDays}`
            : `Day ${c.dayNumber}`}
        {c.started && c.daysLeft !== null && (
          <span style={{ fontSize: 13, fontWeight: 800, color: "#888" }}>
            {" "}· {c.daysLeft} day{c.daysLeft === 1 ? "" : "s"} left
          </span>
        )}
      </div>
      {c.progressPct !== null && (
        <div aria-hidden="true" style={{ height: 8, background: "#f0f0f0", borderRadius: 999, marginTop: 10, overflow: "hidden" }}>
          <div style={{ width: `${c.progressPct}%`, height: "100%", background: "#0a0a0a", borderRadius: 999 }} />
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))", gap: 8, marginTop: 12 }}>
        {tile("Started", fmtDate(c.startDate), c.start > 0 && c.goal > 0 ? `${c.start} → ${c.goal} lb` : null)}
        {c.totalDays
          ? tile("Goal date", fmtDate(c.goalDate), `${Math.round(c.totalWeeks * 10) / 10} weeks · ${c.totalDays} days total`)
          : tile("Goal date", "Open-ended", c.type === "maintain" ? "Maintain — no end date" : "Set a goal + rate in Settings")}
        {tile(
          "Expected today",
          c.expectedWeight ? `${Math.round(c.expectedWeight * 10) / 10} lb` : "—",
          c.avgWeight !== null
            ? `Trend avg ${Math.round(c.avgWeight * 10) / 10} lb${c.positionLb !== null && c.started && c.daysIn >= 7 ? ` · ${Math.abs(Math.round(c.positionLb * 10) / 10)} lb ${c.positionLb >= 0 ? "ahead" : "behind"}` : ""}`
            : "Weigh in to see pace"
        )}
        {tile("Target rate", c.target > 0 ? `${c.target} lb/wk` : "—", c.rate !== null ? `Actual ${Math.round(c.rate * 10) / 10} lb/wk` : "Rate after ~2 wks of weigh-ins")}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.55, marginTop: 10 }}>
        {c.adjustment.text}
      </div>
      <div style={{ fontSize: 12, fontWeight: 900, marginTop: 4, color: c.adjustment.suggested ? "#b45309" : "#047857" }}>
        {c.adjustment.suggested
          ? `Calorie adjustment suggested${c.adjustment.carbCut ? ` — about ${c.adjustment.carbCut}g carbs/day` : ""} (protein/fat stay put).`
          : c.adjustment.optional
            ? "No adjustment needed — adding some carbs back is optional if energy or training suffer."
            : "No calorie adjustment suggested right now."}
      </div>
    </>
  );

  return bare ? (
    <div aria-label="Phase countdown">{body}</div>
  ) : (
    <section style={card} aria-label="Phase countdown">{body}</section>
  );
}
