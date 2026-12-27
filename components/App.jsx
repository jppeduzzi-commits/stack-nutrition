"use client";

import { useEffect, useRef, useState } from "react";
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  fbPersonExists, fbOpenPerson, fbLoadPerson, fbSavePerson, fbLoadMeals, fbSaveMeal, fbDeleteMeal,
  fbLoadRecentDays, fbLoadDay, fbSaveEntry, fbDeleteEntry, fbDeletePerson,
  fbLoadWeights, fbSaveWeight, fbDeleteWeight,
  fbLoadSteps, fbSaveSteps, fbDeleteSteps, fbLoadPhotos, fbSavePhoto, fbDeletePhoto, withTimeout,
} from "@/lib/db";
import { loadPerson, rememberPerson } from "@/lib/person";
import { applyUndoToDay, copyItems, dateKey, daySolverInput, mealCopyOptions, newId, shiftKey, solvedDayEntries, undoSnapshot, undoSnapshotMulti } from "@/lib/log";
import { addMeal, addMealAtTime, defaultMeals, inferTrainingTime, patchMeal, removeMeal, setPct, sortMeals, toggleLock, upgradeMeals } from "@/lib/meals";
import { calculateTargets, normalizeExperienceStyle, solveDay } from "@/lib/solver";
import { FOODS, FOOD_LOOKUP } from "@/lib/foods";
import DashboardPage from "./DashboardPage";
import StrategyPage from "./StrategyPage";
import LogPage from "./LogPage";
import MorePage from "./MorePage";
import NameScreen from "./NameScreen";
import Onboarding from "./Onboarding";
import TabBar from "./TabBar";

// New accounts start at zero -- targets are personal, so nothing is assumed.
const DEFAULT_INPUTS = { calories: 0, bodyWeight: 0, lbm: 0, bodyFatPct: "", lbmMode: "bf", phaseType: "cut", rateLbPerWeek: 1.0, activity: "moderate", proteinRatio: 0, fatPct: 0, fiberG: 30 };
const DEFAULT_TARGETS = { calories: 0, proteinG: 0, fatG: 0, carbG: 0, fiberG: 30 };

const DEFAULT_TRAINING_TIME = "18:00";

// Older accounts may be missing newer fields or carry odd types; coerce
// everything numeric on load so one bad value can't NaN the whole app.
const nonNeg = (v, fallback = 0) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
const cleanTargets = (t) => ({
  calories: nonNeg(t?.calories), proteinG: nonNeg(t?.proteinG), fatG: nonNeg(t?.fatG),
  carbG: nonNeg(t?.carbG), fiberG: nonNeg(t?.fiberG, 30),
});
const cleanInputs = (i) => ({
  ...DEFAULT_INPUTS, ...(i || {}),
  calories: nonNeg(i?.calories), bodyWeight: nonNeg(i?.bodyWeight), lbm: nonNeg(i?.lbm),
  bodyFatPct: i?.bodyFatPct === "" || i?.bodyFatPct == null ? (i?.bodyFatPct ?? "") : nonNeg(i.bodyFatPct),
  rateLbPerWeek: nonNeg(i?.rateLbPerWeek, 1), proteinRatio: nonNeg(i?.proteinRatio),
  fatPct: nonNeg(i?.fatPct), fiberG: nonNeg(i?.fiberG, 30),
  // Beginner/Intermediate/Advanced; old saves ("athlete", "contest")
  // migrate here and are written back under the new name.
  experienceStyle: normalizeExperienceStyle(i?.experienceStyle),
});
const cleanPhase = (p) =>
  p && typeof p === "object"
    ? {
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(p.startDate || "") ? p.startDate : "",
        startWeight: nonNeg(p.startWeight), goalWeight: nonNeg(p.goalWeight),
        targetRate: nonNeg(p.targetRate), type: ["gain", "maintain"].includes(p.type) ? p.type : "cut",
        programStyle: ["collaborative", "manual"].includes(p.programStyle) ? p.programStyle : "coached",
      }
    : null;
const cleanFood = (f) =>
  f && f.id && f.name
    ? {
        id: String(f.id), name: String(f.name), p: nonNeg(f.p), c: nonNeg(f.c), f: nonNeg(f.f), fi: nonNeg(f.fi),
        ...(Number(f.serving) > 0 ? { serving: Number(f.serving), unit: f.unit || "serving", unitStep: Number(f.unitStep) || 0.5 } : {}),
        ...(f.micros && typeof f.micros === "object"
          ? { micros: Object.fromEntries(["na", "k", "ca", "fe", "vc", "vd"].map((k) => [k, nonNeg(f.micros[k])])) }
          : {}),
      }
    : null;
const cleanDay = (d) =>
  d && typeof d === "object"
    ? {
        ...(({ planSkipped, ...rest }) => rest)(d),
        // The map key is authoritative: older entries may carry a missing
        // or mismatched id field, which made Remove silently target a
        // non-existent entry. Item ids get the same treatment so removing
        // one food removes exactly that food.
        entries: Object.fromEntries(
          Object.entries(d.entries || {})
            .filter(([, e]) => e && typeof e === "object" && Array.isArray(e.items))
            .map(([key, e]) => {
              const seen = new Set();
              const items = e.items.map((it, idx) => {
                let id = it && it.id ? String(it.id) : `${key}_item_${idx}`;
                if (seen.has(id)) id = `${id}_${idx}`;
                seen.add(id);
                return { ...it, id };
              });
              // Legacy plan/edited flags are dropped: an entry is just
              // foods logged on that day, however they got there.
              const { plan, edited, ...rest } = e;
              return [key, { ...rest, id: key, items }];
            })
        ),
        targets: d.targets ? cleanTargets(d.targets) : undefined,
      }
    : d;
