// Averages + phase tracking for the "same meals every day" cut method:
// what matters is the trend -- average intake, average weight, average
// steps, and the actual rate of loss vs the target rate.
import { dayEntries, dayTotals, shiftKey } from "./log";
import { weekAverage } from "./weight";

const mean = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);

// Logged days (with entries) in [from, to], oldest first.
export function loggedDays(days, from, to) {
  return Object.values(days || {})
    .filter((d) => d && d.date >= from && d.date <= to && dayEntries(d).length > 0)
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
    .filter(([d, v]) => d >= from && d <= to && v > 0)
    .map(([, v]) => v);
  return vals.length ? { avg: mean(vals), days: vals.length } : null;
}

// Actual loss rate in lb/week from 7-day average weight now vs 7-day
// average `spanDays` ago. Positive = losing. Null without enough data.
export function lossRate(weights, today, spanDays = 14) {
  const now = weekAverage(weights, today);
  const then = weekAverage(weights, shiftKey(today, -spanDays));
  if (now === null || then === null) return null;
  return ((then - now) / spanDays) * 7;
}

// Phase: { startDate, startWeight, goalWeight, targetRate } -- targetRate is
// lb/week to lose (positive). Returns progress + a plain-language signal.
export function phaseStatus(phase, weights, today) {
  if (!phase?.startDate) return null;
  const avgWeight = weekAverage(weights, today);
  const rate = lossRate(weights, today, 14) ?? lossRate(weights, today, 7);
  const target = Number(phase.targetRate) || 0;
  const goal = Number(phase.goalWeight) || 0;
  const start = Number(phase.startWeight) || 0;
  const daysIn = Math.max(
    0,
    Math.round((new Date(today) - new Date(phase.startDate)) / 86400000)
  );
  let signal = null;
  if (today < phase.startDate) {
    signal = { kind: "upcoming", text: `Phase starts ${phase.startDate}. Plan auto-logs from that day.` };
  } else if (rate === null || daysIn < 10) {
    signal = { kind: "collecting", text: "Collecting data — loss rate shows after ~2 weeks of weigh-ins." };
  } else if (target > 0 && rate < target - 0.3) {
    // Carb cut that closes the deficit gap: lb/wk * 3500 kcal/lb / 7 / 4 kcal/g.
    const carbCut = Math.max(10, Math.round(((target - rate) * 3500) / 7 / 4 / 5) * 5);
    signal = {
      kind: "slow",
      text: `Losing ${rate.toFixed(1)} lb/wk vs ${target.toFixed(1)} target. Consider cutting ~${carbCut}g carbs/day (protein/fat stay put).`,
      carbCut,
    };
  } else if (target > 0 && rate > target + 0.6) {
    signal = {
      kind: "fast",
      text: `Losing ${rate.toFixed(1)} lb/wk, faster than the ${target.toFixed(1)} target. Room to add carbs back if energy/training suffer.`,
    };
  } else {
    signal = { kind: "ontrack", text: `On track: ${rate.toFixed(1)} lb/wk vs ${target.toFixed(1)} target. Hold the plan.` };
  }
  const toGoal = avgWeight !== null && goal > 0 ? avgWeight - goal : null;
  const weeksLeft = toGoal !== null && toGoal > 0 && rate > 0.2 ? toGoal / rate : null;
  return { avgWeight, rate, target, goal, start, daysIn, toGoal, weeksLeft, signal };
}

export function averagesSummary({ days, weights, steps, phase, today }) {
  const last7 = intakeAverages(loggedDays(days, shiftKey(today, -6), today));
  const phaseFrom = phase?.startDate && phase.startDate <= today ? phase.startDate : shiftKey(today, -29);
  const phaseAvg = intakeAverages(loggedDays(days, phaseFrom, today));
  return {
    last7,
    phaseAvg,
    phaseFrom,
    steps7: stepsAverage(steps, shiftKey(today, -6), today),
    stepsPhase: stepsAverage(steps, phaseFrom, today),
    weightAvg: weekAverage(weights, today),
    phase: phaseStatus(phase, weights, today),
  };
}
