"use client";

import { useState } from "react";
import { dayTotals, parseKey, shiftKey } from "@/lib/log";
import { weekRecap, weekStart } from "@/lib/recap";
import { fmtChange, fmtLb, weightTrend } from "@/lib/weight";
import MacroSummary from "./MacroSummary";
import WeightCard from "./WeightCard";
import HistoryPage from "./HistoryPage";
import AveragesCard from "./AveragesCard";
import DailyCard from "./DailyCard";
import PhaseCountdown from "./PhaseCountdown";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const arrow = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "4px 12px", fontSize: 14, fontWeight: 800, color: "#0a0a0a", cursor: "pointer" };
const DAY = { met: ["#0a0a0a", "#fff", "✓"], off: ["#fff", "#0a0a0a", "–"], missed: ["#f5f5f5", "#bbb", ""], notarget: ["#f5f5f5", "#bbb", "?"], today: ["#fff", "#888", "•"], future: ["#fff", "#ddd", ""] };
const short = (key) => parseKey(key).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function DashboardPage({ weights, onSaveWeight, onDeleteWeight, days, today, targets, maintenance, onOpenDay, onSetTargets, steps, photos, phase, onSaveSteps, onDeleteSteps, onSavePhoto, onDeletePhoto }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <MacroSummary title="Today · nutrition targets" totals={dayTotals(days[today])} targets={targets} />
      {phase ? (
        <PhaseCountdown phase={phase} weights={weights} today={today} />
      ) : (
        <button onClick={onSetTargets} style={{ ...card, fontSize: 13, fontWeight: 800, cursor: "pointer", color: "#0a0a0a", textAlign: "left" }}>
          No phase set yet — add a start date, goal and rate in Settings to see your countdown →
        </button>
      )}
      <WeeklyNutrition days={days} today={today} targets={targets} onOpenDay={onOpenDay} />
      <Insights days={days} weights={weights} today={today} targets={targets} maintenance={maintenance} phase={phase} />
      <FocusEnergyHabits days={days} weights={weights} steps={steps} today={today} targets={targets} maintenance={maintenance} onOpenDay={onOpenDay} />
      {!(targets.calories > 0) && (
        <button onClick={onSetTargets} style={{ ...card, fontSize: 13, fontWeight: 800, cursor: "pointer", color: "#0a0a0a" }}>Set your daily targets in Settings →</button>
      )}
      <AveragesCard days={days} weights={weights} steps={steps} phase={phase} today={today} maintenance={maintenance} targetCalories={targets.calories} />
      <WeightCard weights={weights} today={today} onSave={onSaveWeight} onDelete={onDeleteWeight} />
      <DailyCard steps={steps} photos={photos} today={today} onSaveSteps={onSaveSteps} onDeleteSteps={onDeleteSteps} onSavePhoto={onSavePhoto} onDeletePhoto={onDeletePhoto} />
      <WeeklyRecap weights={weights} days={days} today={today} onOpenDay={onOpenDay} />
      <div style={{ ...label, marginTop: 8 }}>History</div>
      <HistoryPage days={days} today={today} onOpen={onOpenDay} />
    </div>
  );
}

