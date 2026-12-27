"use client";

import { useEffect, useRef, useState } from "react";
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  fbPersonExists, fbOpenPerson, fbLoadPerson, fbSavePerson, fbLoadMeals, fbSaveMeal, fbDeleteMeal,
  fbLoadRecentDays, fbLoadDay, fbSaveEntry, fbDeleteEntry, fbDeletePerson, fbSaveDayFields,
  fbLoadWeights, fbSaveWeight, fbDeleteWeight,
  fbLoadSteps, fbSaveSteps, fbDeleteSteps, fbLoadPhotos, fbSavePhoto, fbDeletePhoto, withTimeout,
} from "@/lib/db";
import { loadPerson, rememberPerson } from "@/lib/person";
import { applyUndoToDay, copyItems, dateKey, itemsFromMeal, mealCopyOptions, newId, shiftKey, undoSnapshot, undoSnapshotMulti } from "@/lib/log";
import { addMeal, defaultMeals, hasFoods, inferTrainingTime, removeMeal, setPct, sortMeals, toggleLock, upgradeMeals } from "@/lib/meals";
import { calculateTargets, computeMealTargets, solveMeal, solveDay } from "@/lib/solver";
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
});
const cleanPhase = (p) =>
  p && typeof p === "object"
    ? {
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(p.startDate || "") ? p.startDate : "",
        startWeight: nonNeg(p.startWeight), goalWeight: nonNeg(p.goalWeight),
        targetRate: nonNeg(p.targetRate), type: ["gain", "maintain"].includes(p.type) ? p.type : "cut",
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
        ...d,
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
              return [key, { ...e, id: key, items }];
            })
        ),
        planSkipped: d.planSkipped && typeof d.planSkipped === "object" ? d.planSkipped : {},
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
  const [autoLog, setAutoLog] = useState(true);
  const [autoLogSince, setAutoLogSince] = useState(null);
  const [customFoods, setCustomFoods] = useState([]);
  const [savedMeals, setSavedMeals] = useState([]); // templates: { id, name, items }
  const [today, setToday] = useState(() => dateKey());
  const [date, setDate] = useState(() => dateKey());
  const [focusMealId, setFocusMealId] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [logReturn, setLogReturn] = useState(null); // { tab, label } when Food Log was opened from elsewhere
  const [calcKey, setCalcKey] = useState(null); // foods+targets hash at last Calculate day
  const [lastDeleted, setLastDeleted] = useState(null); // undoSnapshot: exact prior entry state (beforeEntry null = preview)
  // "Log today" accountability prompt: dismissed for the rest of that day,
  // remembered across reloads so it never nags twice in one day.
  const [promptDismissedFor, setPromptDismissedFor] = useState(() => {
    try { return window.localStorage.getItem("stack-log-prompt-dismissed") || ""; } catch { return ""; }
  });
  const [copySignal, setCopySignal] = useState(0); // bump to open LogPage's copy sheet
  const saveTimer = useRef(null);
  const pendingPersonSave = useRef(null); // { personId, data } awaiting debounce
  const autoLogFirstRun = useRef(true);
  const daysRef = useRef({});
  const mainRef = useRef(null);
  daysRef.current = days; // auto-log's debounce must see the latest log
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
        if (doc?.autoLog != null) setAutoLog(!!doc.autoLog);
        setAutoLogSince(
          /^\d{4}-\d{2}-\d{2}$/.test(doc?.autoLogSince || "")
            ? doc.autoLogSince
            : /^\d{4}-\d{2}-\d{2}$/.test(doc?.phase?.startDate || "")
              ? doc.phase.startDate
              : dateKey()
        );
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
          if (savedMeals.some((m) => m.order == null || m.order === ""))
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
      data: { inputs, targets, trainingTime, carbTiming, phase, autoLog, autoLogSince, customFoods, savedMeals, calcKey },
    };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushPersonSave, 500);
    return () => clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, loaded, inputs, targets, trainingTime, carbTiming, phase, autoLog, autoLogSince, customFoods, savedMeals, calcKey]);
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

  // Show it right away, put it back if the save fails.
  const saveEntry = async (entry, undo) => {
    const before = days[date]?.entries?.[entry.id];
    const prevSkipped = days[date]?.planSkipped || {};
    // Hand-editing a plan entry makes it an exception: auto-log leaves it alone.
    if (entry.plan && before && JSON.stringify(before.items) !== JSON.stringify(entry.items)) entry = { ...entry, edited: true };
    setEntry(date, entry.id, entry);
    if (!(await save(fbSaveEntry(personId, date, dayTargets, entry)))) return setEntry(date, entry.id, before);
    // Editing a not-yet-materialized plan preview: Undo must revert to
    // no entry at all (beforeEntry null), not save the preview as a
    // logged meal. Snapshot whatever was there before this edit.
    if (undo?.undoEntry) setLastDeleted(undoSnapshot(date, entry.id, before || null, prevSkipped, undo.label || undo.undoEntry.name));
  };
  // Remove a plan meal from one day (today/future preview included)
  // without touching the plan: planSkipped remembers the exception and
  // Undo restores the meal. Past days are never skipped this way.
  const skipMeal = async (meal, previewEntry) => {
    const prevSkipped = days[date]?.planSkipped || {};
    const planSkipped = { ...prevSkipped, [meal.id]: true };
    setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped } }));
    if (await save(fbSaveDayFields(personId, date, { planSkipped }))) {
      if (previewEntry) setLastDeleted(undoSnapshot(date, previewEntry.id, days[date]?.entries?.[previewEntry.id] || null, prevSkipped, meal.name));
    } else {
      setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped: prevSkipped } }));
    }
  };
  const restoreMeal = async (mealId) => {
    const prevSkipped = days[date]?.planSkipped || {};
    const planSkipped = { ...prevSkipped };
    delete planSkipped[mealId];
    setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped } }));
    if (!(await save(fbSaveDayFields(personId, date, { planSkipped })))) {
      setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped: prevSkipped } }));
    }
  };
  const deleteEntry = async (id, label) => {
    const before = days[date]?.entries?.[id];
    const prevSkipped = days[date]?.planSkipped || {};
    setEntry(date, id, null);
    const ok = await save(fbDeleteEntry(personId, date, id));
    if (!ok) return setEntry(date, id, before);
    if (before) setLastDeleted(undoSnapshot(date, id, before, prevSkipped, label || before.name));
    // Deleting a plan meal is an exception for that day only.
    if (before?.plan && before.mealId) {
      const planSkipped = { ...prevSkipped, [before.mealId]: true };
      setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped } }));
      save(fbSaveDayFields(personId, date, { planSkipped }));
    }
  };
  // Removing one food from an entry (grouped meal or single ungrouped
  // food alike) is undoable: the snapshot keeps the whole original
  // entry, so Undo restores it exactly, plan flags included.
  const removeEntryItem = async (entryId, itemId) => {
    const before = days[date]?.entries?.[entryId];
    if (!before) return;
    const item = before.items.find((i) => i.id === itemId);
    if (!item) return;
    if (before.items.length <= 1) return deleteEntry(entryId, item.name);
    const prevSkipped = days[date]?.planSkipped || {};
    // Hand-editing a plan entry makes it an exception auto-log leaves alone.
    const next = { ...before, items: before.items.filter((i) => i.id !== itemId), ...(before.plan ? { edited: true } : {}) };
    setEntry(date, entryId, next);
    if (!(await save(fbSaveEntry(personId, date, dayTargets, next)))) return setEntry(date, entryId, before);
    setLastDeleted(undoSnapshot(date, entryId, before, prevSkipped, item.name));
  };
  const undoDelete = async () => {
    if (!lastDeleted) return;
    const snapshot = lastDeleted;
    const { date: d, planSkipped } = snapshot;
    setLastDeleted(null);
    // Restore the exact prior state: an entry that existed comes back
    // with its original flags; a plan preview goes back to no entry at
    // all, so nothing counts as eaten and no EDITED flag remains. A
    // multi-entry snapshot (copy from yesterday) restores every slot.
    setDays((prev) => ({ ...prev, [d]: applyUndoToDay(prev[d], snapshot) }));
    const dayTargetsFor = d < today ? days[d]?.targets || targets : targets;
    const restore = (id, before) =>
      before ? fbSaveEntry(personId, d, dayTargetsFor, before) : fbDeleteEntry(personId, d, id);
    const writes = snapshot.beforeEntries
      ? Object.entries(snapshot.beforeEntries).map(([id, before]) => restore(id, before))
      : [restore(snapshot.entryId, snapshot.beforeEntry)];
    await saveAll([...writes, fbSaveDayFields(personId, d, { planSkipped })]);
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
  const mealTargetsList = computeMealTargets(meals, targets, { trainingTime: effectiveTrainingTime, carbTiming });
  // Whole day solved together so meals rebalance to hit daily targets
  // instead of each meal coming up short in isolation.
  const daySolution = targets.calories > 0 && meals.some(hasFoods)
    ? solveDay(meals, targets, foodLookup, { trainingTime: effectiveTrainingTime, carbTiming })
    : null;
  // One Calculate day button: any change to foods, meal shares/times, or
  // targets since the last calculation marks the day stale. Toggling
  // carb timing (here or in Settings) re-solves immediately as a preview
  // and lands here as "changes pending" until Calculate day persists it.
  const currentCalcKey = JSON.stringify([
    targets, effectiveTrainingTime, carbTiming,
    meals.map((m) => [m.id, m.name, m.time, m.pctOfDay, m.locked, m.proteinFood, m.carbFood, m.fatFood,
      (m.extras || []).map((e) => [e.food, e.locked ? e.grams : null, !!e.locked])]),
  ]);
  const calcStale = !!daySolution && calcKey !== currentCalcKey;

  // Auto-log: the plan logs itself every day from the phase start (or the
  // day auto-log was switched on). Materialized entries are real log
  // entries with plan:true, so past days keep exactly what was eaten even
  // after the plan changes. Exceptions win: a deleted plan meal is
  // remembered in planSkipped, a hand-edited one is flagged edited, and a
  // manually logged meal blocks the plan copy for that meal that day.
  // Untouched plan entries follow plan/target changes (e.g. a carb cut).
  const planItems = meals.map((m, i) => itemsFromMeal(m, daySolution?.meals?.[i] || solveMeal(m, null, foodLookup, mealTargetsList[i]), foodLookup));
  const planKey = JSON.stringify(planItems);
  useEffect(() => {
    if (!personId || !loaded || !autoLog || !(targets.calories > 0)) return;
    // Debounced: typing a new calorie target shouldn't write 32 days of
    // entries per keystroke. First run after load is immediate.
    const delay = autoLogFirstRun.current ? 0 : 700;
    const timer = setTimeout(() => {
      autoLogFirstRun.current = false;
      const start = phase?.startDate || autoLogSince || today;
      const from = start > shiftKey(today, -31) ? start : shiftKey(today, -31);
      if (from > today) return;
      const writes = [];
      const nextDays = { ...daysRef.current };
      let changed = false;
      for (let d = from; d <= today; d = shiftKey(d, 1)) {
        const day = nextDays[d];
        const entries = { ...(day?.entries || {}) };
        let dayChanged = false;
        meals.forEach((m, i) => {
          const items = planItems[i];
          if (!items || day?.planSkipped?.[m.id]) return;
          const existing = Object.values(entries).find((e) => e.mealId === m.id && e.plan) ||
            Object.values(entries).find((e) => e.mealId === m.id);
          if (existing && (!existing.plan || existing.edited)) return;
          // Past days are history: backfill a missing plan meal, but never
          // rewrite one that's already logged -- changing the plan today
          // must not falsify what was eaten (or the averages) last week.
          if (existing && d !== today) return;
          const entry = {
            id: existing?.id || `plan_${m.id}`,
            name: m.name, mealId: m.id, plan: true,
            loggedAt: existing?.loggedAt || Date.now(),
            items: items.map((it, idx) => ({ ...it, id: `${m.id}_${idx}_${it.foodId || it.name}` })),
          };
          if (JSON.stringify(existing?.items) !== JSON.stringify(entry.items) || existing?.name !== entry.name) {
            entries[entry.id] = entry;
            writes.push(fbSaveEntry(personId, d, d === today ? targets : day?.targets || targets, entry));
            dayChanged = true;
          }
        });
        // Today only: an untouched plan entry whose meal was removed from
        // the plan (or emptied / skipped) shouldn't keep counting.
        if (d === today) {
          for (const e of Object.values(entries)) {
            if (!e.plan || e.edited) continue;
            const idx = meals.findIndex((m) => m.id === e.mealId);
            if (idx === -1 || !planItems[idx] || day?.planSkipped?.[e.mealId]) {
              delete entries[e.id];
              writes.push(fbDeleteEntry(personId, d, e.id));
              dayChanged = true;
            }
          }
        }
        if (dayChanged) {
          nextDays[d] = { ...(day || { date: d }), targets: d === today ? targets : day?.targets || targets, entries };
          changed = true;
        }
      }
      if (changed) {
        // Materializing plan entries into state + Firestore is the external sync.
        setDays(nextDays);
        saveAll(writes);
      }
    }, delay);
    return () => clearTimeout(timer);
    // days intentionally omitted: this runs when plan/targets/today change,
    // and reads the latest days via closure at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, loaded, autoLog, autoLogSince, phase?.startDate, today, planKey, targets.calories]);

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
    setInputs({ ...newInputs, lbm: Math.round(calc.lbm * 10) / 10, calories: calc.calories });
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
  const updateMeal = (id, patch) => applyMeals(meals.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const removeLastMeal = () => {
    const last = meals[meals.length - 1];
    if (hasFoods(last) && !window.confirm(`Remove ${last.name} and the foods in it?`)) return;
    deleteMeal(last);
  };
  // Delete a meal from the plan entirely: the template goes, untouched
  // plan entries for today/future days go with it, past days keep the
  // history they logged.
  const deleteMeal = (meal) => {
    applyMeals(removeMeal(meals, meal.id));
    const writes = [];
    const nextDays = { ...daysRef.current };
    let changed = false;
    for (const [d, day] of Object.entries(nextDays)) {
      if (!day || d < today) continue;
      const entries = { ...(day.entries || {}) };
      let dayChanged = false;
      for (const e of Object.values(entries)) {
        if (e.mealId === meal.id && e.plan && !e.edited) {
          delete entries[e.id];
          writes.push(fbDeleteEntry(personId, d, e.id));
          dayChanged = true;
        }
      }
      if (dayChanged) { nextDays[d] = { ...day, entries }; changed = true; }
    }
    if (changed) { setDays(nextDays); saveAll(writes); }
  };
  const openMeal = (id) => {
    setFocusMealId(id);
    setLogReturn({ tab: "strategy", label: "Settings" });
    setActiveTab("log");
  };
  const calculateDay = () => {
    if (!daySolution || date < today) return;
    applyMeals(meals.map((m, i) => {
      const r = daySolution.meals?.[i];
      if (!r || r.error) return m;
      return {
        ...m,
        extras: (m.extras || []).map((ex, idx) => {
          const solved = (r.foods || []).find((f) => f.extraIndex === idx);
          return solved ? { ...ex, grams: Math.round(solved.grams) } : ex;
        }),
        solvedGrams: { protein: Math.round(r.proteinFoodGrams), carb: Math.round(r.carbFoodGrams), fat: Math.round(r.fatFoodGrams) },
        solvedAt: Date.now(),
      };
    }));
    setCalcKey(currentCalcKey);
    // Materialize the viewed day (today or a future planning day) from
    // the solution. Exceptions win: skipped, hand-edited, and manually
    // logged meals are left exactly as they are.
    const day = daysRef.current[date];
    const entries = { ...(day?.entries || {}) };
    const writes = [];
    meals.forEach((m, i) => {
      const items = planItems[i];
      if (!items || day?.planSkipped?.[m.id]) return;
      const existing = Object.values(entries).find((e) => e.mealId === m.id && e.plan) ||
        Object.values(entries).find((e) => e.mealId === m.id);
      if (existing && (!existing.plan || existing.edited)) return;
      const entry = {
        id: existing?.id || `plan_${m.id}`,
        name: m.name, mealId: m.id, plan: true,
        loggedAt: existing?.loggedAt || Date.now(),
        items: items.map((it, idx) => ({ ...it, id: `${m.id}_${idx}_${it.foodId || it.name}` })),
      };
      if (JSON.stringify(existing?.items) !== JSON.stringify(entry.items) || existing?.name !== entry.name) {
        entries[entry.id] = entry;
        writes.push(fbSaveEntry(personId, date, targets, entry));
      }
    });
    if (writes.length) {
      setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), targets, entries } }));
      saveAll(writes);
    }
  };
  // Copy selected meals from the day before the viewed day into the same
  // meal slots on the viewed day -- foods and grams exactly as logged,
  // fresh item ids. A slot that already has an entry is replaced in place
  // (same entry id, flagged edited if it was a plan entry so auto-log
  // leaves the copy alone); the sheet confirms before that happens. The
  // whole copy is one Undo.
  const copyFromPrevDay = async (selectedKeys) => {
    const prevDate = shiftKey(date, -1);
    const options = mealCopyOptions(daysRef.current[prevDate], meals).filter((o) => selectedKeys.includes(o.key));
    if (!options.length) return;
    const day = daysRef.current[date];
    const entries = { ...(day?.entries || {}) };
    const prevSkipped = day?.planSkipped || {};
    const planSkipped = { ...prevSkipped };
    const beforeEntries = {};
    const writes = [];
    const claimed = new Set(); // one existing entry is replaced at most once
    for (const opt of options) {
      let existing = null;
      if (opt.mealId) {
        existing =
          Object.values(entries).find((e) => e.mealId === opt.mealId && e.plan && !claimed.has(e.id)) ||
          Object.values(entries).find((e) => e.mealId === opt.mealId && !claimed.has(e.id)) ||
          null;
        delete planSkipped[opt.mealId]; // copying into a skipped meal un-skips it
      } else {
        // Ungrouped entry: replace a same-named ungrouped entry, else add.
        existing = Object.values(entries).find((e) => !e.mealId && e.name === opt.name && !claimed.has(e.id)) || null;
      }
      if (existing) claimed.add(existing.id);
      const entry = {
        id: existing?.id || newId("entry"),
        name: opt.name,
        mealId: opt.mealId,
        ...(existing?.plan ? { plan: true, edited: true } : {}),
        loggedAt: existing?.loggedAt || Date.now(),
        items: copyItems(opt.items),
      };
      beforeEntries[entry.id] = existing || null;
      entries[entry.id] = entry;
      writes.push(fbSaveEntry(personId, date, dayTargets, entry));
    }
    if (JSON.stringify(planSkipped) !== JSON.stringify(prevSkipped))
      writes.push(fbSaveDayFields(personId, date, { planSkipped }));
    setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), targets: dayTargets, entries, planSkipped } }));
    if (await saveAll(writes)) {
      const n = options.length;
      setLastDeleted(undoSnapshotMulti(
        date, beforeEntries, prevSkipped, "copied meals",
        `Copied ${n} meal${n === 1 ? "" : "s"} from ${prevDate === shiftKey(today, -1) && date === today ? "yesterday" : "the day before"}.`
      ));
    } else {
      // Put the day back exactly as it was; the save error is already shown.
      setDays((prev) => ({ ...prev, [date]: day }));
    }
  };

  // Accountability prompt's "use plan": log today's plan meals once,
  // without flipping auto-log on for every day. Entries are plain plan
  // entries, so Calculate day (and auto-log, if switched on later) can
  // still update them like any other untouched plan meal.
  const logPlanToday = () => {
    const day = daysRef.current[today];
    const entries = { ...(day?.entries || {}) };
    const writes = [];
    meals.forEach((m, i) => {
      const items = planItems[i];
      if (!items || day?.planSkipped?.[m.id]) return;
      const existing = Object.values(entries).find((e) => e.mealId === m.id);
      if (existing) return;
      const entry = {
        id: `plan_${m.id}`, name: m.name, mealId: m.id, plan: true,
        loggedAt: Date.now(),
        items: items.map((it, idx) => ({ ...it, id: `${m.id}_${idx}_${it.foodId || it.name}` })),
      };
      entries[entry.id] = entry;
      writes.push(fbSaveEntry(personId, today, targets, entry));
    });
    if (writes.length) {
      setDays((prev) => ({ ...prev, [today]: { ...(prev[today] || { date: today }), targets, entries } }));
      saveAll(writes);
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
  const hasPriorSetup = !!phase || inputs.bodyWeight > 0 || meals.some(hasFoods);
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
              setAutoLog(true);
              setAutoLogSince(p.startDate);
              setActiveTab("log");
            }}
          />
        </div>
      </div>
    );
  }

  // Accountability prompt: today is empty and the plan isn't about to log
  // itself (auto-log off, or on but not started / nothing to log). If
  // auto-log will materialize today, there is nothing to ask. Skipping a
  // meal today also counts as having made the call, so no prompt then.
  const todayDay = days[today];
  const todayEntries = Object.values(todayDay?.entries || {}).filter((e) => e?.items?.length);
  const planWillMaterialize =
    autoLog && targets.calories > 0 && planItems.some(Boolean) &&
    today >= (phase?.startDate || autoLogSince || today);
  const showLogPrompt =
    (activeTab === "dashboard" || activeTab === "log") &&
    today in days && !todayEntries.length && !planWillMaterialize &&
    !Object.keys(todayDay?.planSkipped || {}).length &&
    promptDismissedFor !== `${personId}:${today}`;
  const planHasFood = planItems.some(Boolean);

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
                    Nothing logged yet today. Copy yesterday, use your plan, or start fresh.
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
                  Copy yesterday
                </button>
                {planHasFood && (
                  <button
                    type="button"
                    onClick={() => { logPlanToday(); setDate(today); setLogReturn(null); setActiveTab("log"); }}
                    style={{ background: "#fff", color: "#0a0a0a", border: "none", borderRadius: 16, padding: "9px 14px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}
                  >
                    Use plan
                  </button>
                )}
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
              calcStale={calcStale}
              focusMealId={focusMealId}
              backLabel={logReturn?.label}
              onBack={logReturn ? () => { const tab = logReturn.tab; setLogReturn(null); setFocusMealId(null); setActiveTab(tab); } : null}
              onMealPatch={updateMeal}
              onAddMeal={() => applyMeals(addMeal(meals))}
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
              onSkipMeal={skipMeal}
              onRestoreMeal={restoreMeal}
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
              autoLog={autoLog}
              onAutoLogChange={(v) => {
                setAutoLog(v);
                // Turning it back on starts from today (or a future phase
                // start) -- the days it was off were off on purpose and
                // must not be backfilled with plan meals.
                if (v) setAutoLogSince(phase?.startDate > today ? phase.startDate : today);
              }}
            />
          ) : null}
        </div>
      </main>

      <TabBar
        active={activeTab}
        onChange={(t) => { setLogReturn(null); if (t === "log") setFocusMealId(null); setActiveTab(t); }}
        tabs={[
          { key: "dashboard", label: "Dashboard" },
          { key: "log", label: "Food Log" },
          { key: "strategy", label: "Settings" },
          { key: "more", label: "More" },
        ]}
      />
    </div>
  );
}
