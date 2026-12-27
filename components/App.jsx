"use client";

import { useEffect, useRef, useState } from "react";
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  fbPersonExists, fbOpenPerson, fbLoadPerson, fbSavePerson, fbLoadMeals, fbSaveMeal, fbDeleteMeal,
  fbLoadRecentDays, fbLoadDay, fbSaveEntry, fbDeleteEntry, fbDeletePerson, fbSaveDayFields,
  fbLoadWeights, fbSaveWeight, fbDeleteWeight,
  fbLoadSteps, fbSaveSteps, fbDeleteSteps, fbLoadPhotos, fbSavePhoto, fbDeletePhoto,
} from "@/lib/db";
import { loadPerson, rememberPerson } from "@/lib/person";
import { dateKey, itemsFromMeal, shiftKey } from "@/lib/log";
import { addMeal, defaultMeals, formatTime, hasFoods, removeMeal, setPct, sortMeals, toggleLock, upgradeMeals } from "@/lib/meals";
import { calculateTargets, computeMealTargets, solveMeal } from "@/lib/solver";
import { FOODS, FOOD_LOOKUP } from "@/lib/foods";
import DashboardPage from "./DashboardPage";
import StrategyPage from "./StrategyPage";
import MealBuilder from "./MealBuilder";
import LogPage from "./LogPage";
import MorePage from "./MorePage";
import NameScreen from "./NameScreen";
import Onboarding from "./Onboarding";
import TabBar from "./TabBar";

// New accounts start at zero -- targets are personal, so nothing is assumed.
const DEFAULT_INPUTS = { calories: 0, bodyWeight: 0, lbm: 0, bodyFatPct: "", lbmMode: "bf", phaseType: "cut", rateLbPerWeek: 1.0, activity: "moderate", proteinRatio: 0, fatPct: 0, fiberG: 30 };
const DEFAULT_TARGETS = { calories: 0, proteinG: 0, fatG: 0, carbG: 0, fiberG: 30 };

const DEFAULT_TRAINING_TIME = "18:00";
const DEFAULT_CARB_TIMING = "even";

