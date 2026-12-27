// Phase countdown: where today sits inside the phase that onboarding
// (or Settings) set -- start date, total length, day X of Y, days
// left, goal date -- plus pace vs the expected weight trend and
// whether the weekly check-in logic suggests a calorie adjustment.
// The phase itself persists on the person doc, so this shows the same
// countdown on the Dashboard and in Settings, not just at setup.
import { phaseStatus } from "./averages.js";
import { shiftKey } from "./log.js";

const diffDays = (fromKey, toKey) => {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
};

export function phaseCountdown(phase, weights, today) {
  const status = phaseStatus(phase, weights, today);
  if (!status) return null;
  const { type, start, goal, target, daysIn, avgWeight, signal } = status;
  const startDate = phase.startDate;
  const started = today >= startDate;
  const daysUntilStart = started ? 0 : diffDays(today, startDate);

  // Total length from the goal distance and target rate. Maintain (or a
  // missing goal/rate) is open-ended: day count only, no goal date.
  const totalChange = type === "maintain" ? 0 : Math.abs(goal - start);
  const totalWeeks = totalChange > 0 && target > 0 ? totalChange / target : null;
  const totalDays = totalWeeks ? Math.ceil(totalWeeks * 7) : null;
  const goalDate = totalDays ? shiftKey(startDate, totalDays) : null;
  const dayNumber = started ? (totalDays ? Math.min(daysIn + 1, totalDays) : daysIn + 1) : 0;
  const daysLeft = goalDate ? Math.max(0, diffDays(today, goalDate)) : null;
  const progressPct = totalDays ? Math.min(100, Math.max(0, (daysIn / totalDays) * 100)) : null;

  // Where the trend "should" be today if the target rate held from day
  // one, capped at the goal. positionLb > 0 = ahead of schedule.
  let expectedWeight = null;
  if (start > 0 && goal > 0) {
    if (type === "maintain" || !(target > 0)) expectedWeight = goal;
    else if (type === "gain") expectedWeight = Math.min(goal, start + target * (daysIn / 7));
    else expectedWeight = Math.max(goal, start - target * (daysIn / 7));
  }
  let positionLb = null;
  if (avgWeight !== null && expectedWeight !== null && started) {
    positionLb =
      type === "gain" ? avgWeight - expectedWeight
      : type === "maintain" ? -Math.abs(avgWeight - goal)
      : expectedWeight - avgWeight;
  }

  let pace;
  if (!started) pace = { kind: "upcoming", label: "Not started" };
  else if (goalDate && today > goalDate && positionLb !== null && positionLb < -0.5)
    pace = { kind: "behind", label: "Past goal date" };
  else if (positionLb !== null && daysIn >= 7 && positionLb < -1)
    pace = { kind: "behind", label: "Behind" };
  else if (positionLb !== null && daysIn >= 7 && positionLb > 1)
    pace = { kind: "ahead", label: "Ahead" };
  else if (positionLb !== null && daysIn >= 7)
    pace = { kind: "ontrack", label: "On track" }; // within 1 lb of expected
  else if (signal?.kind === "collecting") pace = { kind: "collecting", label: "Collecting data" };
  else if (signal?.kind === "slow") pace = { kind: "behind", label: "Behind" };
  else if (signal?.kind === "fast") pace = { kind: "ahead", label: "Ahead of pace" };
  else pace = { kind: "ontrack", label: "On track" };

  // Same check-in signal Settings uses for its Accept button: a slow
  // trend (or drifting while maintaining) suggests adjusting calories
  // via carbs; a fast trend makes it optional, never required.
  const adjustment = {
    suggested:
      signal?.kind === "slow" ||
      (type === "maintain" && signal && !["ontrack", "collecting", "upcoming"].includes(signal.kind)),
    optional: signal?.kind === "fast",
    carbCut: signal?.carbCut || null,
    text: signal?.text || "",
  };

  return {
    ...status,
    startDate, started, daysUntilStart,
    totalChange, totalWeeks, totalDays, goalDate,
    dayNumber, daysLeft, progressPct,
    expectedWeight, positionLb, pace, adjustment,
  };
}
