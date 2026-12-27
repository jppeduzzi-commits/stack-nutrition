"use client";

// Add-food sheet, opened from a timeline hour, a meal, or the bottom
// search bar. Tabs: Search / Scan / Quick Add / Library. Search leads
// with Picks for this meal/time and Latest foods (remembered servings),
// then history matches, common whole foods, and branded results.
// Tapping + stages foods on a plate with a running total; "Log foods"
// commits them all to the meal at once. Tapping a food name opens its
// detail: macros, impact on today's targets, unit + quantity.
import { useEffect, useRef, useState } from "react";
import { curatedMatchForName, dedupeFoods, matchesQuery, rankFoods } from "@/lib/foods";
import { makeItem, sumItems } from "@/lib/log";
import { candidateKcal, historyMatches, latestFoods, picksForMeal } from "@/lib/picks";
import BarcodeLookup from "./BarcodeLookup";
import { formatUnitAmount } from "@/lib/units";

const r = Math.round;
const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "6px 12px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", fontFamily: "inherit", flexShrink: 0 };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };
const sectionLabel = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase", margin: "14px 0 4px" };

export default function AddFoodSheet({
  mealName, mealId, hour, days, meals, allFoods, customFoods, savedMeals,
  targets, dayTotals, initialTab = "search", onClose, onCommit, onAddCustomFood, onDeleteRecipe,
}) {
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [plate, setPlate] = useState([]); // [{ candidate, grams }]
  const [detail, setDetail] = useState(null); // candidate being inspected
  const [remote, setRemote] = useState([]);
  const [searching, setSearching] = useState(false);
  const reqRef = useRef(0);
  const resultsRef = useRef(null);
  const [justStaged, setJustStaged] = useState(null);
  useEffect(() => { if (resultsRef.current) resultsRef.current.scrollTop = 0; }, [query, tab]);
  useEffect(() => { if (!justStaged) return; const t = setTimeout(() => setJustStaged(null), 1400); return () => clearTimeout(t); }, [justStaged]);

  const q = query.trim().toLowerCase();
  useEffect(() => {
    if (q.length < 2) { reqRef.current++; return; }
    const t = setTimeout(async () => {
      const id = ++reqRef.current;
      setSearching(true);
      try {
        const res = await fetch(`/api/food-search?q=${encodeURIComponent(q)}`);
        const data = await res.json().catch(() => ({}));
        if (id === reqRef.current) setRemote(data.results || []);
      } catch { if (id === reqRef.current) setRemote([]); }
      finally { if (id === reqRef.current) setSearching(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const picks = picksForMeal(days, meals, { mealId, hour });
  const latest = latestFoods(days).filter((c) => !picks.some((p) => p.food === c.food));
  const hist = q ? historyMatches(days, q) : [];
  const seen = new Set(hist.map((c) => String(c.food).toLowerCase()));
  const common = q
    ? dedupeFoods(rankFoods(allFoods.filter((f) => matchesQuery(f.name, q) && !seen.has(String(f.id).toLowerCase())), q)).slice(0, 12)
        .map((f) => ({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros || null, servingSizeG: f.serving || 100, unit: f.unit || null, sizes: f.sizes || null }))
    : [];
  common.forEach((c) => seen.add(String(c.name).toLowerCase()));
  const branded = q.length < 2 ? [] : dedupeFoods(rankFoods(remote, q))
    .filter((f) => !seen.has(String(f.name).toLowerCase()))
    .slice(0, 8)
    .map((f) => {
      const borrowed = !(Number(f.fi) > 0) ? curatedMatchForName(f.name, allFoods) : null;
      return { food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || borrowed?.fi || 0, servingSizeG: f.servingSizeG || 100, servingLabel: f.servingLabel || null };
    });

  const plateTotals = sumItems(plate.map(({ candidate, grams }) => ({ ...candidate, grams })));
  const dayKcal = Math.round(dayTotals?.kcal || 0);
  const targetKcal = Math.round(targets?.calories || 0);

  const stage = (candidate, grams = candidate.servingSizeG || 100) => {
    setPlate((prev) => [...prev, { candidate, grams: Math.round(grams) }]);
    setJustStaged(candidate.food); // visible ✓ feedback on the row tapped
  };
  const stagedCount = (food) => plate.filter((p) => p.candidate.food === food).length;
  const unstage = (idx) => setPlate((prev) => prev.filter((_, i) => i !== idx));
  const setPlateGrams = (idx, grams) =>
    setPlate((prev) => prev.map((p, i) => (i === idx ? { ...p, grams: Math.max(0, Math.round(grams) || 0) } : p)));

  const commit = () => {
    if (!plate.length) return;
    onCommit(plate.map(({ candidate, grams }) =>
      makeItem({ id: candidate.food, name: candidate.name, p: candidate.p, c: candidate.c, f: candidate.f, fi: candidate.fi || 0, micros: candidate.micros }, grams)));
    onClose();
  };

  const tabs = [["search", "Search"], ["scan", "Scan"], ["quick", "Quick Add"], ["library", "Library"]];
  return (
    <div role="dialog" aria-modal="true" aria-label={`Add food to ${mealName}`} onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 70, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: "20px 20px 0 0", padding: "16px 16px calc(12px + env(safe-area-inset-bottom))", width: "100%", maxWidth: 720, height: "92dvh", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 900 }}>Add to {mealName}</div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#888" }}>Tap + to add foods to the plate below, then log them together.</div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}
            style={{ background: "none", border: "none", color: "#888", fontSize: 22, cursor: "pointer", padding: "0 4px", fontFamily: "inherit" }}>×</button>
        </div>

        <div style={{ display: "flex", gap: 6, marginTop: 12, overflowX: "auto", paddingBottom: 2 }}>
          {tabs.map(([key, lbl]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} style={tab === key ? dark : pill}>{lbl}</button>
          ))}
        </div>

        <div ref={resultsRef} style={{ flex: 1, overflowY: "auto", minHeight: 0, paddingBottom: 8 }}>
        {detail ? (
          <FoodDetail candidate={detail} targets={targets} dayTotals={dayTotals}
            onBack={() => setDetail(null)}
            onStage={(grams) => { stage(detail, grams); setDetail(null); }} />
        ) : tab === "scan" ? (
          <div style={{ marginTop: 12 }}>
            <BarcodeLookup mealName={mealName}
              onUseCustomFood={() => setTab("library")}
              onFood={(f) => {
                onAddCustomFood(f);
                stage({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || 100 });
                setTab("search");
              }} />
          </div>
        ) : tab === "quick" ? (
          <QuickAdd onStage={(item) => { setPlate((prev) => [...prev, { candidate: item, grams: 1 }]); setTab("search"); }} />
        ) : tab === "library" ? (
          <Library customFoods={customFoods} savedMeals={savedMeals} onDeleteRecipe={onDeleteRecipe}
            onStageFood={(c) => stage(c)}
            onStageRecipe={(recipe) => setPlate((prev) => [...prev, ...recipe.items.map((i) => ({ candidate: { food: i.foodId, name: i.name, p: i.p, c: i.c, f: i.f, fi: i.fi || 0, micros: i.micros, servingSizeG: i.grams }, grams: i.grams }))])} />
        ) : (
          <>
            <input type="text" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search foods…" aria-label="Search foods"
              style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 12, padding: "11px 12px", fontSize: 16, fontWeight: 700, outline: "none", background: "#fafafa", marginTop: 10, boxSizing: "border-box", fontFamily: "inherit" }} />
            {!q && picks.length > 0 && (
              <>
                <div style={sectionLabel}>Picks for {mealName}</div>
                {picks.map((c) => <CandidateRow key={`pick-${c.food}`} c={c} onStage={() => stage(c)} onDetail={() => setDetail(c)} staged={stagedCount(c.food)} justStaged={justStaged === c.food} />)}
              </>
            )}
            {!q && latest.length > 0 && (
              <>
                <div style={sectionLabel}>Latest</div>
                {latest.slice(0, 12).map((c) => <CandidateRow key={`latest-${c.food}`} c={c} onStage={() => stage(c)} onDetail={() => setDetail(c)} staged={stagedCount(c.food)} justStaged={justStaged === c.food} />)}
              </>
            )}
            {!q && !picks.length && !latest.length && (
              <div style={{ fontSize: 13, fontWeight: 600, color: "#888", lineHeight: 1.6, padding: "16px 2px" }}>
                Foods you log will show up here as picks for this meal, with the servings you actually use. Search to add your first one.
              </div>
            )}
            {q && hist.length > 0 && (
              <>
                <div style={sectionLabel}>From your history</div>
                {hist.map((c) => <CandidateRow key={`hist-${c.food}`} c={c} onStage={() => stage(c)} onDetail={() => setDetail(c)} staged={stagedCount(c.food)} justStaged={justStaged === c.food} />)}
              </>
            )}
            {q && common.length > 0 && (
              <>
                <div style={sectionLabel}>Common foods</div>
                {common.map((c) => <CandidateRow key={`common-${c.food}`} c={c} onStage={() => stage(c)} onDetail={() => setDetail(c)} staged={stagedCount(c.food)} justStaged={justStaged === c.food} />)}
              </>
            )}
            {q && branded.length > 0 && (
              <>
                <div style={sectionLabel}>Branded &amp; packaged</div>
                {branded.map((c) => <CandidateRow key={`brand-${c.food}`} c={c} onStage={() => stage(c)} onDetail={() => setDetail(c)} staged={stagedCount(c.food)} justStaged={justStaged === c.food} />)}
              </>
            )}
            {q && !hist.length && !common.length && !branded.length && (
              <div style={{ fontSize: 13, fontWeight: 600, color: "#bbb", padding: "16px 2px" }}>
                {searching ? "Searching…" : "No matches. Try Scan or Library → custom food."}
              </div>
            )}
          </>
        )}
        </div>

        {plate.length > 0 && (
          <div style={{ flexShrink: 0, borderTop: "2px solid #f0f0f0", paddingTop: 10, background: "#fff", maxHeight: "42dvh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 900 }}>Plate · {plate.length} food{plate.length === 1 ? "" : "s"}</span>
              <span style={{ fontSize: 12, fontWeight: 900, background: "#0a0a0a", color: "#fff", borderRadius: 999, padding: "5px 12px" }}>
                {r(plateTotals.kcal)} cal{targetKcal ? ` · day ${dayKcal + r(plateTotals.kcal)} / ${targetKcal.toLocaleString()}` : ""}
              </span>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 3 }}>
              {r(plateTotals.p)}P {r(plateTotals.c)}C {r(plateTotals.f)}F{r(plateTotals.fi) ? ` ${r(plateTotals.fi)} fiber` : ""}
            </div>
            {plate.map(({ candidate, grams }, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 0", borderTop: "1px solid #f5f5f5" }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{candidate.name}{formatUnitAmount(candidate, grams) ? <span style={{ fontWeight: 900 }}> · {formatUnitAmount(candidate, grams)}</span> : null}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>{candidateKcal(candidate, grams)} cal</span>
                <input type="number" inputMode="decimal" min="0" value={grams} aria-label={`Grams of ${candidate.name}`}
                  onChange={(e) => setPlateGrams(idx, Number(e.target.value))}
                  style={{ width: 64, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "5px 7px", fontSize: 16, fontWeight: 700, textAlign: "right", outline: "none", fontFamily: "inherit" }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
                <button type="button" aria-label={`Remove ${candidate.name} from plate`} onClick={() => unstage(idx)}
                  style={{ background: "none", border: "1.5px solid #f0d9d7", borderRadius: 8, color: "#a4302a", fontSize: 14, fontWeight: 800, minWidth: 34, minHeight: 34, cursor: "pointer", fontFamily: "inherit" }}>×</button>
              </div>
            ))}
            <button type="button" onClick={commit}
              style={{ width: "100%", marginTop: 12, background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12, padding: "13px 16px", fontSize: 15, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 48 }}>
              Log {plate.length} food{plate.length === 1 ? "" : "s"} to {mealName}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CandidateRow({ c, onStage, onDetail, staged = 0, justStaged = false }) {
  const grams = Math.round(c.servingSizeG || 100);
  const t = sumItems([{ ...c, grams }]);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: "1px solid #f5f5f5" }}>
      <button type="button" onClick={onDetail} aria-label={`Details for ${c.name}`}
        style={{ flex: 1, minWidth: 0, background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "#0a0a0a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</span>
        <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#999", marginTop: 1 }}>
          {formatUnitAmount(c, grams) ? `${formatUnitAmount(c, grams)} · ${grams}g` : `${grams}g`} · {r(t.kcal)} cal · {r(t.p)}P {r(t.c)}C {r(t.f)}F
          {c.times > 1 ? ` · logged ${c.times}×` : ""}
        </span>
      </button>
      <button type="button" onClick={onStage} aria-label={`Add ${c.name} to plate`}
        style={{ minWidth: 38, height: 38, padding: staged ? "0 10px" : 0, borderRadius: 999, border: "none", background: justStaged ? "#10B981" : "#0a0a0a", color: "#fff", fontSize: staged ? 13 : 20, fontWeight: 900, lineHeight: 1, cursor: "pointer", fontFamily: "inherit", flexShrink: 0, touchAction: "manipulation" }}>
        {justStaged ? "✓ Added" : staged ? `+ · ${staged}` : "+"}
      </button>
    </div>
  );
}

const UNITS = [["g", 1], ["oz", 28.3495], ["lb", 453.592]];

function FoodDetail({ candidate, targets, dayTotals, onBack, onStage }) {
  const serving = Math.round(candidate.servingSizeG || 100);
  const [unit, setUnit] = useState("g");
  const [qty, setQty] = useState(String(serving));
  const unitOptions = candidate.unit && serving > 0
    ? [[candidate.unit, serving], ...UNITS]
    : UNITS;
  const gramsPer = unitOptions.find(([u]) => u === unit)?.[1] || 1;
  const grams = Math.max(0, (Number(qty) || 0) * gramsPer);
  const t = sumItems([{ ...candidate, grams }]);
  const impact = [
    ["Calories", t.kcal, targets?.calories, dayTotals?.kcal],
    ["Protein", t.p, targets?.proteinG, dayTotals?.p],
    ["Carbs", t.c, targets?.carbG, dayTotals?.c],
    ["Fat", t.f, targets?.fatG, dayTotals?.f],
    ["Fiber", t.fi, targets?.fiberG, dayTotals?.fi],
  ];
  const pickUnit = (u, per) => {
    setQty(String(Math.round((grams / per) * 100) / 100));
    setUnit(u);
  };
  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" onClick={onBack} style={{ ...pill, marginBottom: 10 }}>‹ Back to results</button>
      <div style={{ fontSize: 18, fontWeight: 900 }}>{candidate.name}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 2 }}>
        {r(t.kcal)} cal · {r(t.p)}P {r(t.c)}C {r(t.f)}F{r(t.fi) ? ` · ${r(t.fi)}g fiber` : ""} at {r(grams)}g
      </div>
      <div style={sectionLabel}>Impact on today&rsquo;s targets</div>
      {impact.map(([name, val, goal, eaten]) => {
        const pct = goal > 0 ? Math.round((val / goal) * 100) : null;
        const after = goal > 0 ? Math.min(100, (((eaten || 0) + val) / goal) * 100) : 0;
        return (
          <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
            <span style={{ width: 64, fontSize: 12, fontWeight: 800 }}>{name}</span>
            <span aria-hidden="true" style={{ flex: 1, height: 7, background: "#f0f0f0", borderRadius: 999, overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", width: `${after}%`, background: "#0a0a0a" }} />
            </span>
            <span style={{ width: 92, textAlign: "right", fontSize: 12, fontWeight: 800, color: "#555" }}>
              {pct === null ? "no target" : `+${pct}% of target`}
            </span>
          </div>
        );
      })}
      <div style={sectionLabel}>Quantity</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input type="number" inputMode="decimal" min="0" value={qty} aria-label="Quantity"
          onChange={(e) => setQty(e.target.value)} onFocus={(e) => e.target.select()}
          style={{ width: 96, border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "9px 10px", fontSize: 16, fontWeight: 800, textAlign: "right", outline: "none", fontFamily: "inherit" }} />
        {unitOptions.map(([u, per]) => (
          <button key={u} type="button" aria-pressed={unit === u} onClick={() => pickUnit(u, per)} style={unit === u ? dark : pill}>{u}</button>
        ))}
        <span style={{ fontSize: 12, fontWeight: 700, color: "#888" }}>= {r(grams)}g</span>
      </div>
      <button type="button" disabled={grams <= 0} onClick={() => onStage(grams)}
        style={{ width: "100%", marginTop: 14, background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12, padding: "13px 16px", fontSize: 15, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", minHeight: 48, opacity: grams > 0 ? 1 : 0.3 }}>
        Add to plate · {r(t.kcal)} cal
      </button>
    </div>
  );
}

function QuickAdd({ onStage }) {
  const [v, setV] = useState({ name: "", kcal: "", p: "", c: "", f: "", fi: "" });
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  const num = (k) => Math.max(0, Number(v[k]) || 0);
  const valid = num("kcal") > 0 || num("p") + num("c") + num("f") > 0;
  const field = (lbl, k) => (
    <div style={{ flex: 1, minWidth: 62 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#888", marginBottom: 3 }}>{lbl}</div>
      <input type="number" inputMode="decimal" min="0" value={v[k]} onChange={set(k)} aria-label={`Quick add ${lbl}`}
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "7px", fontSize: 16, fontWeight: 700, textAlign: "right", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
    </div>
  );
  return (
    <div style={{ marginTop: 12 }}>
      <input type="text" value={v.name} onChange={set("name")} placeholder="Quick add (optional name)" aria-label="Quick add name"
        style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "10px 12px", fontSize: 16, fontWeight: 700, outline: "none", marginBottom: 8, fontFamily: "inherit", boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", flexWrap: "wrap" }}>
        {field("Calories", "kcal")}{field("Protein g", "p")}{field("Carbs g", "c")}{field("Fat g", "f")}{field("Fiber g", "fi")}
      </div>
      <button type="button" disabled={!valid}
        onClick={() => onStage({ food: "quick-add", name: v.name.trim() || "Quick add", p: num("p"), c: num("c") || (num("p") || num("f") ? 0 : num("kcal") / 4), f: num("f"), fi: num("fi"), servingSizeG: 1 })}
        style={{ width: "100%", marginTop: 12, background: "#0a0a0a", color: "#fff", border: "none", borderRadius: 12, padding: "12px 16px", fontSize: 14, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", opacity: valid ? 1 : 0.3 }}>
        Add to plate
      </button>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 6 }}>Bare numbers for restaurant or untracked food.</div>
    </div>
  );
}

function Library({ customFoods, savedMeals, onStageFood, onStageRecipe, onDeleteRecipe }) {
  return (
    <div style={{ marginTop: 4 }}>
      <div style={sectionLabel}>Your recipes</div>
      {savedMeals.length === 0 ? (
        <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 }}>No saved recipes yet. Save a meal as a recipe from the Food Log toolbar.</div>
      ) : savedMeals.map((recipe) => (
        <div key={recipe.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: "1px solid #f5f5f5" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{recipe.name}</span>
            <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#999" }}>
              {recipe.items.length} foods · {r(sumItems(recipe.items).kcal)} cal
            </span>
          </span>
          <button type="button" aria-label={`Delete recipe ${recipe.name}`}
            onClick={() => { if (window.confirm(`Delete recipe "${recipe.name}"?`)) onDeleteRecipe(recipe.id); }}
            style={{ background: "none", border: "none", color: "#bbb", fontSize: 16, cursor: "pointer", padding: 4, fontFamily: "inherit" }}>×</button>
          <button type="button" onClick={() => onStageRecipe(recipe)} aria-label={`Add recipe ${recipe.name} to plate`}
            style={{ width: 38, height: 38, borderRadius: 999, border: "none", background: "#0a0a0a", color: "#fff", fontSize: 20, fontWeight: 800, lineHeight: 1, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>+</button>
        </div>
      ))}
      <div style={sectionLabel}>Your custom foods</div>
      {customFoods.length === 0 ? (
        <div style={{ fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 }}>Barcode scans and custom foods land here.</div>
      ) : customFoods.map((f) => (
        <CandidateRow key={f.id}
          c={{ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || 100, unit: f.unit || null }}
          onStage={() => onStageFood({ food: f.id, name: f.name, p: f.p, c: f.c, f: f.f, fi: f.fi || 0, micros: f.micros, servingSizeG: f.serving || 100, unit: f.unit || null })}
          onDetail={() => {}} />
      ))}
    </div>
  );
}