export default function App() {
  const [uid, setUid] = useState(null);
  const [person, setPerson] = useState(null);
  const [needsName, setNeedsName] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saveError, setSaveError] = useState(false);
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
  const [selectedMealId, setSelectedMealId] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [mealFrom, setMealFrom] = useState("strategy"); // tab the meal builder returns to
  const saveTimer = useRef(null);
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
        const [doc, savedMeals, recent, savedWeights, savedSteps, savedPhotos] = await Promise.all([
          fbLoadPerson(personId), fbLoadMeals(personId), fbLoadRecentDays(personId), fbLoadWeights(personId),
          optional(fbLoadSteps(personId)), optional(fbLoadPhotos(personId)),
        ]);
        if (stale) return;
        if (doc?.inputs) setInputs({ ...DEFAULT_INPUTS, ...doc.inputs });
        if (doc?.targets) setTargets({ ...DEFAULT_TARGETS, ...doc.targets });
        if (doc?.trainingTime) setTrainingTime(doc.trainingTime);
        if (doc?.carbTiming) setCarbTiming(doc.carbTiming);
        if (doc?.phase) setPhase(doc.phase);
        if (doc?.autoLog != null) setAutoLog(doc.autoLog);
        setAutoLogSince(doc?.autoLogSince || doc?.phase?.startDate || dateKey());
        if (Array.isArray(doc?.customFoods)) setCustomFoods(doc.customFoods);
        if (Array.isArray(doc?.savedMeals)) setSavedMeals(doc.savedMeals);
        setWeights(savedWeights);
        setSteps(savedSteps);
        setPhotos(savedPhotos);
        setDays(Object.fromEntries(recent.map((d) => [d.date, d])));
        if (savedMeals.length) {
          setMeals(upgradeMeals(savedMeals));
        } else {
          // Nothing saved yet -- seed a starting point rather than "0 meals".
          const defaults = defaultMeals();
          setMeals(defaults);
          await Promise.all(defaults.map((m) => fbSaveMeal(personId, m)));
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
  }, [personId, attempt]);

  // Runs a save; on failure tells the user and reports false.
  const save = async (promise) => {
    setSaving((n) => n + 1);
    try {
      await promise;
      setSaveError(false);
      return true;
    } catch (e) {
      console.error(e);
      setSaveError(true);
      return false;
    } finally {
      setSaving((n) => n - 1);
    }
  };

  // Debounced save of daily targets/inputs -- avoid a Firestore write per keystroke.
  useEffect(() => {
    if (!personId || !loaded) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      fbSavePerson(personId, { inputs, targets, trainingTime, carbTiming, phase, autoLog, autoLogSince, customFoods, savedMeals }).catch((e) => {
        console.error(e);
        setSaveError(true);
      });
    }, 500);
    return () => clearTimeout(saveTimer.current);
  }, [personId, loaded, inputs, targets, trainingTime, carbTiming, phase, autoLog, autoLogSince, customFoods, savedMeals]);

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

  // Days older than the initial batch load when opened.
  const dayReady = date in days;
  useEffect(() => {
    if (!personId || !loaded || dayReady) return;
    let stale = false;
    fbLoadDay(personId, date)
      .then((d) => {
        if (!stale) setDays((prev) => (date in prev ? prev : { ...prev, [date]: d }));
      })
      .catch((e) => {
        console.error(e);
        if (!stale) setLoadError(true);
      });
    return () => {
      stale = true;
    };
  }, [personId, loaded, date, dayReady, attempt]);

  // Custom foods join the lookup so solver, search and log all see them.
  const foodLookup = { ...FOOD_LOOKUP, ...Object.fromEntries(customFoods.map((f) => [f.id, f])) };
  const allFoods = [...Object.values(FOODS).flat(), ...customFoods];
  const foodsWithCustom = {
    protein: [...FOODS.protein, ...customFoods],
    carb: [...FOODS.carb, ...customFoods],
    fat: [...FOODS.fat, ...customFoods],
    extra: [...FOODS.extra, ...customFoods],
  };

  // Past days keep the targets they were logged against.
  const dayTargets = (date !== today && days[date]?.targets) || targets;

  const setEntry = (d, id, entry) =>
    setDays((prev) => {
      const entries = { ...(prev[d]?.entries || {}) };
      if (entry) entries[id] = entry;
      else delete entries[id];
      return { ...prev, [d]: { ...(prev[d] || { date: d }), targets: dayTargets, entries } };
    });

  // Show it right away, put it back if the save fails.
  const saveEntry = async (entry) => {
    const before = days[date]?.entries?.[entry.id];
    // Hand-editing a plan entry makes it an exception: auto-log leaves it alone.
    if (entry.plan && before && JSON.stringify(before.items) !== JSON.stringify(entry.items)) entry = { ...entry, edited: true };
    setEntry(date, entry.id, entry);
    if (!(await save(fbSaveEntry(personId, date, dayTargets, entry)))) setEntry(date, entry.id, before);
  };
  const deleteEntry = async (id) => {
    const before = days[date]?.entries?.[id];
    setEntry(date, id, null);
    const ok = await save(fbDeleteEntry(personId, date, id));
    if (!ok) return setEntry(date, id, before);
    // Deleting a plan meal is an exception for that day only.
    if (before?.plan && before.mealId) {
      const planSkipped = { ...(days[date]?.planSkipped || {}), [before.mealId]: true };
      setDays((prev) => ({ ...prev, [date]: { ...(prev[date] || { date }), entries: prev[date]?.entries || {}, planSkipped } }));
      save(fbSaveDayFields(personId, date, { planSkipped }));
    }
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

  const mealTargetsList = computeMealTargets(meals, targets, { trainingTime, carbTiming });

  // Auto-log: the plan logs itself every day from the phase start (or the
  // day auto-log was switched on). Materialized entries are real log
  // entries with plan:true, so past days keep exactly what was eaten even
  // after the plan changes. Exceptions win: a deleted plan meal is
  // remembered in planSkipped, a hand-edited one is flagged edited, and a
  // manually logged meal blocks the plan copy for that meal that day.
  // Untouched plan entries follow plan/target changes (e.g. a carb cut).
  const planItems = meals.map((m, i) => itemsFromMeal(m, solveMeal(m, null, foodLookup, mealTargetsList[i]), foodLookup));
  const planKey = JSON.stringify(planItems);
  useEffect(() => {
    if (!personId || !loaded || !autoLog || !(targets.calories > 0)) return;
    const start = phase?.startDate || autoLogSince || today;
    const from = start > shiftKey(today, -31) ? start : shiftKey(today, -31);
    if (from > today) return;
    const writes = [];
    const nextDays = { ...days };
    let changed = false;
    for (let d = from; d <= today; d = shiftKey(d, 1)) {
      const day = nextDays[d];
      const entries = { ...(day?.entries || {}) };
      let dayChanged = false;
      meals.forEach((m, i) => {
        const items = planItems[i];
        if (!items || day?.planSkipped?.[m.id]) return;
        const existing = Object.values(entries).find((e) => e.mealId === m.id);
        if (existing && (!existing.plan || existing.edited)) return;
        const entry = {
          id: existing?.id || `plan_${m.id}`,
          name: m.name, mealId: m.id, plan: true,
          loggedAt: existing?.loggedAt || Date.now(),
          items: items.map((it) => ({ ...it, id: `${m.id}_${it.foodId || it.name}` })),
        };
        if (JSON.stringify(existing?.items) !== JSON.stringify(entry.items)) {
          entries[entry.id] = entry;
          writes.push(fbSaveEntry(personId, d, d === today ? targets : day?.targets || targets, entry));
          dayChanged = true;
        }
      });
      if (dayChanged) {
        nextDays[d] = { ...(day || { date: d }), targets: day?.targets || targets, entries };
        changed = true;
      }
    }
    if (changed) {
      // Materializing plan entries into state + Firestore is the external sync.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDays(nextDays);
      save(Promise.all(writes));
    }
    // days intentionally omitted: this runs when plan/targets/today change,
    // and reads the latest days via closure at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId, loaded, autoLog, autoLogSince, phase?.startDate, today, planKey, targets.calories]);

  const openPerson = async (p) => {
    await fbOpenPerson(p, uid);
    rememberPerson(p);
    setPerson(p);
    setNeedsName(false);
  };
  const switchPerson = () => {
    rememberPerson(null);
    window.location.reload();
  };
  const deletePerson = async () => {
    clearTimeout(saveTimer.current); // a pending save would recreate the account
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
    if (writes.length) save(Promise.all(writes));
  };
  const updateMeal = (id, patch) => applyMeals(meals.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const removeLastMeal = () => {
    const last = meals[meals.length - 1];
    if (hasFoods(last) && !window.confirm(`Remove ${last.name} and the foods in it?`)) return;
    applyMeals(removeMeal(meals, last.id));
  };
  const openMeal = (id) => {
    setSelectedMealId(id);
    setMealFrom(activeTab);
    setActiveTab("meal");
  };
  const openDay = (d) => {
    setDate(d);
    setActiveTab("log");
  };

  const selectedMealIndex = meals.findIndex((m) => m.id === selectedMealId);
  const selectedMeal = selectedMealIndex >= 0 ? meals[selectedMealIndex] : null;
  const selectedMealTargets = selectedMealIndex >= 0 ? mealTargetsList[selectedMealIndex] : null;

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
  if (needsName) return <NameScreen onCheck={(p) => fbPersonExists(p.id)} onOpen={openPerson} />;
  if (!loaded) return <div style={{ padding: "120px 24px", textAlign: "center", color: "#bbb", fontSize: 13 }}>Loading…</div>;

  // No targets = no dashboard. First run goes through setup.
  if (!(targets.calories > 0)) {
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
              setActiveTab("strategy");
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: "#f5f5f5" }}>
      <header style={{ flexShrink: 0, padding: "16px 20px 10px" }}>
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0a0a0a", letterSpacing: "-0.03em", lineHeight: 1 }}>
            STACK NUTRITION
          </div>
        </div>
      </header>

      {saveError && (
        <div style={{ flexShrink: 0, background: "#fff5f5", color: "#a4302a", padding: "10px 20px", fontSize: 12, fontWeight: 700, textAlign: "center" }}>
          Your last change didn&rsquo;t save. Check your connection and try it again.
        </div>
      )}

      <main style={{ flex: 1, overflowY: "auto", padding: "16px 20px 24px" }}>
        <div style={{ maxWidth: 720, margin: "0 auto" }}>
          {activeTab === "dashboard" ? (
            <DashboardPage weights={weights} onSaveWeight={saveWeight} onDeleteWeight={deleteWeight} days={days} today={today} targets={targets} onOpenDay={openDay} onSetTargets={() => setActiveTab("strategy")}
              steps={steps} photos={photos} phase={phase}
              onSaveSteps={saveSteps} onDeleteSteps={deleteSteps} onSavePhoto={savePhoto} onDeletePhoto={deletePhoto} />
          ) : activeTab === "log" ? (
            <LogPage
              date={date}
              today={today}
              onDateChange={setDate}
              day={days[date]}
              ready={dayReady}
              targets={dayTargets}
              meals={meals}
              mealTargets={mealTargetsList}
              foodLookup={foodLookup}
              allFoods={allFoods}
              autoLog={autoLog}
              savedMeals={savedMeals}
              yesterday={days[shiftKey(date, -1)]}
              onSaveTemplate={(t) => setSavedMeals((prev) => [...prev.filter((x) => x.name !== t.name), t])}
              onDeleteTemplate={(id) => setSavedMeals((prev) => prev.filter((x) => x.id !== id))}
              onAddCustomFood={(f) => setCustomFoods((prev) => [...prev.filter((x) => x.id !== f.id), f])}
              saving={saving > 0}
              onSaveEntry={saveEntry}
              onDeleteEntry={deleteEntry}
              onEditMeal={openMeal}
            />
          ) : activeTab === "more" ? (
            <MorePage person={person} onSwitch={switchPerson} onDelete={deletePerson} />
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
              autoLog={autoLog}
              onAutoLogChange={(v) => { setAutoLog(v); if (v && !autoLogSince) setAutoLogSince(today); }}
            />
          ) : selectedMeal ? (
            <>
              <button onClick={() => setActiveTab(mealFrom)} style={{ background: "none", border: "none", padding: "4px 0 12px", fontSize: 13, fontWeight: 800, color: "#0a0a0a", cursor: "pointer" }}>
                ‹ Back
              </button>
              <MealBuilder
                meal={selectedMeal}
                mealTargets={selectedMealTargets}
                time={formatTime(selectedMeal.time)}
                foods={foodsWithCustom}
                foodLookup={foodLookup}
                onUpdate={(patch) => updateMeal(selectedMeal.id, patch)}
              />
              <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 16, textAlign: "center" }}>
                Food data from USDA FoodData Central, fdc.nal.usda.gov
              </div>
            </>
          ) : null}
        </div>
      </main>

      <TabBar
        active={activeTab === "meal" ? mealFrom : activeTab}
        onChange={setActiveTab}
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