// Food-log focus, energy balance, and consistency habits -- the three
// questions after "what did I eat": what is left, am I in a deficit, and
// am I logging consistently enough for the numbers to mean anything?
function FocusEnergyHabits({ days, weights, steps, today, targets, maintenance, onOpenDay }) {
  const t = dayTotals(days[today]);
  const gaps = [
    ["calories", Math.round((targets.calories || 0) - t.kcal), "cal"],
    ["protein", Math.round((targets.proteinG || 0) - t.p), "g protein"],
    ["fiber", Math.round((targets.fiberG || 0) - t.fi), "g fiber"],
  ].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const last7 = Array.from({ length: 7 }, (_, i) => shiftKey(today, -(6 - i)));
  const logged = last7.map((d) => ({ date: d, kcal: dayTotals(days[d]).kcal })).filter((d) => d.kcal > 0);
  const avgIntake = logged.length ? logged.reduce((sum, d) => sum + d.kcal, 0) / logged.length : null;
  const balance = avgIntake !== null && maintenance > 0 ? Math.round(avgIntake - maintenance) : null;
  const last14 = Array.from({ length: 14 }, (_, i) => shiftKey(today, -(13 - i)));
  const habitRows = [
    ["Food logged", last14.map((d) => dayTotals(days[d]).kcal > 0)],
    ["Weigh-in", last14.map((d) => Number(weights[d]) > 0)],
    ["Steps", last14.map((d) => Number(steps?.[d]) > 0)],
  ];
  const tile = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
        <section style={tile} aria-label="Food log focus">
          <div style={label}>Food log focus · today</div>
          <div style={{ fontSize: 17, fontWeight: 900, marginTop: 8, lineHeight: 1.35 }}>
            {gaps.length ? `${gaps[0][1].toLocaleString()} ${gaps[0][2]} still to go` : "Targets covered for today"}
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5, marginTop: 4 }}>
            {gaps.length > 1 ? `Also short: ${gaps.slice(1).map((g) => `${g[1]} ${g[2]}`).join(" · ")}.` : "Open the log to adjust a meal or calculate the day."}
          </div>
          <button onClick={() => onOpenDay(today)} style={{ ...arrow, marginTop: 10, padding: "9px 14px" }}>Open today&rsquo;s food log →</button>
        </section>
        <section style={tile} aria-label="Energy balance">
          <div style={label}>Energy balance · last 7 days</div>
          {balance !== null ? (
            <>
              <div style={{ fontSize: 26, fontWeight: 900, marginTop: 8 }}>
                {balance > 0 ? "+" : ""}{balance.toLocaleString()} <span style={{ fontSize: 12, color: "#888" }}>cal/day</span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.55, marginTop: 4 }}>
                Average intake {Math.round(avgIntake).toLocaleString()} cal vs est. expenditure {Math.round(maintenance).toLocaleString()} cal
                {targets.calories > 0 ? ` · target ${Math.round(targets.calories).toLocaleString()} cal` : ""}. {balance < -50 ? "That is a deficit." : balance > 50 ? "That is a surplus." : "That is about maintenance."}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.55, marginTop: 8 }}>
              Log food for a few days and set targets — your average intake vs estimated expenditure will show here.
            </div>
          )}
        </section>
      </div>
      <section style={tile} aria-label="Logging habits">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
          <div style={label}>Habits · last 14 days</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#999" }}>Consistency makes expenditure accurate</div>
        </div>
        {habitRows.map(([name, marks]) => (
          <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
            <div style={{ width: 92, fontSize: 12, fontWeight: 800 }}>{name}</div>
            <div style={{ display: "flex", gap: 3, flex: 1 }}>
              {marks.map((on, i) => (
                <span key={i} title={last14[i]} style={{ flex: 1, height: 14, borderRadius: 4, background: on ? "#0a0a0a" : "#eee" }} />
              ))}
            </div>
            <div style={{ width: 52, textAlign: "right", fontSize: 12, fontWeight: 900 }}>{marks.filter(Boolean).length}/14</div>
          </div>
        ))}
      </section>
    </>
  );
}