const DEFAULT_CARB_TIMING = "even";

// First load: say what's happening, and if it's slow offer the retry
// within a few seconds instead of making the user wait out the timeout.
function LoadingScreen({ onRetry }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ padding: "120px 24px", textAlign: "center", color: "#bbb", fontSize: 13 }}>
      <div style={{ fontWeight: 800, color: "#888", marginBottom: 6 }}>Loading your meals and log…</div>
      {slow && (
        <>
          <div style={{ marginBottom: 14, lineHeight: 1.5 }}>
            Taking longer than usual — probably the connection.
            <br />
            Nothing is lost; you can retry now.
          </div>
          <button
            onClick={onRetry}
            style={{ background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12, padding: "12px 20px", fontSize: 14, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}
          >
            Try again
          </button>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [uid, setUid] = useState(null);
  const [person, setPerson] = useState(null);
  const [needsName, setNeedsName] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saveError, setSaveError] = useState(""); // message, "" = none
  const [dayError, setDayError] = useState(false);
  const [prevDayError, setPrevDayError] = useState(false); // copy sheet's source day failed to load
  const [dayAttempt, setDayAttempt] = useState(0);
  const [saving, setSaving] = useState(0);
  const [inputs, setInputs] = useState(DEFAULT_INPUTS);
  const [targets, setTargets] = useState(DEFAULT_TARGETS);
  const [trainingTime, setTrainingTime] = useState(DEFAULT_TRAINING_TIME);
  const [carbTiming, setCarbTiming] = useState(DEFAULT_CARB_TIMING);
  const [meals, setMeals] = useState([]);
  const [days, setDays] = useState({}); // date → day doc, or null if nothing logged
  const [weights, setWeights] = useState({}); // date → pounds
  const [steps, setSteps] = useState({}); // date → step count
  const [photos, setPhotos] = useState({}); // date → compressed data URL
  const [phase, setPhase] = useState(null); // { startDate, startWeight, goalWeight, targetRate }
  const [customFoods, setCustomFoods] = useState([]);
  const [savedMeals, setSavedMeals] = useState([]); // recipes: { id, name, items }
  const [today, setToday] = useState(() => dateKey());
  const [date, setDate] = useState(() => dateKey());
  const [focusMealId, setFocusMealId] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [logReturn, setLogReturn] = useState(null); // { tab, label } when Food Log was opened from elsewhere
  const [calcKey, setCalcKey] = useState(null); // foods+targets hash at last Calculate day
  const [lastDeleted, setLastDeleted] = useState(null); // undoSnapshot: exact prior entry state
  // "Log today" accountability prompt: dismissed for the rest of that day,
  // remembered across reloads so it never nags twice in one day.
  const [promptDismissedFor, setPromptDismissedFor] = useState(() => {
    try { return window.localStorage.getItem("stack-log-prompt-dismissed") || ""; } catch { return ""; }
  });
  const [copySignal, setCopySignal] = useState(0); // bump to open LogPage's copy sheet
  const [addSignal, setAddSignal] = useState(null); // { tab, nonce } opens LogPage's add-food sheet
  const saveTimer = useRef(null);
  const pendingPersonSave = useRef(null); // { personId, data } awaiting debounce
  const daysRef = useRef({});
  const mainRef = useRef(null);
  daysRef.current = days;
  const personId = person?.id;

  // Anonymous sign-in satisfies the Firestore rules; the name is the identity.
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        if (user) {
          const p = loadPerson();
          setUid(user.uid);
          if (p) setPerson(p);
          else setNeedsName(true);
        } else {
          signInAnonymously(auth).catch((e) => {
            console.error(e);
            setLoadError(true);
          });
        }
      }),
    [attempt]
  );

  useEffect(() => {
    if (!personId) return;
    let stale = false;
    (async () => {
      try {
        // Steps/photos are newer subcollections: if Firestore rules haven't
        // been updated to allow them yet, that must not block loading the
        // whole log. Core data still throws; optional data defaults empty.
        const optional = (p) => p.catch((e) => { console.error(e); return {}; });
        // Steps/photos start loading now but don't block first paint --
        // photos especially can be megabytes of data URLs, and a new
        // account shouldn't wait on them to see an empty log. They fill
        // in on the Dashboard when they land.
        optional(withTimeout(fbLoadSteps(personId))).then((v) => { if (!stale) setSteps(v); });
        optional(withTimeout(fbLoadPhotos(personId))).then((v) => { if (!stale) setPhotos(v); });
        const [doc, savedMeals, recent, savedWeights] = await withTimeout(
          Promise.all([
            fbLoadPerson(personId), fbLoadMeals(personId), fbLoadRecentDays(personId), fbLoadWeights(personId),
          ])
        );
        if (stale) return;
        if (doc?.inputs) setInputs(cleanInputs(doc.inputs));
        if (doc?.targets) setTargets(cleanTargets(doc.targets));
        if (/^\d{2}:\d{2}$/.test(doc?.trainingTime || "")) setTrainingTime(doc.trainingTime);
        if (doc?.carbTiming === "shift" || doc?.carbTiming === "even") setCarbTiming(doc.carbTiming);
        if (typeof doc?.calcKey === "string") setCalcKey(doc.calcKey);
        if (doc?.phase) setPhase(cleanPhase(doc.phase));
        if (Array.isArray(doc?.customFoods)) setCustomFoods(doc.customFoods.map(cleanFood).filter(Boolean));
        if (Array.isArray(doc?.savedMeals))
          setSavedMeals(doc.savedMeals.filter((t) => t && t.id && t.name && Array.isArray(t.items)));
        setWeights(savedWeights);
        setDays(Object.fromEntries(recent.map((d) => [d.date, cleanDay(d)])));
        if (savedMeals.length) {
          const upgraded = upgradeMeals(savedMeals);
          setMeals(upgraded);
          // One-time migration: meals saved before the explicit `order`
          // field get their time order stamped in and saved, so a later
          // drag (which may leave some meals' positions unchanged, and
          // therefore unsaved) can't be undone by the next load
          // re-deriving order from times.
          if (savedMeals.some((m) => m.order == null || m.order === "" ||
              m.proteinFood || m.carbFood || m.fatFood || m.extras?.length || m.solvedGrams))
            saveAll(upgraded.map((m) => fbSaveMeal(personId, m)));
        } else {
          // Nothing saved yet -- seed a starting point rather than "0 meals".
          // Show it immediately and save behind the scenes: the seed ids are
          // deterministic, so if the save is interrupted the next load just
          // seeds the same three meals again instead of duplicating.
          const defaults = defaultMeals();
          setMeals(defaults);
          saveAll(defaults.map((m) => fbSaveMeal(personId, m)));
        }
        if (!stale) setLoaded(true);
      } catch (e) {
        console.error(e);
        if (!stale) setLoadError(true);
      }
    })();
    return () => {
      stale = true;
    };
    // saveAll is recreated every render; depending on it would reload
    // the whole account on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, attempt]);

  // Bounded loading: if auth or the initial load hangs, offer a retry
  // instead of an endless spinner. (Name entry is exempt -- thinking time.)
  useEffect(() => {
    if (loaded || needsName || loadError) return;
    const t = setTimeout(() => setLoadError(true), 15000);
    return () => clearTimeout(t);
  }, [loaded, needsName, loadError, attempt, personId]);

  const saveErrorMessage = (e) =>
    e?.code === "permission-denied"
      ? "Your last change didn't save — Firestore rules need updating before steps/photos can save. Everything else still works."
      : "Your last change didn't save. Check your connection and try it again.";

  // Runs a save; on failure tells the user and reports false.
  const save = async (promise) => {
    setSaving((n) => n + 1);
    try {
      await promise;
      setSaveError("");
      return true;
    } catch (e) {
      console.error(e);
      setSaveError(saveErrorMessage(e));
      return false;
    } finally {
      setSaving((n) => n - 1);
    }
  };

  // Like save(), for a batch: one failure doesn't hide the others.
  const saveAll = (writes) =>
    save(
      Promise.allSettled(writes).then((results) => {
        const failed = results.find((r) => r.status === "rejected");
        if (failed) throw failed.reason;
      })
    );

  // Debounced save of daily targets/inputs -- avoid a Firestore write per
  // keystroke. The pending payload is kept so switching person or hiding
  // the tab flushes it instead of dropping the last edit.
  const flushPersonSave = async () => {
    clearTimeout(saveTimer.current);
    const pending = pendingPersonSave.current;
    if (!pending) return;
    try {
      await fbSavePerson(pending.personId, pending.data);
      if (pendingPersonSave.current === pending) pendingPersonSave.current = null;
    } catch (e) {
      console.error(e);
      setSaveError(saveErrorMessage(e));
    }
  };
  useEffect(() => {
    if (!personId || !loaded) return;
    pendingPersonSave.current = {
      personId,
      data: { inputs, targets, trainingTime, carbTiming, phase, autoLog: false, customFoods, savedMeals, calcKey },
    };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushPersonSave, 500);
    return () => clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, loaded, inputs, targets, trainingTime, carbTiming, phase, customFoods, savedMeals, calcKey]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushPersonSave();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Left open overnight: roll "today" over so breakfast doesn't land on yesterday.
  useEffect(() => {
    const check = () => {
      const now = dateKey();
      if (now === today) return;
      setToday(now);
      setDate((d) => (d === today ? now : d));
    };
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 60000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, [today]);

  // Days older than the initial batch load when opened (plus the day
  // before, for "copy yesterday"). A failed day load is a per-day error
  // with its own retry -- it must not take down the whole app.
  const dayReady = date in days;
  useEffect(() => {
    if (!personId || !loaded) return;
    let stale = false;
    const loadOne = (d, kind) => {
      if (d in days) return;
      withTimeout(fbLoadDay(personId, d), 10000)
        .then((doc) => {
          if (stale) return;
          if (kind === "prev") setPrevDayError(false);
          setDays((prev) => (d in prev ? prev : { ...prev, [d]: cleanDay(doc) }));
        })
        .catch((e) => {
          console.error(e);
          if (stale) return;
          if (kind === "main") setDayError(true);
          if (kind === "prev") setPrevDayError(true);
        });
    };
    loadOne(date, "main");
    loadOne(shiftKey(date, -1), "prev");
    loadOne(today, "other"); // the "log today" prompt needs today known
    return () => {
      stale = true;
    };
    // days read for the already-loaded check; re-running on every days
    // change would loop. dayAttempt is the manual retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, loaded, date, today, dayAttempt]);

  // Custom foods join the lookup so solver, search and log all see them.
  const foodLookup = { ...FOOD_LOOKUP, ...Object.fromEntries(customFoods.map((f) => [f.id, f])) };
  const allFoods = (() => {
    const seen = new Set();
    return [...Object.values(FOODS).flat(), ...customFoods].filter((f) => {
      const key = String(f.name || "").trim().toLowerCase();
      if (seen.has(f.id) || seen.has(key)) return false;
      seen.add(f.id); seen.add(key);
      return true;
    });
  })();
  // Past days keep the targets they were logged against; today and
  // future days measure against the current targets.
  const dayTargets = (date < today && days[date]?.targets) || targets;

  const setEntry = (d, id, entry) =>
    setDays((prev) => {
      const entries = { ...(prev[d]?.entries || {}) };
      if (entry) entries[id] = entry;
      else delete entries[id];
      return { ...prev, [d]: { ...(prev[d] || { date: d }), targets: dayTargets, entries } };
    });

  // Show it right away, put it back if the save fails. An entry is just
  // foods logged on that day; editing it changes that day only.
  const saveEntry = async (entry) => {
    const before = days[date]?.entries?.[entry.id];
    const { plan, edited, ...clean } = entry;
    setEntry(date, clean.id, clean);
    if (!(await save(fbSaveEntry(personId, date, dayTargets, clean)))) setEntry(date, clean.id, before);
  };
  // Delete a meal from this day. That is the only meaning of delete:
  // the meal slot itself is daily layout and stays unless removed from
  // the layout in Edit / Settings.
  const deleteEntry = async (id, label) => {
    const before = days[date]?.entries?.[id];
    setEntry(date, id, null);
    const ok = await save(fbDeleteEntry(personId, date, id));
    if (!ok) return setEntry(date, id, before);
    if (before) setLastDeleted(undoSnapshot(date, id, before, label || before.name));
  };
  // Removing one food from an entry is undoable: the snapshot keeps the
  // whole original entry, so Undo restores it exactly.
  const removeEntryItem = async (entryId, itemId) => {
    const before = days[date]?.entries?.[entryId];
    if (!before) return;
    const item = before.items.find((i) => i.id === itemId);
    if (!item) return;
    if (before.items.length <= 1) return deleteEntry(entryId, item.name);
    const next = { ...before, items: before.items.filter((i) => i.id !== itemId) };
    setEntry(date, entryId, next);
    if (!(await save(fbSaveEntry(personId, date, dayTargets, next)))) return setEntry(date, entryId, before);
    setLastDeleted(undoSnapshot(date, entryId, before, item.name));
  };
  const undoDelete = async () => {
    if (!lastDeleted) return;
    const snapshot = lastDeleted;
    setLastDeleted(null);
    // Restore the exact prior state of every touched entry slot. A
    // multi-day copy snapshot carries every touched date; undo all of
    // them together. Single-day snapshots keep the original shape.
    const touched = snapshot.days || { [snapshot.date]: { beforeEntries: snapshot.beforeEntries, beforeEntry: snapshot.beforeEntry, entryId: snapshot.entryId } };
    setDays((prev) => {
      const next = { ...prev };
      for (const [dayKey, snap] of Object.entries(touched))
        next[dayKey] = applyUndoToDay(prev[dayKey], { date: dayKey, ...snap });
      return next;
    });
    const writes = [];
    for (const [dayKey, snap] of Object.entries(touched)) {
      const dayTargetsFor = dayKey < today ? days[dayKey]?.targets || targets : targets;
      const restore = (id, before) =>
        before ? fbSaveEntry(personId, dayKey, dayTargetsFor, before) : fbDeleteEntry(personId, dayKey, id);
      if (snap.beforeEntries) writes.push(...Object.entries(snap.beforeEntries).map(([id, before]) => restore(id, before)));
      else writes.push(restore(snap.entryId, snap.beforeEntry));
    }
    await saveAll(writes);
  };

  const putWeight = (d, lb) =>
    setWeights((prev) => {
      const next = { ...prev };
      if (lb) next[d] = lb;
      else delete next[d];
      return next;
    });
  const saveWeight = async (d, lb) => {
    const before = weights[d];
    putWeight(d, lb);
    if (!(await save(fbSaveWeight(personId, d, lb)))) putWeight(d, before);
  };
  const deleteWeight = async (d) => {
    const before = weights[d];
    putWeight(d, null);
    if (!(await save(fbDeleteWeight(personId, d)))) putWeight(d, before);
  };

  const putMap = (setter) => (d, v) =>
    setter((prev) => {
      const next = { ...prev };
      if (v) next[d] = v;
      else delete next[d];
      return next;
    });
  const saveSteps = async (d, n) => {
    const before = steps[d];
    putMap(setSteps)(d, n);
    if (!(await save(fbSaveSteps(personId, d, n)))) putMap(setSteps)(d, before);
  };
  const deleteSteps = async (d) => {
    const before = steps[d];
    putMap(setSteps)(d, null);
    if (!(await save(fbDeleteSteps(personId, d)))) putMap(setSteps)(d, before);
  };
  const savePhoto = async (d, dataUrl) => {
    const before = photos[d];
    putMap(setPhotos)(d, dataUrl);
    if (!(await save(fbSavePhoto(personId, d, dataUrl)))) putMap(setPhotos)(d, before);
  };
  const deletePhoto = async (d) => {
    const before = photos[d];
    putMap(setPhotos)(d, null);
    if (!(await save(fbDeletePhoto(personId, d)))) putMap(setPhotos)(d, before);
  };

  // Carb/fat timing centers on training: Pre/Post Workout meals bracket
  // the session, so their midpoint wins; the Settings training time is
  // only the fallback when neither meal exists. One state (carbTiming)
  // drives both the Settings toggle and the Food Log toggle.
  const trainingInfo = inferTrainingTime(meals, trainingTime);
  const effectiveTrainingTime = trainingInfo.time;
  // Calculate day solves gram amounts for the foods already logged on
  // the viewed day -- and nothing else. An empty day has no solution,
  // so Calculate can never add meals or foods to a day. Copy meals is
  // the only way meals move between days.
  const solverInput = daySolverInput(days[date], meals, foodLookup);
  const dayHasFood = solverInput.entries.length > 0;
  const daySolution = targets.calories > 0 && dayHasFood
    ? solveDay(solverInput.meals, dayTargets, foodLookup, { trainingTime: effectiveTrainingTime, carbTiming })
    : null;
  // Any change to this day's foods, meal shares/times, or targets since
  // the last calculation marks the day stale.
  const makeCalcKey = (entries) => JSON.stringify([
    date, dayTargets, effectiveTrainingTime, carbTiming,
    meals.map((m) => [m.id, m.name, m.time, m.pctOfDay, m.locked]),
    entries.map((e) => [e.id, e.items.map((i) => [i.id, i.foodId, i.grams])]),
  ]);
  const currentCalcKey = makeCalcKey(solverInput.entries);
  const calcStale = !!daySolution && calcKey !== currentCalcKey;

  // Undo banner auto-dismisses so it never sits over the bottom nav.
  useEffect(() => {
    if (!lastDeleted) return;
    const t = setTimeout(() => setLastDeleted(null), 6000);
    return () => clearTimeout(t);
  }, [lastDeleted]);

  const openPerson = async (p) => {
    await withTimeout(fbOpenPerson(p, uid));
    rememberPerson(p);
    setPerson(p);
    setNeedsName(false);
  };
  const switchPerson = async () => {
    await flushPersonSave(); // don't drop the last edit on the way out
    rememberPerson(null);
    window.location.reload();
  };
  const deletePerson = async () => {
    clearTimeout(saveTimer.current); // a pending save would recreate the account
    pendingPersonSave.current = null;
    await fbDeletePerson(personId, uid);
    switchPerson();
  };

  const recalcTargets = (newInputs) => {
    const calc = calculateTargets({ ...newInputs, fiberG: newInputs.fiberG ?? targets.fiberG ?? 30 });
    setInputs({ ...newInputs, experienceStyle: normalizeExperienceStyle(newInputs.experienceStyle), lbm: Math.round(calc.lbm * 10) / 10, calories: calc.calories });
    setTargets(calc.targets);
  };

  // Shows the new meal list and saves whatever changed -- one edit can shift
  // several meals' shares.
  const applyMeals = (next) => {
    const changed = next.filter((m) => JSON.stringify(m) !== JSON.stringify(meals.find((x) => x.id === m.id)));
    const gone = meals.filter((m) => !next.some((x) => x.id === m.id));
    setMeals(next);
    const writes = [...changed.map((m) => fbSaveMeal(personId, m)), ...gone.map((m) => fbDeleteMeal(personId, m.id))];
    if (writes.length) saveAll(writes);
  };
  const updateMeal = (id, patch) => applyMeals(patchMeal(meals, id, patch));
  // Timeline + button: add a meal at that time, inserted chronologically.
  // Returns the new meal's id so the Food Log can focus its name.
  const addMealAt = (time) => {
    const { meals: next, meal } = addMealAtTime(meals, time);
    if (meal) applyMeals(next);
    return meal?.id || null;
  };
  const removeLastMeal = () => {
    const last = meals[meals.length - 1];
    if (!window.confirm(`Remove ${last.name} from your daily meals? Foods already logged under it stay in your history.`)) return;
    deleteMeal(last);
  };
  // Remove a meal slot from the daily layout. Logged entries are never
  // touched: foods logged under that meal stay on their days (shown as
  // their own section), past and future alike.
  const deleteMeal = (meal) => {
    applyMeals(removeMeal(meals, meal.id));
  };
  const openMeal = (id) => {
    setFocusMealId(id);
    setLogReturn({ tab: "strategy", label: "Settings" });
    setActiveTab("log");
  };
  // Recalculate gram amounts for the foods already on the viewed day.
  // Same entries, same items -- only grams change. Empty day: no-op.
  const calculateDay = async () => {
    if (!daySolution || date < today) return;
    const updated = solvedDayEntries(daysRef.current[date], meals, daySolution, foodLookup);
    // Key must reflect the NEW grams, else the day instantly looks stale
    // again and the button keeps saying "changes pending".
    const updatedById = Object.fromEntries(updated.map((e) => [e.id, e]));
    setCalcKey(makeCalcKey(solverInput.entries.map((e) => updatedById[e.id] || e)));
    if (!updated.length) return;
    const beforeEntries = Object.fromEntries(
      updated.map((e) => [e.id, daysRef.current[date]?.entries?.[e.id] || null])
    );
    setDays((prev) => {
      const entries = { ...(prev[date]?.entries || {}) };
      for (const e of updated) entries[e.id] = e;
      return { ...prev, [date]: { ...(prev[date] || { date }), targets: dayTargets, entries } };
    });
    if (await saveAll(updated.map((e) => fbSaveEntry(personId, date, dayTargets, e)))) {
      setLastDeleted(undoSnapshotMulti(date, beforeEntries, "calculated grams", "Calculated gram amounts for this day."));
    } else {
      setDays((prev) => ({ ...prev, [date]: applyUndoToDay(prev[date], { date, beforeEntries }) }));
    }
  };
  // Copy selected meals from the day before the viewed day into the same
  // meal slots on the viewed day -- foods and grams exactly as logged,
  // fresh item ids. A slot that already has an entry is replaced in place
  // (same entry id); the sheet confirms before that happens. The whole
  // copy is one Undo.
  const copyFromPrevDay = async (selectedKeys, dayCount = 1) => {
    const prevDate = shiftKey(date, -1);
    const options = mealCopyOptions(daysRef.current[prevDate], meals).filter((o) => selectedKeys.includes(o.key));
    const count = Math.min(90, Math.max(1, Math.round(Number(dayCount) || 1)));
    if (!options.length) return;
    const targetDates = Array.from({ length: count }, (_, i) => shiftKey(date, i));
    // Load every target day first: a slot that already has foods is only
    // replaced after the sheet's confirmation, and Undo needs the exact
    // prior state of every day the copy touches. A failed load aborts
    // the whole copy -- nothing is overwritten blind.
    const loadedDays = {};
    try {
      await Promise.all(targetDates.map(async (d) => {
        loadedDays[d] = d in daysRef.current ? daysRef.current[d] : cleanDay(await withTimeout(fbLoadDay(personId, d), 10000));
      }));
    } catch (e) {
      console.error(e);
      setSaveError("Couldn't load the days to copy into. Nothing has been changed.");
      return;
    }
    const nextDays = {};
    const undoDays = {};
    const writes = [];
    for (const d of targetDates) {
      const day = loadedDays[d];
      const entries = { ...(day?.entries || {}) };
      const beforeEntries = {};
      const claimed = new Set(); // one existing entry is replaced at most once
      const targetsForDay = d < today && day?.targets ? day.targets : targets;
      for (const opt of options) {
        let existing = null;
        if (opt.mealId) {
          existing = Object.values(entries).find((e) => e.mealId === opt.mealId && !claimed.has(e.id)) || null;
        } else {
          existing = Object.values(entries).find((e) => !e.mealId && e.name === opt.name && !claimed.has(e.id)) || null;
        }
        if (existing) claimed.add(existing.id);
        const entry = {
          id: existing?.id || newId("entry"),
          name: opt.name,
          mealId: opt.mealId,
          loggedAt: existing?.loggedAt || Date.now(),
          items: copyItems(opt.items),
        };
        beforeEntries[entry.id] = existing || null;
        entries[entry.id] = entry;
        writes.push(fbSaveEntry(personId, d, targetsForDay, entry));
      }
      nextDays[d] = { ...(day || { date: d }), targets: targetsForDay, entries };
      undoDays[d] = { beforeEntries };
    }
    setDays((prev) => ({ ...prev, ...nextDays }));
    if (await saveAll(writes)) {
      const n = options.length;
      setLastDeleted(undoSnapshotMulti(
        date, undoDays[date].beforeEntries, "copied meals",
        count === 1
          ? `Copied ${n} meal${n === 1 ? "" : "s"} from ${prevDate === shiftKey(today, -1) && date === today ? "yesterday" : "the day before"}.`
          : `Copied ${n} meal${n === 1 ? "" : "s"} × ${count} days.`,
        undoDays
      ));
    } else {
      // Put every touched day back exactly as it was; error already shown.
      setDays((prev) => {
        const next = { ...prev };
        for (const d of targetDates) {
          if (loadedDays[d]) next[d] = loadedDays[d];
          else delete next[d];
        }
        return next;
      });
    }
  };

  const dismissPrompt = () => {
    const key = `${personId}:${today}`;
    setPromptDismissedFor(key);
    try { window.localStorage.setItem("stack-log-prompt-dismissed", key); } catch { /* private mode */ }
  };

  // Switching tabs keeps the old scroll offset otherwise: with the tall
  // bottom padding (keyboard room) Dashboard/More opened mid-blank-page.
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeTab]);

  const openDay = (d) => {
    setDate(d);
    setFocusMealId(null);
    setLogReturn({ tab: "dashboard", label: "Dashboard" });
    setActiveTab("log");
  };

  if (loadError) {
    return (
      <div style={{ padding: "120px 24px", textAlign: "center", fontSize: 14, fontWeight: 700 }}>
        <div style={{ marginBottom: 16 }}>Couldn&rsquo;t load your log. Nothing has been changed.</div>
        <button
          onClick={() => {
            setLoadError(false);
            setAttempt((n) => n + 1);
          }}
          style={{ background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12, padding: "12px 20px", fontSize: 14, fontWeight: 800, cursor: "pointer" }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (needsName) return <NameScreen onCheck={(p) => withTimeout(fbPersonExists(p.id))} onOpen={openPerson} />;
  if (!loaded)
    return <LoadingScreen key={attempt} onRetry={() => { setLoadError(false); setAttempt((n) => n + 1); }} />;

  // No targets = no dashboard. First run goes through setup -- but only
  // first run: an existing user who clears the calorie field on Strategy
  // must not be trapped back into onboarding (which would overwrite their
  // phase). Any sign of prior setup keeps them in the app.
  const hasPriorSetup = !!phase || inputs.bodyWeight > 0;
  if (!(targets.calories > 0) && !hasPriorSetup) {
    return (
      <div style={{ height: "100dvh", overflowY: "auto", background: "#f5f5f5", padding: "16px 20px 24px" }}>
        <div style={{ maxWidth: 720, margin: "0 auto" }}>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.03em", marginBottom: 16 }}>STACK NUTRITION</div>
          <Onboarding
            today={today}
            onSwitch={switchPerson}
            onDone={({ inputs: i, targets: t, phase: p }) => {
              setInputs(i);
              setTargets(t);
              setPhase(p);
              setActiveTab("log");
            }}
          />
        </div>
      </div>
    );
  }

  // Accountability prompt: today starts empty; prompt to copy meals
  // from yesterday or start fresh. Nothing logs itself.
  const todayDay = days[today];
  const todayEntries = Object.values(todayDay?.entries || {}).filter((e) => e?.items?.length);
  const showLogPrompt =
    (activeTab === "dashboard" || activeTab === "log") &&
    today in days && !todayEntries.length &&
    promptDismissedFor !== `${personId}:${today}`;

  return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: "#f5f5f5" }}>
      <header style={{ flexShrink: 0, padding: "14px 20px 8px" }}>
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0a0a0a", letterSpacing: "-0.03em", lineHeight: 1 }}>
            STACK NUTRITION
          </div>
        </div>
      </header>

      {saveError && (
        <div style={{ flexShrink: 0, background: "#fff5f5", color: "#a4302a", padding: "10px 20px", fontSize: 12, fontWeight: 700, textAlign: "center" }}>
          {saveError}
        </div>
      )}

      {lastDeleted && (
        <div style={{ position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 84, zIndex: 50, background: "#0a0a0a", color: "#fff", padding: "10px 18px", borderRadius: 14, boxShadow: "0 8px 24px rgba(0,0,0,0.25)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "center", gap: 16, alignItems: "center", maxWidth: "calc(100vw - 32px)", whiteSpace: "nowrap" }}>
          <span>{lastDeleted.message || `Removed ${lastDeleted.label || lastDeleted.beforeEntry?.name || "meal"}.`}</span>
          <button type="button" onClick={undoDelete} style={{ background: "none", border: "none", color: "#7ee2b8", fontSize: 13, fontWeight: 900, cursor: "pointer", fontFamily: "inherit" }}>Undo</button>
          <button type="button" onClick={() => setLastDeleted(null)} aria-label="Dismiss" style={{ background: "none", border: "none", color: "#aaa", fontSize: 15, cursor: "pointer" }}>×</button>
        </div>
      )}

      <main ref={mainRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "10px 20px 40dvh" }}>
        <div style={{ maxWidth: 720, margin: "0 auto" }}>
          {showLogPrompt && (
            <section
              aria-label="Log today"
              style={{ background: "#0a0a0a", color: "#fff", borderRadius: 16, padding: "14px", marginBottom: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.18)" }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 900 }}>Log today</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#bbb", lineHeight: 1.5, marginTop: 2 }}>
                    Nothing logged yet today. Copy yesterday&rsquo;s meals, or start fresh.
                  </div>
                </div>
                <button
                  type="button" aria-label="Dismiss for today" onClick={dismissPrompt}
                  style={{ background: "none", border: "none", color: "#888", fontSize: 18, cursor: "pointer", padding: "0 4px", fontFamily: "inherit" }}
                >
                  ×
                </button>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => { setDate(today); setLogReturn(null); setFocusMealId(null); setActiveTab("log"); setCopySignal((n) => n + 1); }}
                  style={{ background: "#fff", color: "#0a0a0a", border: "none", borderRadius: 16, padding: "9px 14px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}
                >
                  Copy meals
                </button>
                <button
                  type="button"
                  onClick={() => { dismissPrompt(); setDate(today); setLogReturn(null); setActiveTab("log"); }}
                  style={{ background: "none", color: "#fff", border: "1.5px solid #444", borderRadius: 16, padding: "9px 14px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}
                >
                  Start fresh
                </button>
              </div>
            </section>
          )}
          {activeTab === "dashboard" ? (
            <DashboardPage weights={weights} onSaveWeight={saveWeight} onDeleteWeight={deleteWeight} days={days} today={today} targets={targets} maintenance={calculateTargets(inputs).maintenance} onOpenDay={openDay} onSetTargets={() => setActiveTab("strategy")}
              steps={steps} photos={photos} phase={phase}
              onSaveSteps={saveSteps} onDeleteSteps={deleteSteps} onSavePhoto={savePhoto} onDeletePhoto={deletePhoto} />
          ) : activeTab === "log" ? (
            <LogPage
              date={date}
              today={today}
              onDateChange={(d) => { setDayError(false); setPrevDayError(false); setDate((prev) => (typeof d === "function" ? d(prev) : d)); }}
              day={days[date]}
              ready={dayReady}
              dayError={dayError && !dayReady}
              onRetryDay={() => { setDayError(false); setDayAttempt((n) => n + 1); }}
              targets={dayTargets}
              meals={meals}
              daySolution={daySolution}
              dayHasFood={dayHasFood}
              calcStale={calcStale}
              focusMealId={focusMealId}
              backLabel={logReturn?.label}
              onBack={logReturn ? () => { const tab = logReturn.tab; setLogReturn(null); setFocusMealId(null); setActiveTab(tab); } : null}
              onMealPatch={updateMeal}
              onAddMealAtTime={addMealAt}
              onDeleteMeal={deleteMeal}
              onSetPct={(id, v) => applyMeals(setPct(meals, id, v))}
              onToggleLock={(id) => applyMeals(toggleLock(meals, id))}
              onCalculateDay={calculateDay}
              foodLookup={foodLookup}
              allFoods={allFoods}
              customFoods={customFoods}
              onAddCustomFood={(f) =>
                setCustomFoods((prev) => {
                  // Re-creating a food with the same name updates it in
                  // place (same id, so meals using it keep working).
                  const existing = prev.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
                  const food = existing ? { ...f, id: existing.id } : f;
                  return [...prev.filter((x) => x.id !== food.id), food];
                })
              }
              onDeleteCustomFood={(id) => setCustomFoods((prev) => prev.filter((x) => x.id !== id))}
              savedMeals={savedMeals}
              onSaveRecipe={(recipe) => setSavedMeals((prev) => [...prev.filter((x) => x.name.toLowerCase() !== recipe.name.toLowerCase()), recipe])}
              onDeleteRecipe={(id) => setSavedMeals((prev) => prev.filter((x) => x.id !== id))}
              saving={saving > 0}
              onSaveEntry={saveEntry}
              onDeleteEntry={deleteEntry}
              onRemoveEntryItem={removeEntryItem}
              prevDay={days[shiftKey(date, -1)]}
              prevDayReady={shiftKey(date, -1) in days}
              prevDayError={prevDayError && !(shiftKey(date, -1) in days)}
              onRetryPrevDay={() => { setPrevDayError(false); setDayAttempt((n) => n + 1); }}
              onCopyFromPrevDay={copyFromPrevDay}
              copySignal={copySignal}
              carbTiming={carbTiming}
              onCarbTimingChange={setCarbTiming}
              trainingInfo={trainingInfo}
              onReorderMeals={applyMeals}
              days={days}
              addSignal={addSignal}
            />
          ) : activeTab === "more" ? (
            <MorePage person={person} onSwitch={switchPerson} onDelete={deletePerson} onNavigate={(t) => { setLogReturn(null); setActiveTab(t); }} customFoodCount={customFoods.length} recipeCount={savedMeals.length} />
          ) : activeTab === "strategy" ? (
            <StrategyPage
              inputs={inputs}
              targets={targets}
              onRecalc={recalcTargets}
              onEditTargets={setTargets}
              meals={meals}
              onAddMeal={() => applyMeals(addMeal(meals))}
              onRemoveLastMeal={removeLastMeal}
              onSelect={openMeal}
              onMealPatch={updateMeal}
              onSetPct={(id, v) => applyMeals(setPct(meals, id, v))}
              onToggleLock={(id) => applyMeals(toggleLock(meals, id))}
              onSortMeals={() => setMeals(sortMeals)}
              trainingTime={trainingTime}
              onTrainingTimeChange={setTrainingTime}
              carbTiming={carbTiming}
              onCarbTimingChange={setCarbTiming}
              phase={phase}
              onPhaseChange={setPhase}
              days={days}
              weights={weights}
              steps={steps}
              today={today}
              maintenance={calculateTargets(inputs).maintenance}
            />
          ) : null}
        </div>
      </main>

      {(activeTab === "dashboard" || activeTab === "log") && (
        <div style={{ flexShrink: 0, padding: "8px 20px 4px", background: "#f5f5f5" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", gap: 8 }}>
            <button type="button"
              onClick={() => { setLogReturn(null); setActiveTab("log"); setAddSignal({ tab: "search", nonce: Date.now() }); }}
              style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 999, padding: "12px 18px", fontSize: 14, fontWeight: 700, color: "#999", cursor: "pointer", fontFamily: "inherit", textAlign: "left", boxShadow: "0 2px 10px rgba(0,0,0,0.06)", touchAction: "manipulation" }}>
              <span aria-hidden="true">⌕</span> Search foods to log…
            </button>
            <button type="button" aria-label="Scan barcode"
              onClick={() => { setLogReturn(null); setActiveTab("log"); setAddSignal({ tab: "scan", nonce: Date.now() }); }}
              style={{ width: 50, borderRadius: 999, border: "1.5px solid #e8e8e8", background: "#0a0a0a", color: "#fff", fontSize: 18, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 2px 10px rgba(0,0,0,0.12)", touchAction: "manipulation" }}>
              ▦
            </button>
          </div>
        </div>
      )}
      <TabBar
        active={activeTab}
        onCenter={() => { setLogReturn(null); setActiveTab("log"); setAddSignal({ tab: "search", nonce: Date.now() }); }}
        onChange={(t) => { setLogReturn(null); if (t === "log") setFocusMealId(null); setActiveTab(t); }}
        tabs={[
          { key: "dashboard", label: "Dashboard" },
          { key: "log", label: "Food Log" },
          { key: "strategy", label: "Strategy" },
          { key: "more", label: "More" },
        ]}
      />
    </div>
  );
}
