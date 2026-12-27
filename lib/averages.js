// Averages + phase tracking for the "same meals every day" cut method:
// what matters is the trend -- average intake, average weight, average
// steps, and the actual rate of loss vs the target rate.
import { dayEntries, dayTotals, shiftKey } from "./log.js";
import { weekAverage } from "./weight.js";

const isDateKey = (k) => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k);
const mean = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);

// Logged days (with entries) in [from, to], oldest first.
export function loggedDays(days, from, to) {
  return Object.values(days || {})
    .filter((d) => d && isDateKey(d.date) && d.date >= from && d.date <= to && dayEntries(d).length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Average daily intake over a list of day docs.
export function intakeAverages(list) {
  if (!list.length) return null;
  const totals = list.map(dayTotals);
  return {
    days: list.length,
    kcal: mean(totals.map((t) => t.kcal)),
    p: mean(totals.map((t) => t.p)),
    c: mean(totals.map((t) => t.c)),
    f: mean(totals.map((t) => t.f)),
    fi: mean(totals.map((t) => t.fi || 0)),
  };
}

export function stepsAverage(steps, from, to) {
  const vals = Object.entries(steps || {})
    .filter(([d, v]) => isDateKey(d) && d >= from && d <= to && Number(v) > 0)
    .map(([, v]) => Number(v));
  return vals.length ? { avg: mean(vals), days: vals.length } : null;
}

// Actual loss rate in lb/week from 7-day average weight now vs 7-day
// average `spanDays` ago. Positive = losing. Null without enough data --
// each window needs at least 3 weigh-ins, so one salty dinner (or a single
// weigh-in a fortnight ago) can't trigger a carb cut.
export function lossRate(weights, today, spanDays = 14) {
  const now = weekAverage(weights, today, 3);
  const then = weekAverage(weights, shiftKey(today, -spanDays), 3);
  if (now === null || then === null) return null;
  return ((then - now) / spanDays) * 7;
}

// Phase: { startDate, startWeight, goalWeight, targetRate, type } --
// targetRate is lb/week toward the goal (positive); type is
// "cut" | "gain" | "maintain" (missing on older phases = cut, the original
// use). `rate` is progress in the phase's direction (positive = moving the
// right way); `changeRate` is raw lb/week change (positive = gaining).
export function phaseStatus(phase, weights, today) {
  if (!isDateKey(phase?.startDate)) return null;
  const type = ["gain", "maintain"].includes(phase.type) ? phase.type : "cut";
  const avgWeight = weekAverage(weights, today);
  const loss = lossRate(weights, today, 14) ?? lossRate(weights, today, 7);
  const changeRate = loss === null ? null : -loss;
  const rate = loss === null ? null : type === "gain" ? changeRate : type === "maintain" ? -Math.abs(changeRate) : loss;
  const target = Math.max(0, Number(phase.targetRate) || 0);
  const goal = Math.max(0, Number(phase.goalWeight) || 0);
  const start = Math.max(0, Number(phase.startWeight) || 0);
  const daysIn = Math.max(
    0,
    Math.round((new Date(today) - new Date(phase.startDate)) / 86400000)
  );
  // Carb adjustment that closes the rate gap: lb/wk * 3500 / 7 / 4 kcal/g.
  const carbDelta = (gap) => Math.max(10, Math.round(((gap * 3500) / 7 / 4) / 5) * 5);
  let signal = null;
  if (today < phase.startDate) {
    signal = { kind: "upcoming", text: `Phase starts ${phase.startDate}. Log each day by copying yesterday’s meals or adding foods fresh.` };
  } else if (rate === null || daysIn < 10) {
    signal = { kind: "collecting", text: "Collecting data — rate shows after ~2 weeks of weigh-ins." };
  } else if (type === "maintain") {
    signal =
      Math.abs(changeRate) <= 0.3
        ? { kind: "ontrack", text: `Holding steady (${changeRate >= 0 ? "+" : ""}${changeRate.toFixed(1)} lb/wk). Keep going.` }
        : changeRate > 0
          ? { kind: "slow", text: `Gaining ${changeRate.toFixed(1)} lb/wk while maintaining. Consider trimming ~${carbDelta(changeRate)}g carbs/day.`, carbCut: carbDelta(changeRate) }
          : { kind: "fast", text: `Losing ${Math.abs(changeRate).toFixed(1)} lb/wk while maintaining. Room to add ~${carbDelta(-changeRate)}g carbs/day.` };
  } else if (target > 0 && rate < target - 0.3) {
    const verb = type === "gain" ? "Gaining" : "Losing";
    const action = type === "gain" ? `adding ~${carbDelta(target - rate)}g carbs/day` : `cutting ~${carbDelta(target - rate)}g carbs/day`;
    signal = {
      kind: "slow",
      text: `${verb} ${rate.toFixed(1)} lb/wk vs ${target.toFixed(1)} target. Consider ${action} (protein/fat stay put).`,
      carbCut: type === "cut" ? carbDelta(target - rate) : undefined,
    };
  } else if (target > 0 && rate > target + 0.6) {
    signal = {
      kind: "fast",
      text:
        type === "gain"
          ? `Gaining ${rate.toFixed(1)} lb/wk, faster than the ${target.toFixed(1)} target. Trim carbs a little if it's coming on as fat.`
          : `Losing ${rate.toFixed(1)} lb/wk, faster than the ${target.toFixed(1)} target. Room to add carbs back if energy/training suffer.`,
    };
  } else {
    signal = { kind: "ontrack", text: `On track: ${rate.toFixed(1)} lb/wk vs ${target.toFixed(1)} target. Keep going.` };
  }
  // Positive = still to go in the phase's direction.
  const toGoal =
    avgWeight === null || goal <= 0 ? null : type === "gain" ? goal - avgWeight : type === "maintain" ? Math.abs(avgWeight - goal) : avgWeight - goal;
  const weeksLeft = toGoal !== null && toGoal > 0 && rate > 0.2 ? toGoal / rate : null;
  return { type, avgWeight, rate, changeRate, target, goal, start, daysIn, toGoal, weeksLeft, signal };
}

// MacroFactor-style adaptive TDEE: what you actually ate plus/minus the
// energy your weight trend says you stored or burned. Losing 1 lb/wk on
// 2,400 cal means TDEE ~2,900. Needs >=7 logged days in the last 14 and a
// measurable weight trend; otherwise null (fall back to the calculated
// maintenance estimate, labeled as such).
export function adaptiveTdee(days, weights, today) {
  const intake = intakeAverages(loggedDays(days, shiftKey(today, -13), today));
  const loss = lossRate(weights, today, 14) ?? lossRate(weights, today, 7);
  if (!intake || intake.days < 7 || loss === null) return null;
  const tdee = intake.kcal + loss * 500;
  return tdee >= 800 && tdee <= 7000 ? { tdee, intakeKcal: intake.kcal, loggedDays: intake.days, lossRate: loss } : null;
}

export function averagesSummary({ days, weights, steps, phase, today }) {
  const last7 = intakeAverages(loggedDays(days, shiftKey(today, -6), today));
  const phaseFrom = isDateKey(phase?.startDate) && phase.startDate <= today ? phase.startDate : shiftKey(today, -29);
  const phaseAvg = intakeAverages(loggedDays(days, phaseFrom, today));
  return {
    last7,
    phaseAvg,
    phaseFrom,
    steps7: stepsAverage(steps, shiftKey(today, -6), today),
    stepsPhase: stepsAverage(steps, phaseFrom, today),
    weightAvg: weekAverage(weights, today),
    adaptive: adaptiveTdee(days, weights, today),
    phase: phaseStatus(phase, weights, today),
  };
}