// Current-week calorie targets at a glance. Tapping a day opens that day
// in the Food Log, which shows an explicit "Back to Dashboard" button.
function WeekTargets({ days, today, targets, onOpenDay }) {
  const start = weekStart(today);
  const goal = Math.max(0, Number(targets.calories) || 0);
  const list = Array.from({ length: 7 }, (_, i) => {
    const date = shiftKey(start, i);
    const dayGoal = Math.max(0, Number(days[date]?.targets?.calories) || goal);
    return { date, kcal: dayTotals(days[date]).kcal, goal: dayGoal };
  });
  return (
    <section style={card} aria-label="This week nutrition targets">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <div style={label}>This week · calorie target</div>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#999" }}>Tap a day to open it</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5 }}>
        {list.map((d, i) => {
          const pct = d.goal > 0 ? Math.min(100, (d.kcal / d.goal) * 100) : 0;
          const isToday = d.date === today;
          return (
            <button key={d.date} onClick={() => onOpenDay(d.date)} aria-label={`Open ${short(d.date)} in Food Log`}
              style={{ border: isToday ? "2px solid #0a0a0a" : "1.5px solid #e8e8e8", borderRadius: 10, background: "#fff", padding: "7px 2px 8px", cursor: "pointer", color: "#0a0a0a", fontFamily: "inherit" }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: "#999" }}>{"MTWTFSS"[i]}</div>
              <div style={{ fontSize: 14, fontWeight: 900, margin: "1px 0 6px" }}>{parseKey(d.date).getDate()}</div>
              <div aria-hidden="true" style={{ height: 34, background: "#f3f3f3", borderRadius: 6, display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
                <div style={{ width: "100%", height: `${pct}%`, minHeight: d.kcal > 0 ? 3 : 0, background: d.goal > 0 && d.kcal > d.goal ? "#E4574C" : "#0a0a0a" }} />
              </div>
              <div style={{ fontSize: 9, fontWeight: 800, color: "#888", marginTop: 5 }}>{d.kcal > 0 ? `${Math.round(d.kcal)} cal` : "—"}</div>
            </button>
          );
        })}
      </div>
      {goal > 0 && <div style={{ fontSize: 11, fontWeight: 700, color: "#999", marginTop: 8 }}>Daily target {Math.round(goal).toLocaleString()} cal. Today is outlined.</div>}
    </section>
  );
}

function WeeklyRecap({ weights, days, today, onOpenDay }) {
  const thisWeek = weekStart(today);
  const [start, setStart] = useState(thisWeek);
  const [open, setOpen] = useState(true);
  const first = weekStart([...Object.keys(days).filter((k) => days[k]), ...Object.keys(weights)].sort()[0] || today);
  const w = weekRecap(days, start, today);
  const weight = weightTrend(weights, start === thisWeek ? today : w.end);
  const isCurrent = start === thisWeek;

  if (!open) {
    return (
      <section style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div style={label}>Weekly recap</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#888", marginTop: 2 }}>Closed</div>
          </div>
          <button style={arrow} onClick={() => setOpen(true)}>Show recap</button>
        </div>
      </section>
    );
  }

  return (
    <section style={card} aria-label="Weekly recap">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button aria-label="Previous week" style={{ ...arrow, opacity: start <= first ? 0.3 : 1 }} disabled={start <= first} onClick={() => setStart(shiftKey(start, -7))}>‹</button>
        <div style={{ textAlign: "center" }}>
          <div style={label}>Weekly recap</div>
          <div style={{ fontSize: 14, fontWeight: 900, marginTop: 2 }}>{isCurrent ? "This week" : `${short(w.start)} – ${short(w.end)}`}</div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button aria-label="Next week" style={{ ...arrow, opacity: start >= thisWeek ? 0.3 : 1 }} disabled={start >= thisWeek} onClick={() => setStart(shiftKey(start, 7))}>›</button>
          <button aria-label="Close weekly recap" style={arrow} onClick={() => setOpen(false)}>Close ×</button>
        </div>
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#999", marginBottom: 8 }}>Tap a day below to open it in the Food Log. Use “Back to Dashboard” there to return.</div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5, marginBottom: 14 }}>
        {w.days.map((d) => {
          const [bg, fg, mark] = DAY[d.status];
          return (
            <button key={d.date} disabled={d.status === "future"} onClick={() => onOpenDay(d.date)} aria-label={`${short(d.date)} ${d.status}`}
              style={{ border: "1.5px solid #e8e8e8", borderRadius: 8, background: bg, color: fg, padding: "6px 0", cursor: "pointer" }}>
              <div style={{ fontSize: 10, fontWeight: 700 }}>{"MTWTFSS"[w.days.indexOf(d)]} {parseKey(d.date).getDate()}</div>
              <div style={{ fontSize: 13, fontWeight: 900, height: 17 }}>{mark}</div>
            </button>
          );
        })}
      </div>

      {w.counted === 0 ? (
        <div style={{ fontSize: 13, fontWeight: 600, color: "#888" }}>
          {isCurrent ? "Your recap starts once you've finished a logged day with targets set." : "No days with targets were logged this week."}
        </div>
      ) : (
        <>
          <div style={{ fontSize: 17, fontWeight: 900 }}>{w.goalsMet} of {w.goalsTotal} goals {w.finished ? "met" : "on track"}</div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888", marginBottom: 8 }}>
            Average of {w.counted} logged day{w.counted === 1 ? "" : "s"}{w.finished && w.counted < 4 ? ". Not many days, so take this loosely." : ""}
          </div>
          {w.goals.filter((g) => g.met !== null).map((g) => (
            <div key={g.key} style={{ display: "flex", alignItems: "center", gap: 10, borderTop: "1px solid #f0f0f0", padding: "8px 0" }}>
              <div style={{ width: 20, fontSize: 15, fontWeight: 900, color: g.met ? "#10B981" : "#bbb" }}>{g.met ? "✓" : "–"}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>{g.name}</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{g.daysMet} of {g.daysCounted} days on target</div>
              </div>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{Math.round(g.actual)}<span style={{ color: "#888", fontWeight: 600 }}> / {Math.round(g.goal)}{g.unit}</span></div>
            </div>
          ))}
        </>
      )}
      {weight.avg !== null && (
        <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #f0f0f0", padding: "8px 0", marginTop: w.counted ? 0 : 10, fontSize: 13, fontWeight: 800 }}>
          <span>Average weight</span>
          <span>{fmtLb(weight.avg)} lb{weight.change !== null && <span style={{ color: "#888", fontWeight: 600 }}> · {fmtChange(weight.change)}</span>}</span>
        </div>
      )}
      <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 8, lineHeight: 1.5 }}>
        ✓ on a day = calories within 10%. Protein counts at 90% or more. Today and unlogged days aren&rsquo;t counted.
      </div>
      <button style={{ ...arrow, width: "100%", marginTop: 12, padding: "10px 12px" }} onClick={() => setOpen(false)}>Close weekly recap</button>
    </section>
  );
}

