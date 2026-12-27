"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime, MAX_MEALS, moveMeal, nameForTime, pctSum } from "@/lib/meals";
import BarcodeLookup from "./BarcodeLookup";
import { dayEntries, formatKey, makeItem, mealCopyOptions, newId, parseKey, shiftKey, sumItems } from "@/lib/log";
import AddFoodSheet from "./AddFoodSheet";
import ExtraFoodSearch from "./ExtraFoodSearch";
import MacroSummary from "./MacroSummary";
import { itemUnitLabel } from "@/lib/units";

// One sheet, MacroFactor-style: compact day totals, one Calculate day
// button, then a timeline of the day (6 AM-11 PM hourly slots) with
// each meal at its time and its foods inline. A slot's + adds a meal
// at that time; changing a meal's time re-sorts meals chronologically,
// while dragging sets a manual order that holds until the next time
// change. A day is just the meals and foods logged on it -- there is
// no meal plan/template. Meal slots (name/time/order/share) are daily
// layout only; foods belong to days. Calculate day only recalculates
// grams of foods already on the day; Copy meals is the only way meals
// move between days. Adding a food adds it to that day, deleting a
// meal deletes it from that day, and a timeline + re-adds one.
const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 12, padding: "9px 10px", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" };
const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "5px 10px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", flexShrink: 0, fontFamily: "inherit" };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };
const danger = { ...pill, color: "#a4302a", borderColor: "#e5c4c1" };
// 16px so iOS doesn't zoom the page when the field is selected.
const gramsInput = { width: 58, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "5px 7px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", textAlign: "right", fontFamily: "inherit" };
const r = Math.round;

export function macroLine(t) {
  return `${r(t.kcal)} cal · ${r(t.p)}P ${r(t.c)}C ${r(t.f)}F${t.fi > 0.5 ? ` ${r(t.fi)} fiber` : ""}`;
}