// Weekly nutrition grid: Mon-Sun columns, cal/protein/fat/carb bars per
// day against target, today outlined, Consumed/Remaining toggle.
function WeeklyNutrition({ days, today, targets, onOpenDay }) {
  const [view, setView] = useState("consumed");
  const start = weekStart(today);
  const rows = [
    ["Cal", "kcal", targets.calories, "#0a0a0a"],
    ["P", "p", targets.proteinG, "#3B82F6"],
    ["F", "f", targets.fatG, "#10B981"],
    ["C", "c", targets.carbG, "#F59E0B"],
  ];
  const list = Array.from({ length: 7 }, (_, i) => {
    const date = shiftKey(start, i);
    return { date, totals: dayTotals(days[date]) };
  });
  return (
    <section style={card} aria-label="Weekly nutrition">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div style={label}>Weekly nutrition</div>
        <div role="group" aria-label="Weekly view" style={{ display: "flex", background: "#f3f3f3", borderRadius: 999, padding: 3 }}>
          {[["consumed", "Consumed"], ["remaining", "Remaining"]].map(([key, lbl]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              style={{ border: "none", borderRadius: 999, padding: "4px 10px", fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", background: view === key ? "#0a0a0a" : "transparent", color: view === key ? "#fff" : "#777" }}>
              {lbl}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5 }}>
        {list.map((d, i) => {
          const isToday = d.date === today;
          return (
            <button key={d.date} onClick={() => onOpenDay(d.date)} aria-label={`Open ${short(d.date)} in Food Log`}
              style={{ border: isToday ? "2px solid #0a0a0a" : "1.5px solid #e8e8e8", borderRadius: 10, background: "#fff", padding: "7px 4px 8px", cursor: "pointer", color: "#0a0a0a", fontFamily: "inherit" }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: "#999" }}>{"MTWTFSS"[i]}</div>
              <div style={{ fontSize: 14, fontWeight: 900, margin: "1px 0 6px" }}>{parseKey(d.date).getDate()}</div>
              {rows.map(([name, k, goal, color]) => {
                const eaten = d.totals[k] || 0;
                const shown = view === "remaining" ? Math.max(0, (goal || 0) - eaten) : eaten;
                const pct = goal > 0 ? Math.min(100, (shown / goal) * 100) : 0;
                return (
                  <div key={k} style={{ marginBottom: 4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, fontWeight: 800, color: "#aaa" }}>
                      <span>{name}</span><span>{Math.round(shown)}</span>
                    </div>
                    <div aria-hidden="true" style={{ height: 5, background: "#f0f0f0", borderRadius: 999, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: view === "consumed" && goal > 0 && eaten > goal ? "#E4574C" : color }} />
                    </div>
                  </div>
                );
              })}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#999", marginTop: 8 }}>Bars vs daily targets. Today is outlined — tap a day to open it.</div>
    </section>
  );
}

// Insights: expenditure, weight trend, goal progress at a glance.
function Insights({ days, weights, today, targets, maintenance, phase }) {
  const trend = weightTrend(weights, today);
  const last7 = Array.from({ length: 7 }, (_, i) => shiftKey(today, -(6 - i)));
  const logged = last7.map((d) => dayTotals(days[d]).kcal).filter((k) => k > 0);
  const avgIntake = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  const goalText = phase && phase.goalWeight > 0 && trend.avg
    ? `${Math.abs(trend.avg - phase.goalWeight).toFixed(1)} lb to ${phase.goalWeight} lb`
    : "Set a goal in Strategy";
  const cards = [
    ["Expenditure", maintenance > 0 ? `${Math.round(maintenance).toLocaleString()} cal` : "—",
      avgIntake ? `Avg intake ${Math.round(avgIntake).toLocaleString()} cal/day (7d)` : "Log food to refine this"],
    ["Weight trend", trend.avg ? `${fmtLb(trend.avg)} lb` : "—",
      trend.change !== null && trend.change !== undefined ? `${fmtChange(trend.change)} vs prior week` : "Weigh in daily for a trend"],
    ["Goal progress", goalText,
      phase?.startDate ? `Phase started ${short(phase.startDate)}` : "Countdown lives in Strategy"],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
      {cards.map(([name, big, small]) => (
        <section key={name} style={card} aria-label={name}>
          <div style={label}>{name}</div>
          <div style={{ fontSize: 19, fontWeight: 900, marginTop: 6, lineHeight: 1.2 }}>{big}</div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888", lineHeight: 1.5, marginTop: 3 }}>{small}</div>
        </section>
      ))}
    </div>
  );
}