export default function LogPage({
  date, today, onDateChange, day, ready, dayError, onRetryDay, targets, meals, daySolution, dayHasFood,
  foodLookup, allFoods, saving, calcStale, onCalculateDay, onSaveEntry, onDeleteEntry,
  onRemoveEntryItem, onMealPatch, onAddMealAtTime, onDeleteMeal,
  onSetPct, onToggleLock, customFoods, onAddCustomFood, onDeleteCustomFood, focusMealId, onBack, backLabel,
  savedMeals, onSaveRecipe, onDeleteRecipe,
  prevDay, prevDayReady, prevDayError, onRetryPrevDay, onCopyFromPrevDay, copySignal,
  carbTiming, onCarbTimingChange, trainingInfo, onReorderMeals, days, addSignal,
}) {
  const entries = dayEntries(day);
  const isFuture = date > today;
  const isPast = date < today;

  // Each meal slot claims at most one entry logged under it. Every other
  // entry -- ungrouped foods, second helpings, meals whose slot was
  // removed from the layout -- gets its own section below, so nothing is
  // hidden and nothing shows twice.
  const claimed = new Set();
  const sections = meals.map((meal) => {
    const entry = entries.find((e) => e.mealId === meal.id && !claimed.has(e.id)) || null;
    if (entry) claimed.add(entry.id);
    return { meal, entry };
  });
  const extraEntries = entries.filter((e) => !claimed.has(e.id));

  const shownItems = entries.flatMap((e) => e.items);
  const totals = sumItems(shownItems);

  // Copy-from-previous-day sheet. The accountability prompt in App bumps
  // copySignal to open it; only a change opens it, so coming back to this
  // tab later doesn't reopen a sheet the user already dealt with.
  const [copyOpen, setCopyOpen] = useState(false);
  const seenCopySignal = useRef(copySignal);
  useEffect(() => {
    if (copySignal !== seenCopySignal.current) {
      seenCopySignal.current = copySignal;
      setCopyOpen(true);
    }
  }, [copySignal]);
  const prevDate = shiftKey(date, -1);
  const prevLabel = formatKey(prevDate, today);
  const copyOptions = mealCopyOptions(prevDay, meals);

  // Drag to reorder meals (pointer events, so touch works): the list
  // previews the new order live and the drop persists it via each meal's
  // `order` field. Up/down arrows on each meal are the fallback.
  const [drag, setDrag] = useState(null); // { id, from, to }
  const dragRef = useRef(null); // { id, from, to, midpoints }
  const sectionRefs = useRef(new Map());
  const displaySections = drag
    ? (() => { const next = [...sections]; const [m] = next.splice(drag.from, 1); next.splice(drag.to, 0, m); return next; })()
    : sections;
  const startDrag = (index, e) => {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const midpoints = sections.map((s) => {
      const el = sectionRefs.current.get(s.meal.id);
      const rect = el?.getBoundingClientRect();
      return rect ? rect.top + rect.height / 2 : 0;
    });
    dragRef.current = { id: sections[index].meal.id, from: index, to: index, midpoints };
    setDrag({ id: sections[index].meal.id, from: index, to: index });
  };
  const moveDrag = (e) => {
    const d = dragRef.current;
    if (!d) return;
    // Insertion point: how many other meals' midpoints the pointer passed.
    const to = d.midpoints.filter((mid, i) => i !== d.from && e.clientY > mid).length;
    if (to !== d.to) {
      d.to = to;
      setDrag({ id: d.id, from: d.from, to });
    }
  };
  const endDrag = (commit) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (commit && d && d.to !== d.from) onReorderMeals(moveMeal(meals, d.from, d.to));
  };
  const moveByArrow = (index, dir) => {
    const to = index + dir;
    if (to < 0 || to >= meals.length) return;
    onReorderMeals(moveMeal(meals, index, to));
  };

  // Timeline + : the meal lands at that time, already sorted into place,
  // with its name open for inline renaming and the card scrolled to the
  // top of the view so the keyboard covers neither the name nor the
  // add-food search right below it.
  const [newMealId, setNewMealId] = useState(null);
  // Meals start collapsed to a one-line header (name/time/macros) so five
  // meals fit a phone screen; tap the chevron to expand foods + add/edit.
  const [expanded, setExpanded] = useState(() => new Set());
  const toggleExpanded = (id) => setExpanded((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [expandedSlots, setExpandedSlots] = useState(() => new Set());
  const addAtTime = (time) => {
    const id = onAddMealAtTime(time);
    if (!id) return;
    setNewMealId(id);
    setExpanded((prev) => new Set(prev).add(id));
    setTimeout(() => {
      document.querySelector(`[data-meal-section="${id}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 60);
  };

  // ONE way to add food: the inline search inside the meal. A meal's +,
  // a timeline hour +, and the bottom search bar all expand the meal and
  // focus that inline search (scan opens its barcode panel). The sheet
  // remains only as the picks/multi-add surface via commitSheet below.
  const [sheet, setSheet] = useState(null); // { mealId, mealName, hour, tab }
  const [focusAdd, setFocusAdd] = useState(null); // { mealId, nonce, barcode }
  const focusMealSearch = (mealId, barcode = false) => {
    if (!mealId) return;
    setExpanded((prev) => new Set(prev).add(mealId));
    setFocusAdd({ mealId, nonce: Date.now(), barcode });
    setTimeout(() => {
      document.querySelector(`[data-meal-section="${mealId}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 60);
  };
  const seenAddSignal = useRef(addSignal?.nonce);
  useEffect(() => {
    if (addSignal && addSignal.nonce !== seenAddSignal.current) {
      seenAddSignal.current = addSignal.nonce;
      const hour = new Date().getHours();
      const near = [...meals].sort((a, b) =>
        Math.abs(Number(a.time.slice(0, 2)) - hour) - Math.abs(Number(b.time.slice(0, 2)) - hour))[0];
      if (near) focusMealSearch(near.id, addSignal.tab === "scan");
    }
    // meals read at signal time only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addSignal]);
  const openSheetForHour = (hour) => {
    const atHour = meals.find((m) => Number(m.time.slice(0, 2)) === hour);
    if (atHour) { focusMealSearch(atHour.id); return; }
    const id = onAddMealAtTime(`${String(hour).padStart(2, "0")}:00`);
    if (id) { setNewMealId(id); focusMealSearch(id); }
  };
  const commitSheet = (items) => {
    if (!sheet || !items.length) return;
    let mealId = sheet.mealId;
    if (!mealId) {
      // No meal slot at that hour yet: create it, then log under it.
      mealId = onAddMealAtTime(`${String(sheet.hour).padStart(2, "0")}:00`);
      if (!mealId) return;
    }
    const existing = entries.find((e) => e.mealId === mealId);
    if (existing) onSaveEntry({ ...existing, items: [...existing.items, ...items] });
    else onSaveEntry({ id: newId("entry"), name: sheet.mealName, mealId, loggedAt: 0, items });
    setExpanded((prev) => new Set(prev).add(mealId));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {onBack && (
        <button type="button" onClick={onBack} style={{ ...dark, alignSelf: "flex-start", padding: "7px 12px", fontSize: 13, minHeight: 36 }}>
          ← Back to {backLabel || "Dashboard"}
        </button>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <button type="button" style={{ ...pill, minHeight: 38, padding: "6px 10px", touchAction: "manipulation" }} aria-label="Previous day" onClick={() => onDateChange((prev) => shiftKey(prev, -1))}>‹ Prev day</button>
        <div style={{ textAlign: "center", minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.15 }}>{formatKey(date, today)}</div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#888", visibility: saving ? "visible" : "hidden" }}>Saving…</div>
          {date !== today && (
            <button type="button" onClick={() => onDateChange(today)} style={{ background: "none", border: "none", padding: 2, fontSize: 11, fontWeight: 900, color: "#555", cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>
              Jump to today
            </button>
          )}
        </div>
        <button type="button" style={{ ...pill, minHeight: 38, padding: "6px 10px", touchAction: "manipulation" }} aria-label="Next day" onClick={() => onDateChange((prev) => shiftKey(prev, 1))}>Next day ›</button>
      </div>

      <WeekStrip date={date} today={today} onDateChange={onDateChange} />
      <MacroSummary compact title={date === today ? "Today" : formatKey(date, today)} totals={totals} targets={targets} />
      {ready && (
        <ActionsToolbar
          meals={meals}
          sections={sections}
          allFoods={allFoods}
          customFoods={customFoods || []}
          savedMeals={savedMeals || []}
          onAddCustomFood={onAddCustomFood}
          onDeleteCustomFood={onDeleteCustomFood}
          onSaveEntry={onSaveEntry}
          onSaveRecipe={onSaveRecipe}
          onDeleteRecipe={onDeleteRecipe}
        />
      )}

      {!ready ? (
        dayError ? (
          <div style={{ ...card, textAlign: "center", fontSize: 13, fontWeight: 700, color: "#888" }}>
            <div style={{ marginBottom: 10 }}>Couldn&rsquo;t load this day. Nothing has been changed.</div>
            <button style={dark} onClick={onRetryDay}>Try again</button>
          </div>
        ) : (
          <div style={{ textAlign: "center", color: "#bbb", padding: 30, fontSize: 13 }}>Loading…</div>
        )
      ) : (
        <>
          {!isPast && (
            <TimingToggle carbTiming={carbTiming} onCarbTimingChange={onCarbTimingChange} trainingInfo={trainingInfo} />
          )}
          {!isPast && (
            <div>
              <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={onCalculateDay}
                disabled={!daySolution}
                style={{
                  flex: 1, background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12,
                  padding: "10px 14px", fontSize: 14, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 42,
                  opacity: daySolution ? 1 : 0.3,
                }}
              >
                Calculate day{calcStale && daySolution ? " · changes pending" : ""}
              </button>
              <button type="button" onClick={() => setCopyOpen(true)}
                style={{ ...pill, padding: "10px 14px", fontSize: 13, minHeight: 42, borderRadius: 12 }}>
                Copy meals…
              </button>
              </div>
              {!dayHasFood && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 6, textAlign: "center" }}>
                  Add foods or Copy meals first — Calculate day only sets gram amounts for foods already on this day.
                </div>
              )}
              {daySolution && !daySolution.exact && daySolution.suggestion && (
                <SuggestionNote text={daySolution.suggestion} />
              )}
              {calcStale && daySolution && (
                <div style={{ fontSize: 11, fontWeight: 700, color: "#F59E0B", marginTop: 6, textAlign: "center" }}>
                  Foods or targets changed — tap Calculate day to update gram amounts for this day.
                </div>
              )}
            </div>
          )}
          {isPast && (
            <button type="button" onClick={() => setCopyOpen(true)}
              style={{ ...pill, alignSelf: "stretch", padding: "9px 14px", fontSize: 13, minHeight: 40 }}>
              Copy meals…
            </button>
          )}
          {isPast && (
            <div style={{ fontSize: 11, fontWeight: 700, color: "#aaa", textAlign: "center" }}>
              Past day — edits here change this day only.
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: "#aaa" }}>
            <span style={{ flex: 1 }}>Tap a meal to expand. <b>+</b> adds a meal at that time.</span>
            <button type="button" onClick={() => setExpanded(new Set(meals.map((m) => m.id)))}
              style={{ background: "none", border: "none", padding: "4px 2px", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit" }}>Expand all</button>
            <button type="button" onClick={() => setExpanded(new Set())}
              style={{ background: "none", border: "none", padding: "4px 2px", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit" }}>Collapse all</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }} aria-label="Day timeline">
            {buildTimeline(displaySections).map((item) => {
              if (item.type === "slots") {
                const key = item.hours.join("-");
                if (item.hours.length > 1 && !expandedSlots.has(key)) {
                  return (
                    <CollapsedSlots key={`slots-${key}`} hours={item.hours}
                      onExpand={() => setExpandedSlots((prev) => new Set(prev).add(key))} />
                  );
                }
                return item.hours.map((hour) => (
                  <TimelineSlot
                    key={`slot-${hour}`}
                    hour={hour}
                    isNow={date === today && hour === new Date().getHours()}
                    disabled={meals.length >= MAX_MEALS}
                    onAdd={() => openSheetForHour(hour)}
                  />
                ));
              }
              const s = item.section;
              const index = sections.findIndex((x) => x.meal.id === s.meal.id);
              return (
                <MealSection
                  key={s.meal.id}
                  section={s}
                  index={index}
                  isFirst={index === 0}
                  isLast={index === sections.length - 1}
                  dragging={drag?.id === s.meal.id}
                  sectionRef={(el) => { if (el) sectionRefs.current.set(s.meal.id, el); else sectionRefs.current.delete(s.meal.id); }}
                  onDragStart={startDrag}
                  onDragMove={moveDrag}
                  onDragEnd={endDrag}
                  onMoveByArrow={moveByArrow}
                  meals={meals}
                  allFoods={allFoods}
                  foodLookup={foodLookup}
                  customFoods={customFoods || []}
                  onAddCustomFood={onAddCustomFood}
                  onDeleteCustomFood={onDeleteCustomFood}
                  onSaveEntry={onSaveEntry}
                  onDeleteEntry={onDeleteEntry}
                  onRemoveEntryItem={onRemoveEntryItem}
                  onMealPatch={onMealPatch}
                  onDeleteMeal={onDeleteMeal}
                  onSetPct={onSetPct}
                  onToggleLock={onToggleLock}
                  expanded={expanded.has(s.meal.id) || focusMealId === s.meal.id}
                  onToggleExpanded={() => toggleExpanded(s.meal.id)}
                  autoOpen={focusMealId === s.meal.id}
                  autoRename={newMealId === s.meal.id}
                  onAutoRenameDone={() => setNewMealId(null)}
                  onAddFood={() => focusMealSearch(s.meal.id)}
                  focusAdd={focusAdd?.mealId === s.meal.id ? focusAdd : null}
                />
              );
            })}
          </div>

          {extraEntries.length > 0 && (
            <div style={{ fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Other entries this day
            </div>
          )}
          {extraEntries.map((e) => (
            <ExtraEntrySection
              key={e.id}
              entry={e}
              allFoods={allFoods}
              foodLookup={foodLookup}
              customFoods={customFoods || []}
              onAddCustomFood={onAddCustomFood}
              onDeleteCustomFood={onDeleteCustomFood}
              onSaveEntry={onSaveEntry}
              onDeleteEntry={onDeleteEntry}
              onRemoveEntryItem={onRemoveEntryItem}
            />
          ))}

          {Math.abs(pctSum(meals) - 100) > 0.05 && (
            <div style={{ fontSize: 11, fontWeight: 800, color: "#E4574C", textAlign: "center" }}>
              Meal shares add to {r(pctSum(meals))}% — open a meal&rsquo;s Edit to adjust them to 100%.
            </div>
          )}
        </>
      )}

      {sheet && (
        <AddFoodSheet
          mealName={sheet.mealName}
          mealId={sheet.mealId}
          hour={sheet.hour}
          days={days || {}}
          meals={meals}
          allFoods={allFoods}
          customFoods={customFoods || []}
          savedMeals={savedMeals || []}
          targets={targets}
          dayTotals={totals}
          initialTab={sheet.tab}
          onClose={() => setSheet(null)}
          onCommit={commitSheet}
          onAddCustomFood={onAddCustomFood}
          onDeleteRecipe={onDeleteRecipe}
        />
      )}
      {copyOpen && (
        <CopySheet
          key={date}
          prevLabel={prevLabel}
          date={date}
          today={today}
          dateLabel={formatKey(date, today)}
          options={copyOptions}
          ready={prevDayReady}
          loadError={prevDayError}
          onRetry={onRetryPrevDay}
          sections={sections}
          extraEntries={extraEntries}
          foodLookup={foodLookup}
          onClose={() => setCopyOpen(false)}
          onCopy={(keys, dayCount) => { setCopyOpen(false); onCopyFromPrevDay(keys, dayCount); }}
        />
      )}
    </div>
  );
}

// Week date strip: the viewed day's week, tap a day to jump to it.
// Today is dotted, the viewed day is filled.
function WeekStrip({ date, today, onDateChange }) {
  const dow = (parseKey(date).getDay() + 6) % 7; // Mon = 0
  const start = shiftKey(date, -dow);
  const days = Array.from({ length: 7 }, (_, i) => shiftKey(start, i));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }} aria-label="Week">
      {days.map((d, i) => {
        const viewed = d === date;
        return (
          <button key={d} type="button" onClick={() => onDateChange(d)}
            aria-label={formatKey(d, today)} aria-current={viewed ? "date" : undefined}
            style={{ border: viewed ? "2px solid #0a0a0a" : "1.5px solid #e8e8e8", background: viewed ? "#0a0a0a" : "#fff", color: viewed ? "#fff" : "#0a0a0a", borderRadius: 10, padding: "5px 0 6px", cursor: "pointer", fontFamily: "inherit", touchAction: "manipulation" }}>
            <div style={{ fontSize: 9, fontWeight: 800, opacity: 0.6 }}>{"MTWTFSS"[i]}</div>
            <div style={{ fontSize: 14, fontWeight: 900, lineHeight: 1.2 }}>{parseKey(d).getDate()}</div>
            <div aria-hidden="true" style={{ fontSize: 8, lineHeight: 1, height: 8 }}>{d === today ? "●" : ""}</div>
          </button>
        );
      })}
    </div>
  );
}

// The day as a timeline: hourly slots 6 AM-11 PM, each meal shown at
// its time (a 3:30 PM meal sits under the 3 PM slot, above 4 PM).
// Sections arrive in display order -- chronological after any time
// change, or the hand-dragged manual order -- and slots are emitted
// monotonically around them, so a manual order is never overridden by
// the timeline itself. Meals before 6 AM / after 11 PM sit above the
// first / below the last slot.
const TIMELINE_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6..23

function buildTimeline(displaySections) {
  const items = [];
  let slot = 0;
  const emitSlotsThrough = (hour) => {
    const hours = [];
    while (slot < TIMELINE_HOURS.length && TIMELINE_HOURS[slot] <= hour) {
      hours.push(TIMELINE_HOURS[slot]);
      slot += 1;
    }
    // Consecutive empty hours collapse into one slim row (tap to expand
    // to hourly + buttons) instead of 18 rows eating the screen.
    if (hours.length) items.push({ type: "slots", hours });
  };
  for (const section of displaySections) {
    const hour = Number(String(section.meal.time || "").slice(0, 2));
    if (Number.isFinite(hour)) emitSlotsThrough(hour);
    items.push({ type: "meal", section });
  }
  emitSlotsThrough(23);
  return items;
}

// One hourly slot: time label, hairline, and a + that adds a meal at
// exactly that time (tap the meal's time afterwards for :30 etc.).
// Slim on purpose -- 18 of these share the page with the meal cards.
function TimelineSlot({ hour, isNow, disabled, onAdd }) {
  const label = formatTime(`${String(hour).padStart(2, "0")}:00`);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 24 }}>
      <span
        style={{
          width: 54, flexShrink: 0, textAlign: "right", fontSize: 10,
          fontWeight: isNow ? 900 : 700, color: isNow ? "#0a0a0a" : "#bbb",
          whiteSpace: "nowrap",
        }}
      >
        {isNow ? "● " : ""}{label}
      </span>
      <span aria-hidden="true" style={{ flex: 1, borderTop: `1px solid ${isNow ? "#0a0a0a" : "#e8e8e8"}` }} />
      <button
        type="button"
        disabled={disabled}
        onClick={onAdd}
        aria-label={`Add meal at ${label}`}
        title={disabled ? `${MAX_MEALS} meals is the max` : `Add meal at ${label}`}
        style={{
          width: 26, height: 26, flexShrink: 0, borderRadius: 999,
          border: "1.5px solid #e8e8e8", background: "#fff", color: "#0a0a0a",
          fontSize: 17, fontWeight: 800, lineHeight: 1, cursor: "pointer",
          fontFamily: "inherit", touchAction: "manipulation",
          opacity: disabled ? 0.25 : 1, padding: 0,
        }}
      >
        +
      </button>
    </div>
  );
}

// A run of empty hours as one slim row; tap to reveal hourly + buttons.
function CollapsedSlots({ hours, onExpand }) {
  const first = formatTime(`${String(hours[0]).padStart(2, "0")}:00`);
  const last = formatTime(`${String(hours[hours.length - 1]).padStart(2, "0")}:00`);
  return (
    <button type="button" onClick={onExpand} aria-label={`Show add-meal times from ${first} to ${last}`}
      style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 26, width: "100%", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>
      <span style={{ width: 54, flexShrink: 0, textAlign: "right", fontSize: 10, fontWeight: 700, color: "#bbb", whiteSpace: "nowrap" }}>{first}</span>
      <span aria-hidden="true" style={{ flex: 1, borderTop: "1px dashed #e8e8e8" }} />
      <span style={{ fontSize: 10, fontWeight: 800, color: "#bbb", whiteSpace: "nowrap" }}>+ add meal · {first}–{last} ▾</span>
    </button>
  );
}

// Carb/fat timing, same state as the Settings toggle -- changing it here
// re-solves the day immediately (preview grams above update, Calculate
// day shows "changes pending" and persists). Training time comes from
// the Pre/Post Workout meals when they exist, else Settings.
function TimingToggle({ carbTiming, onCarbTimingChange, trainingInfo }) {
  const options = [
    ["even", "Even split"],
    ["shift", "Carbs near workout"],
  ];
  const trainingText = !trainingInfo
    ? ""
    : trainingInfo.source === "meals"
      ? `Training ~${formatTime(trainingInfo.time)}${trainingInfo.pre && trainingInfo.post ? ` (between ${trainingInfo.pre.name} and ${trainingInfo.post.name})` : trainingInfo.pre ? ` (after ${trainingInfo.pre.name})` : ` (before ${trainingInfo.post.name})`}`
      : `Training ${formatTime(trainingInfo.time)} (from Settings — add Pre/Post Workout meals to set it from them)`;
  return (
    <section style={{ ...card, padding: "6px 10px" }} aria-label="Carb and fat timing">
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 900, marginRight: 2 }}>Carb timing</span>
        {options.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={carbTiming === key}
            onClick={() => onCarbTimingChange(key)}
            style={{ ...(carbTiming === key ? dark : pill), minHeight: 34 }}
          >
            {label}
          </button>
        ))}
      </div>
      {trainingText && <span style={{ fontSize: 10, fontWeight: 600, color: "#999", marginLeft: 2 }}>{trainingText}</span>}
    </section>
  );
}

// Meal-selection sheet for copying the previous day: one checkbox per
// meal that was logged, Select all, and a replace confirmation when a
// chosen meal already has foods on the viewed day. Copied meals land in
// the same slots (Breakfast → Breakfast), never one combined blob.
function CopySheet({ prevLabel, date, today, dateLabel, options, ready, loadError, onRetry, sections, extraEntries, foodLookup, onClose, onCopy }) {
  // null = everything selected (the default, including options that land
  // after the sheet opens while the previous day is still loading).
  const [selected, setSelected] = useState(null);
  const [confirming, setConfirming] = useState(false);
  // How many days to copy into, starting on the viewed day.
  const [duration, setDuration] = useState(1); // 1 | 7 | 14 | 15 | 30 | "custom"
  const [customDays, setCustomDays] = useState("10");
  const dayCount = duration === "custom"
    ? Math.min(90, Math.max(1, Math.round(Number(customDays) || 1)))
    : duration;
  const endLabel = formatKey(shiftKey(date, dayCount - 1), today);
  const isSelected = (key) => selected === null || selected.has(key);

  const toggle = (key) => {
    setConfirming(false);
    setSelected((prev) => {
      const next = new Set(prev === null ? options.map((o) => o.key) : prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const allSelected = options.length > 0 && options.every((o) => isSelected(o.key));
  const chosen = options.filter((o) => isSelected(o.key));
  // A chosen meal replaces what's logged in that slot on the viewed day.
  // Nothing logged there yet.
  const conflicts = chosen.filter((o) =>
    o.mealId
      ? sections.find((s) => s.meal.id === o.mealId)?.entry?.items?.length > 0
      : extraEntries.some((e) => !e.mealId && e.name === o.name && e.items.length > 0)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Copy meals"
      onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 60, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: "20px 20px 0 0", padding: "18px 16px calc(18px + env(safe-area-inset-bottom))", width: "100%", maxWidth: 720, maxHeight: "88dvh", overflowY: "auto", boxSizing: "border-box" }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 900 }}>Copy meals</div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5, marginTop: 2 }}>
              Pick the meals from {prevLabel} to copy, and how many days to copy them for, starting {dateLabel}. Each one lands in its own meal slot, foods and grams included.
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}
            style={{ background: "none", border: "none", color: "#888", fontSize: 20, cursor: "pointer", padding: "0 4px", fontFamily: "inherit" }}>
            ×
          </button>
        </div>

        {!ready && loadError ? (
          <div style={{ textAlign: "center", color: "#888", padding: 28, fontSize: 13, fontWeight: 700, lineHeight: 1.6 }}>
            <div style={{ marginBottom: 10 }}>Couldn&rsquo;t load {prevLabel}. Nothing has been changed.</div>
            <button type="button" onClick={onRetry} style={{ ...dark, padding: "10px 18px", minHeight: 44 }}>Try again</button>
          </div>
        ) : !ready ? (
          <div style={{ textAlign: "center", color: "#bbb", padding: 28, fontSize: 13, fontWeight: 700 }}>Loading {prevLabel}…</div>
        ) : options.length === 0 ? (
          <div style={{ textAlign: "center", color: "#888", padding: 28, fontSize: 13, fontWeight: 700, lineHeight: 1.6 }}>
            Nothing was logged on {prevLabel}, so there&rsquo;s nothing to copy.
          </div>
        ) : (
          <>
            <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 2px 8px", cursor: "pointer", fontSize: 13, fontWeight: 900 }}>
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => { setConfirming(false); setSelected(allSelected ? new Set() : null); }}
                style={{ width: 22, height: 22, accentColor: "#0a0a0a", flexShrink: 0 }}
              />
              Select all
            </label>
            <div>
              {options.map((o) => {
                const conflict = conflicts.some((c) => c.key === o.key);
                return (
                  <label
                    key={o.key}
                    style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 2px", borderTop: "1px solid #f0f0f0", cursor: "pointer", minHeight: 44, boxSizing: "border-box" }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected(o.key)}
                      onChange={() => toggle(o.key)}
                      aria-label={`Copy ${o.name}`}
                      style={{ width: 22, height: 22, accentColor: "#0a0a0a", flexShrink: 0, marginTop: 1 }}
                    />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 900 }}>
                        {o.time ? <span style={{ color: "#888", fontWeight: 700 }}>{formatTime(o.time)} </span> : null}
                        {o.name}
                      </span>
                      {conflict && (
                        <span style={{ fontSize: 9, fontWeight: 800, color: "#F59E0B", marginLeft: 6, letterSpacing: "0.06em" }}>
                          REPLACES {dateLabel.toUpperCase()}
                        </span>
                      )}
                      <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#888", marginTop: 1 }}>
                        {macroLine(sumItems(o.items))}
                      </span>
                      <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {o.items.map((i) => `${i.name} ${itemUnitLabel(i, foodLookup) || `${r(i.grams)}g`}`).join(" · ")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 900, marginBottom: 8 }}>Copy for how many days?</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                {[1, 7, 14, 15, 30].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={duration === n}
                    onClick={() => { setConfirming(false); setDuration(n); }}
                    style={{ ...(duration === n ? dark : pill), minHeight: 44, padding: "10px 14px", fontSize: 13 }}
                  >
                    {n} day{n === 1 ? "" : "s"}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={duration === "custom"}
                  onClick={() => { setConfirming(false); setDuration("custom"); }}
                  style={{ ...(duration === "custom" ? dark : pill), minHeight: 44, padding: "10px 14px", fontSize: 13 }}
                >
                  Custom
                </button>
                {duration === "custom" && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 800 }}>
                    <input
                      type="number" inputMode="numeric" min={1} max={90}
                      value={customDays}
                      onChange={(e) => { setConfirming(false); setCustomDays(e.target.value); }}
                      aria-label="Custom number of days"
                      style={{ ...gramsInput, width: 76, textAlign: "center" }}
                    />
                    days
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 8, lineHeight: 1.5 }}>
                {chosen.length} meal{chosen.length === 1 ? "" : "s"} × {dayCount} day{dayCount === 1 ? "" : "s"}
                {dayCount > 1 ? ` — ${dateLabel} through ${endLabel}` : ` — ${dateLabel}`}
              </div>
            </div>

            {confirming ? (
              <div style={{ marginTop: 14, background: "#fffbeb", borderRadius: 12, padding: "12px", fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.55 }}>
                {conflicts.length > 0 && <>{conflicts.map((c) => c.name).join(", ")} already {conflicts.length === 1 ? "has" : "have"} foods on {dateLabel}. </>}
                {dayCount > 1
                  ? <>Copying {chosen.length} meal{chosen.length === 1 ? "" : "s"} × {dayCount} days replaces any of those meals already logged on those days — you can Undo the whole copy right after.</>
                  : <>Copying replaces {conflicts.length === 1 ? "it" : "them"} — you can Undo right after.</>}
                <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => onCopy(chosen.map((o) => o.key), dayCount)} style={{ ...dark, padding: "10px 16px", fontSize: 13, minHeight: 44 }}>
                    {conflicts.length ? "Replace & copy" : "Copy"} {chosen.length} meal{chosen.length === 1 ? "" : "s"} × {dayCount} day{dayCount === 1 ? "" : "s"}
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} style={{ ...pill, padding: "10px 16px", fontSize: 13, minHeight: 44 }}>
                    Keep editing
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, marginTop: 14, flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={!chosen.length}
                  onClick={() => (conflicts.length || dayCount > 1 ? setConfirming(true) : onCopy(chosen.map((o) => o.key), dayCount))}
                  style={{ ...dark, padding: "11px 18px", fontSize: 13, minHeight: 44, opacity: chosen.length ? 1 : 0.3 }}
                >
                  Copy {chosen.length} meal{chosen.length === 1 ? "" : "s"} × {dayCount} day{dayCount === 1 ? "" : "s"}
                </button>
                <button type="button" onClick={onClose} style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }}>
                  Cancel
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}


// One actions toolbar for every way to add food: search, barcode, custom,
// quick add (bare macros), and saved recipes. It adds to the meal you pick
// here; each meal section below also keeps its own inline add.
function ActionsToolbar({ meals, sections, allFoods, customFoods, savedMeals, onAddCustomFood, onDeleteCustomFood, onSaveEntry, onSaveRecipe, onDeleteRecipe }) {
  const [mode, setMode] = useState(null); // search | barcode | custom | quick | recipes
  const [mealId, setMealId] = useState(meals[0]?.id || "");
  const meal = meals.find((m) => m.id === mealId) || meals[0];
  const section = sections.find((x) => x.meal.id === meal?.id);
  if (!meal) return null;

  // Adding a food adds it to this day's meal, full stop.
  const addPicked = (picked) => {
    const grams = Math.round(picked.servingSizeG || 100);
    const item = makeItem({ id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros }, grams);
    if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, item] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
  };

  const addQuick = ({ name, kcal, p, c, f, fi }) => {
    const item = { id: newId("item"), foodId: "quick-add", name: name || "Quick add", grams: 1, p, c: c || (p || f ? 0 : kcal / 4), f, fi: fi || 0 };
    if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, item] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
    setMode(null);
  };

  const addRecipe = (recipe) => {
    const items = recipe.items.map((i) => ({ ...i, id: newId("item") }));
    if (section?.entry) onSaveEntry({ ...section.entry, items: [...section.entry.items, ...items] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items });
    setMode(null);
  };

  const saveCurrentAsRecipe = () => {
    const items = section?.entry?.items || [];
    if (!items.length) { window.alert(`${meal.name} has no foods to save yet.`); return; }
    const name = window.prompt("Recipe name", meal.name);
    if (name?.trim()) onSaveRecipe({ id: newId("recipe"), name: name.trim(), items: items.map((i) => ({ ...i, id: newId("item") })) });
  };

  const modes = [["barcode", "Barcode"], ["custom", "Custom"], ["quick", "Quick add"], ["recipes", "Recipes"]];
  return (
    <section style={{ ...card, padding: "6px 10px" }} aria-label="Add food actions">
      <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "nowrap", overflowX: "auto", paddingBottom: 2 }}>
        <span style={{ fontSize: 12, fontWeight: 900, flexShrink: 0 }}>More ways · add to</span>
        <select value={meal.id} aria-label="Meal to add food to" onChange={(e) => setMealId(e.target.value)}
          style={{ border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "8px 10px", fontSize: 16, fontWeight: 800, background: "#fff", fontFamily: "inherit" }}>
          {meals.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {modes.map(([key, lbl]) => (
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(mode === key ? null : key)} style={mode === key ? dark : pill}>{lbl}</button>
        ))}
      </div>
      {mode === "search" && (
        <div style={{ marginTop: 10 }}>
          <ExtraFoodSearch localList={allFoods} value={null} onChange={(picked) => { addPicked(picked); }} onClear={() => {}} placeholder={`Search food for ${meal.name}…`} />
          <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 4 }}>Picked foods are added to {meal.name} on this day. Calculate day sets their gram amounts.</div>
        </div>
      )}
      {mode === "barcode" && (
        <div style={{ marginTop: 10 }}>
          <BarcodeLookup
            mealName={meal.name}
            onUseCustomFood={() => setMode("custom")}
            onFood={(f) => { onAddCustomFood(f); addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null }); setMode(null); }}
          />
        </div>
      )}
      {mode === "custom" && (
        <div style={{ marginTop: 10 }}>
          <CustomFoodForm onAdd={(f) => { onAddCustomFood(f); addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, servingSizeG: null }); setMode(null); }} />
          {customFoods.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {customFoods.map((f) => (
                <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                  <button style={pill} onClick={() => addPicked({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null })}>{f.name}</button>
                  <button aria-label={`Delete custom food ${f.name}`} onClick={() => { if (window.confirm(`Delete custom food "${f.name}"?`)) onDeleteCustomFood(f.id); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}>×</button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {mode === "quick" && <QuickAddForm mealName={meal.name} onAdd={addQuick} />}
      {mode === "recipes" && (
        <div style={{ marginTop: 10 }}>
          {savedMeals.length === 0 ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 }}>No saved recipes yet. Build a meal, then save it here to reuse it in one tap.</div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {savedMeals.map((recipe) => (
                <span key={recipe.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                  <button style={pill} onClick={() => addRecipe(recipe)}>{recipe.name} · {macroLine(sumItems(recipe.items))}</button>
                  <button aria-label={`Delete recipe ${recipe.name}`} onClick={() => { if (window.confirm(`Delete recipe "${recipe.name}"?`)) onDeleteRecipe(recipe.id); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}>×</button>
                </span>
              ))}
            </div>
          )}
          <button style={{ ...pill, marginTop: 10 }} onClick={saveCurrentAsRecipe}>Save {meal.name} as recipe</button>
        </div>
      )}
    </section>
  );
}

function QuickAddForm({ mealName, onAdd }) {
  const [v, setV] = useState({ name: "", kcal: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  const num = (k) => Math.max(0, Number(v[k]) || 0);
  const valid = num("kcal") > 0 || num("p") + num("c") + num("f") > 0;
  const field = (lbl, k) => (
    <div style={{ flex: 1, minWidth: 62 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{lbl}</div>
      <input type="number" inputMode="decimal" min="0" value={v[k]} onChange={set(k)} aria-label={`Quick add ${lbl}`} style={{ ...gramsInput, width: "100%" }} />
    </div>
  );
  return (
    <div style={{ marginTop: 10 }}>
      <input type="text" value={v.name} onChange={set("name")} placeholder={`Quick add to ${mealName} (optional name)`} aria-label="Quick add name"
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, background: "#fff", outline: "none", marginBottom: 8, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", flexWrap: "wrap" }}>
        {field("Calories", "kcal")}{field("Protein g", "p")}{field("Carbs g", "c")}{field("Fat g", "f")}{field("Fiber g", "fi")}
        <button disabled={!valid} style={{ ...dark, opacity: valid ? 1 : 0.3 }} onClick={() => onAdd({ name: v.name.trim(), kcal: num("kcal"), p: num("p"), c: num("c"), f: num("f"), fi: num("fi") })}>Add</button>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 6 }}>Bare numbers for restaurant or untracked food. Calories are calculated from macros when you enter them.</div>
    </div>
  );
}

function MealMacroChips({ totals }) {
  const chips = [
    ["Protein", totals.p, "#3B82F6"],
    ["Carbs", totals.c, "#F59E0B"],
    ["Fat", totals.f, "#10B981"],
    ["Fiber", totals.fi, "#8B5CF6"],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
      <span style={{ fontSize: 10, fontWeight: 900, background: "#0a0a0a", color: "#fff", borderRadius: 999, padding: "2px 7px" }}>{r(totals.kcal)} cal</span>
      {chips.map(([name, value, color]) => (
        <span key={name} style={{ fontSize: 10, fontWeight: 800, background: "#fafafa", border: "1px solid #eee", borderRadius: 999, padding: "2px 7px" }}>
          <span style={{ color }}>{name}</span> {r(value)}g
        </span>
      ))}
    </div>
  );
}

// Tap the meal name to rename it in place. Enter or tapping away saves;
// Escape cancels. Free text -- "Pre Workout" / "Post Workout" names are
// what carb timing reads, so renaming to those just works.
function InlineName({ meal, onMealPatch, autoRename, onAutoRenameDone, onToggleExpanded, expanded }) {
  // A meal just added from the timeline opens straight into renaming.
  const [draft, setDraft] = useState(autoRename ? meal.name : null); // null = not renaming
  const cancelled = useRef(false);
  if (draft === null) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
        <button
          type="button"
          aria-expanded={!!expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${meal.name}`}
          title="Tap to expand"
          onClick={onToggleExpanded}
          style={{ background: "none", border: "none", padding: "2px 0", fontSize: 15, fontWeight: 900, color: "#0a0a0a", cursor: "pointer", fontFamily: "inherit", textAlign: "left", minHeight: 28 }}
        >
          {meal.name}
        </button>
        {expanded && (
          <button type="button" aria-label={`Rename ${meal.name}`} title="Rename"
            onClick={() => { cancelled.current = false; setDraft(meal.name); }}
            style={{ background: "none", border: "none", color: "#bbb", fontSize: 13, cursor: "pointer", padding: "2px 4px", fontFamily: "inherit" }}>✎</button>
        )}
      </span>
    );
  }
  const commit = () => {
    const name = draft.trim().slice(0, 40);
    setDraft(null);
    onAutoRenameDone?.();
    if (!cancelled.current && name && name !== meal.name) onMealPatch(meal.id, { name });
  };
  return (
    <input
      type="text"
      value={draft}
      autoFocus
      aria-label="Meal name"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.target.blur();
        if (e.key === "Escape") { cancelled.current = true; e.target.blur(); }
      }}
      style={{ border: "1.5px solid #0a0a0a", borderRadius: 8, padding: "4px 8px", fontSize: 16, fontWeight: 900, color: "#0a0a0a", background: "#fff", outline: "none", fontFamily: "inherit", width: "min(220px, 100%)", boxSizing: "border-box" }}
    />
  );
}

// Tap the time on the rail to change it with the native time picker.
// The change commits when the picker closes (blur/Enter) -- committing
// mid-pick would re-sort the list and yank the card out from under the
// picker. On commit the meal moves to its chronological place and is
// scrolled back into view so it isn't lost.
function InlineTime({ meal, onMealPatch }) {
  const [draft, setDraft] = useState(null); // null = not editing
  const cancelled = useRef(false);
  if (draft === null) {
    return (
      <button
        type="button"
        aria-label={`Change ${meal.name} time, currently ${formatTime(meal.time)}`}
        title="Tap to change time — meals re-sort by time"
        onClick={() => { cancelled.current = false; setDraft(meal.time); }}
        style={{ background: "none", border: "none", padding: "2px 0", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", minHeight: 28 }}
      >
        {formatTime(meal.time)}
      </button>
    );
  }
  const commit = () => {
    const time = draft;
    setDraft(null);
    if (!cancelled.current && /^\d{2}:\d{2}$/.test(time || "") && time !== meal.time) {
      onMealPatch(meal.id, { time });
      setTimeout(() => {
        document.querySelector(`[data-meal-section="${meal.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 60);
    }
  };
  return (
    <input
      type="time"
      value={draft}
      autoFocus
      aria-label={`${meal.name} time`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.target.blur();
        if (e.key === "Escape") { cancelled.current = true; e.target.blur(); }
      }}
      style={{ border: "1.5px solid #0a0a0a", borderRadius: 8, padding: "3px 2px", fontSize: 16, fontWeight: 700, background: "#fff", outline: "none", fontFamily: "inherit", width: 96, boxSizing: "border-box", position: "relative", zIndex: 3, boxShadow: "0 4px 14px rgba(0,0,0,0.15)" }}
    />
  );
}

function MealSection({
  section, meals, allFoods, foodLookup, customFoods, onAddCustomFood,
  onDeleteCustomFood, onSaveEntry, onDeleteEntry, onRemoveEntryItem,
  onMealPatch, onDeleteMeal, onSetPct, onToggleLock, autoOpen, autoRename, onAutoRenameDone, expanded, onToggleExpanded,
  index, isFirst, isLast, dragging, sectionRef, onDragStart, onDragMove, onDragEnd, onMoveByArrow, onAddFood, focusAdd,
}) {
  const { meal, entry } = section;
  const [editingOverride, setEditingOverride] = useState(null);
  const editing = editingOverride ?? !!autoOpen;
  const setEditing = (v) => setEditingOverride(typeof v === "function" ? v(editing) : v);
  const items = entry?.items || [];

  const setItemGrams = (item, grams) => {
    if (entry) onSaveEntry({ ...entry, items: entry.items.map((i) => (i.id === item.id ? { ...i, grams } : i)) });
  };

  const removeItem = (item) => {
    if (entry) onRemoveEntryItem(entry.id, item.id);
  };

  // Adding a food adds it to this meal on this day. Nothing else.
  const addFood = (picked) => {
    const grams = Math.round(picked.servingSizeG || foodLookup[picked.food]?.serving || 100);
    const food = picked.p != null
      ? { id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros || foodLookup[picked.food]?.micros }
      : foodLookup[picked.food];
    if (!food) return;
    const item = makeItem(food, grams);
    if (entry) onSaveEntry({ ...entry, items: [...entry.items, item] });
    else onSaveEntry({ id: newId("entry"), name: meal.name, mealId: meal.id, loggedAt: 0, items: [item] });
  };

  const railBtn = {
    background: "none", border: "none", color: "#bbb", fontSize: 15, fontWeight: 800,
    cursor: "pointer", fontFamily: "inherit", padding: 0, lineHeight: 1,
    minWidth: 36, minHeight: 30, touchAction: "manipulation",
  };
  return (
    <section
      ref={sectionRef}
      data-meal-section={meal.id}
      style={{
        ...card, display: "flex", gap: 8, margin: "3px 0", scrollMarginTop: 12,
        ...(dragging ? { opacity: 0.85, boxShadow: "0 10px 28px rgba(0,0,0,0.18)", borderColor: "#0a0a0a", position: "relative", zIndex: 2 } : {}),
      }}
    >
      {/* Calendar-style time rail: drag handle, tap-to-change time, and
          up/down arrows as the no-drag fallback. The line runs the full
          height of the meal like a timeline slot. */}
      <div style={{ width: 52, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", borderRight: "2px solid #f0f0f0", paddingRight: 6, boxSizing: "border-box" }}>
        <button
          type="button"
          aria-label={`Drag to reorder ${meal.name}`}
          title="Drag to reorder"
          onPointerDown={(e) => onDragStart(index, e)}
          onPointerMove={onDragMove}
          onPointerUp={() => onDragEnd(true)}
          onPointerCancel={() => onDragEnd(false)}
          style={{ ...railBtn, fontSize: 16, cursor: "grab", touchAction: "none", minHeight: 30, color: dragging ? "#0a0a0a" : "#bbb" }}
        >
          ⠿
        </button>
        <InlineTime meal={meal} onMealPatch={onMealPatch} />
        {expanded && (
          <>
            <button type="button" aria-label={`Move ${meal.name} up`} disabled={isFirst}
              onClick={() => onMoveByArrow(index, -1)} style={{ ...railBtn, opacity: isFirst ? 0.25 : 1 }}>
              ↑
            </button>
            <button type="button" aria-label={`Move ${meal.name} down`} disabled={isLast}
              onClick={() => onMoveByArrow(index, 1)} style={{ ...railBtn, opacity: isLast ? 0.25 : 1 }}>
              ↓
            </button>
          </>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <InlineName meal={meal} onMealPatch={onMealPatch} autoRename={autoRename} onAutoRenameDone={onAutoRenameDone} onToggleExpanded={onToggleExpanded} expanded={expanded} />
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {items.length ? macroLine(sumItems(items)) : "Nothing logged yet"}
            {!expanded && items.length > 0 ? ` · ${items.map((i) => { const u = itemUnitLabel(i, foodLookup); return u ? `${i.name} (${u})` : i.name; }).join(", ")}` : ""}
          </div>
        </div>
        <button type="button" aria-label={`Add food to ${meal.name}`} title={`Add food to ${meal.name}`} onClick={onAddFood}
          style={{ width: 34, height: 34, borderRadius: 999, border: "none", background: "#0a0a0a", color: "#fff", fontSize: 19, fontWeight: 800, lineHeight: 1, cursor: "pointer", fontFamily: "inherit", flexShrink: 0, touchAction: "manipulation" }}>+</button>
        {expanded && <button style={editing ? dark : pill} onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit"}</button>}
        <button type="button" aria-expanded={!!expanded} aria-label={`${expanded ? "Collapse" : "Expand"} ${meal.name}`}
          onClick={onToggleExpanded}
          style={{ background: "none", border: "none", fontSize: 16, fontWeight: 900, color: "#888", cursor: "pointer", fontFamily: "inherit", minWidth: 36, minHeight: 40, padding: 0, touchAction: "manipulation" }}>
          {expanded ? "▾" : "▸"}
        </button>
      </div>

      {expanded && (<>
      <div style={{ marginTop: items.length ? 4 : 0 }}>
        {items.map((item) => (
          <FoodRow key={item.id} item={item} foodLookup={foodLookup} onGrams={(g) => setItemGrams(item, g)} onRemove={() => removeItem(item)} />
        ))}
      </div>
      <AddFoodInline
        key={focusAdd?.nonce || "base"}
        focusSignal={focusAdd}
        mealName={meal.name}
        hint="Adds to this day."
        allFoods={allFoods}
        customFoods={customFoods}
        onAddCustomFood={onAddCustomFood}
        onDeleteCustomFood={onDeleteCustomFood}
        onPick={addFood}
      />

      {editing && (
        <MealEdit
          meal={meal}
          meals={meals}
          hasEntry={!!entry}
          onSetPct={onSetPct}
          onToggleLock={onToggleLock}
          onDeleteThisDay={() => {
            if (entry) onDeleteEntry(entry.id);
            setEditing(false);
          }}
          onRemoveMealSlot={() => {
            if (window.confirm(`Remove ${meal.name} from your daily meals? Foods already logged under it stay on their days.`)) {
              onDeleteMeal(meal);
            }
          }}
        />
      )}
      </>)}
      </div>
    </section>
  );
}

// Ungrouped / extra entries (a snack logged on its own, a second entry for
// a meal, a meal whose slot was removed): same rows, same editing,
// delete removes the meal from this day.
function ExtraEntrySection({ entry, allFoods, foodLookup, customFoods, onAddCustomFood, onDeleteCustomFood, onSaveEntry, onDeleteEntry, onRemoveEntryItem }) {
  const [confirming, setConfirming] = useState(false);
  const addFood = (picked) => {
    const grams = Math.round(picked.servingSizeG || 100);
    const food = { id: picked.food, name: picked.name, p: picked.p, c: picked.c, f: picked.f, fi: picked.fi || 0, micros: picked.micros };
    onSaveEntry({ ...entry, items: [...entry.items, makeItem(food, grams)] });
  };
  return (
    <section style={card}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 900 }}>{entry.name}</span>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#888" }}>{macroLine(sumItems(entry.items))}</div>
        </div>
        {confirming ? (
          <>
            <button style={danger} onClick={() => onDeleteEntry(entry.id)}>Delete meal</button>
            <button style={pill} onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <button style={pill} onClick={() => setConfirming(true)}>Delete</button>
        )}
      </div>
      <div style={{ marginTop: 4 }}>
        {entry.items.map((item) => (
          <FoodRow
            key={item.id}
            item={item}
            foodLookup={foodLookup}
            onGrams={(g) => onSaveEntry({ ...entry, items: entry.items.map((i) => (i.id === item.id ? { ...i, grams: g } : i)) })}
            onRemove={() => onRemoveEntryItem(entry.id, item.id)}
          />
        ))}
      </div>
      <AddFoodInline
        mealName={entry.name}
        hint="Adds to this day."
        allFoods={allFoods}
        customFoods={customFoods}
        onAddCustomFood={onAddCustomFood}
        onDeleteCustomFood={onDeleteCustomFood}
        onPick={addFood}
      />
    </section>
  );
}

function FoodRow({ item, foodLookup, onGrams, onRemove }) {
  const t = sumItems([item]);
  const unit = itemUnitLabel(item, foodLookup);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "3px 0", borderTop: "1px solid #f5f5f5" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</div>
        <div style={{ fontSize: 10, fontWeight: 600, color: "#aaa" }}>{macroLine(t)}</div>
      </div>
      {unit && <span style={{ fontSize: 13, fontWeight: 900, whiteSpace: "nowrap" }}>{unit}</span>}
      <span aria-hidden="true" style={{ fontSize: 11, color: "#bbb" }}>✎</span>
      <GramsField key={item.grams} grams={item.grams} name={item.name} onCommit={onGrams} />
      <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
      <button
        aria-label={`Remove ${item.name} from this day`}
        title="Remove from this day"
        onClick={onRemove}
        style={{ background: "none", border: "1.5px solid #f0d9d7", borderRadius: 8, color: "#a4302a", fontSize: 14, fontWeight: 800, minWidth: 34, minHeight: 34, touchAction: "manipulation", cursor: "pointer", fontFamily: "inherit" }}
      >
        ×
      </button>
    </div>
  );
}

// Search + barcode/custom, inside the meal it adds to. Picking a food adds
// it to this day right away; its grams are edited on its row or set by
// Calculate day.
function AddFoodInline({ mealName, hint, allFoods, customFoods, onAddCustomFood, onDeleteCustomFood, onPick, focusSignal }) {
  const [round, setRound] = useState(0);
  const [customOpen, setCustomOpen] = useState(!!focusSignal?.barcode);
  const customFormRef = useRef(null);
  const focusCustomForm = () => {
    setCustomOpen(true);
    setTimeout(() => {
      customFormRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      customFormRef.current?.querySelector("input")?.focus({ preventScroll: true });
    }, 60);
  };
  const pick = (picked) => {
    onPick(picked);
    setRound((n) => n + 1); // fresh search, refocused for the next food
  };
  return (
    <div style={{ marginTop: 5 }}>
      <ExtraFoodSearch
        key={round}
        autoFocus={round > 0 || !!focusSignal}
        localList={allFoods}
        value={null}
        onChange={pick}
        onClear={() => {}}
        placeholder={`+ Add food to ${mealName}…`}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: "#bbb" }}>{hint}</span>
        <button
          onClick={() => setCustomOpen((v) => !v)}
          style={{ background: "none", border: "none", padding: "6px 0", fontSize: 11, fontWeight: 800, color: "#888", cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}
        >
          {customOpen ? "Hide barcode / custom" : "Barcode / custom food"}
        </button>
      </div>
      {customOpen && (
        <div>
          <BarcodeLookup
            mealName={mealName}
            onUseCustomFood={focusCustomForm}
            onFood={(f) => {
              onAddCustomFood(f);
              pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null });
              setCustomOpen(false);
            }}
          />
          <div ref={customFormRef} style={{ scrollMarginTop: 80 }}>
          <CustomFoodForm onAdd={(f) => {
            onAddCustomFood(f);
            pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, servingSizeG: null });
            setCustomOpen(false);
          }} />
          </div>
          {customFoods.length > 0 && (
            <div style={{ marginTop: 10, borderTop: "1px solid #f0f0f0", paddingTop: 8 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                Your custom foods
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {customFoods.map((f) => (
                  <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                    <button style={pill} onClick={() => pick({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || null })}>
                      {f.name}
                    </button>
                    <button
                      aria-label={`Delete custom food ${f.name}`}
                      onClick={() => {
                        if (window.confirm(`Delete custom food "${f.name}"? Log entries keep their numbers.`))
                          onDeleteCustomFood(f.id);
                      }}
                      style={{ background: "none", border: "none", color: "#bbb", fontSize: 15, cursor: "pointer", padding: 2, fontFamily: "inherit" }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Meal settings, unobtrusive: share of day, delete this meal from this
// day, or remove the meal slot from the daily layout. (Name and time
// edit inline in the header/rail.) Deleting a meal always means this
// day; removing the slot never touches foods already logged.
function MealEdit({ meal, meals, hasEntry, onDeleteThisDay, onRemoveMealSlot, onSetPct, onToggleLock }) {
  return (
    <div style={{ marginTop: 10, borderTop: "1px solid #f0f0f0", paddingTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", lineHeight: 1.5 }}>
        Tap the meal name to rename it, or its time to change it — changing a time re-sorts meals by time.
        Drag the ⠿ handle (or use ↑ ↓) for a manual order; it holds until a time changes.
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <PctField key={meal.pctOfDay} value={meal.pctOfDay} name={meal.name} onCommit={(v) => onSetPct(meal.id, v)} />
        <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>% day</span>
        <button style={meal.locked ? dark : pill} aria-pressed={!!meal.locked} onClick={() => onToggleLock(meal.id)}>
          {meal.locked ? "Locked" : "Auto"}
        </button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {hasEntry && (
          <button style={danger} onClick={onDeleteThisDay}>Delete {meal.name} from this day</button>
        )}
        {meals.length > 1 && (
          <button style={pill} onClick={onRemoveMealSlot}>Remove {meal.name} from daily meals</button>
        )}
      </div>
    </div>
  );
}

function PctField({ value, name, onCommit }) {
  const [v, setV] = useState(String(value));
  return (
    <input type="number" inputMode="numeric" min="0" max="100" value={v} aria-label={`${name} percent of day`}
      onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)}
      onBlur={() => { const n = Math.round(Number(v)); if (v.trim() && Number.isFinite(n) && n !== Number(value)) onCommit(n); setV(String(value)); }}
      onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
      style={{ ...gramsInput, width: 64 }} />
  );
}

// Macros per 100g off the label; stored per gram like every other food.
function CustomFoodForm({ onAdd }) {
  const [v, setV] = useState({ name: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  const valid =
    v.name.trim() &&
    [v.p, v.c, v.f].every((x) => x !== "" && Number(x) >= 0 && Number(x) <= 100) &&
    (v.fi === "" || (Number(v.fi) >= 0 && Number(v.fi) <= 100));
  const field = (name, key) => (
    <div style={{ flex: 1, minWidth: 56 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{name}/100g</div>
      <input type="number" inputMode="decimal" min="0" value={v[key]} onChange={set(key)} aria-label={`${name} per 100 grams`} style={{ ...gramsInput, width: "100%" }} />
    </div>
  );
  return (
    <div style={{ borderTop: "1px solid #f0f0f0", marginTop: 10, paddingTop: 10 }}>
      <input type="text" value={v.name} onChange={set("name")} placeholder="Food name" aria-label="Custom food name"
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", marginBottom: 8, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
        {field("Protein", "p")}
        {field("Carbs", "c")}
        {field("Fat", "f")}
        {field("Fiber", "fi")}
        <button
          disabled={!valid}
          style={{ ...dark, opacity: valid ? 1 : 0.3 }}
          onClick={() =>
            onAdd({
              id: newId("custom"),
              name: v.name.trim(),
              p: Number(v.p) / 100, c: Number(v.c) / 100, f: Number(v.f) / 100, fi: (Number(v.fi) || 0) / 100,
            })
          }
        >
          Save
        </button>
      </div>
    </div>
  );
}

// Saves when you leave the field, not on every keystroke.
function GramsField({ grams, name, onCommit }) {
  const [v, setV] = useState(String(grams));
  const commit = () => {
    const n = Number(v);
    if (v.trim() === "" || !(n >= 0)) setV(String(grams));
    else if (n !== grams) onCommit(Math.round(n * 10) / 10);
  };
  return (
    <input type="number" inputMode="decimal" min="0" value={v} aria-label={`Grams of ${name}`} style={gramsInput}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} />
  );
}

// Solver suggestion collapsed to one line; tap to expand the detail.
function SuggestionNote({ text }) {
  const [open, setOpen] = useState(false);
  const first = String(text).split(/(?<=[.!?])\s+/)[0] || text;
  const long = text.length > first.length + 4;
  return (
    <button type="button" aria-expanded={open} onClick={() => long && setOpen((v) => !v)}
      style={{ display: "block", width: "100%", textAlign: "left", background: "#fffbeb", border: "none", borderRadius: 10, padding: "8px 12px", fontSize: 12, fontWeight: 700, color: "#555", lineHeight: 1.45, marginTop: 8, cursor: long ? "pointer" : "default", fontFamily: "inherit", whiteSpace: open ? "normal" : "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      {open ? text : first}{long ? (open ? "  ▾" : "  … more ▸") : ""}
    </button>
  );
}
