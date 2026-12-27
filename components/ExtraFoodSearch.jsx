"use client";

import { useEffect, useRef, useState } from "react";
import { curatedMatchForName, dedupeFoods, foodSizesLabel, matchesQuery, rankFoods } from "@/lib/foods";
import { formatUnitAmount } from "@/lib/units";

const inputStyle = {
  width: "100%",
  border: "1.5px solid #e8e8e8",
  borderRadius: 10,
  padding: "10px 12px",
  fontSize: 16,
  fontWeight: 700,
  color: "#0a0a0a",
  outline: "none",
  background: "#fff",
};

const MAX_LOCAL = 15;
const DEBOUNCE_MS = 250;

// Extras search both the app's own small curated food list (instant, same
// as the primary protein/carb/fat pickers) and the ~1M-food USDA branded
// database (debounced server search) -- the two pools this app draws
// from: hand-picked whole foods for the solver's primary slots, and real
// store-bought packaged foods for anything logged as a fixed-quantity
// extra. Picking a remote result hands back the *whole* food object
// (name/p/c/f/servingSizeG) rather than an id, since branded foods aren't
// in the local foodLookup table the solver otherwise relies on.
export default function ExtraFoodSearch({ localList, value, onChange, onClear, placeholder, autoFocus = false, onQueryChange, onBarcode, footer, suppressResults = false }) {
  const selectedLocal = localList.find((f) => f.id === value?.food || f.id === value) || null;
  const [query, setQuery] = useState(selectedLocal ? selectedLocal.name : value?.name || "");
  const [open, setOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const resultsRef = useRef(null);
  // Results always start at the top as you type/delete -- never leave
  // the list scrolled to the bottom from a previous query.
  useEffect(() => { if (resultsRef.current) resultsRef.current.scrollTop = 0; }, [query]);
  useEffect(() => { if (autoFocus) { setOpen(true); const t = setTimeout(() => inputRef.current?.focus({ preventScroll: false }), 80); return () => clearTimeout(t); } }, [autoFocus]);
  const debounceRef = useRef(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        // Unpicked typed text shouldn't linger over the actual selection.
        setQuery(selectedLocal ? selectedLocal.name : value?.name || "");
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open, selectedLocal, value]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    const q = query.trim();
    if (q.length < 2) {
      reqIdRef.current++; // drop any in-flight results
      return;
    }
    debounceRef.current = setTimeout(async () => {
      const myReqId = ++reqIdRef.current;
      setSearching(true);
      try {
        const res = await fetch(`/api/food-search?q=${encodeURIComponent(q)}`);
        const data = await res.json().catch(() => ({}));
        if (myReqId === reqIdRef.current) {
          setRemoteResults(data.results || []);
          setSearchError(!res.ok);
        }
      } catch (e) {
        console.error("food search:", e);
        if (myReqId === reqIdRef.current) setSearchError(true);
      } finally {
        if (myReqId === reqIdRef.current) setSearching(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const q = query.trim().toLowerCase();
  // Dedupe by normalized name across local + branded results (curated and
  // USDA both carry e.g. "Strawberries, raw"); local/curated wins.
  const seen = new Set();
  const dedupe = (list) =>
    list.filter((f) => {
      const key = String(f.name || "").trim().toLowerCase();
      if (seen.has(f.id) || seen.has(key)) return false;
      seen.add(f.id); seen.add(key);
      return true;
    });
  // Rank both pools: generic queries ("tomato") surface the fresh
  // curated staple first locally, and fresh/plain branded rows ahead of
  // canned/sauce/paste/juice ones remotely (unless the query asks for
  // those). Local/curated section already renders before branded.
  const localMatches = q ? dedupe(rankFoods(localList.filter((f) => matchesQuery(f.name, q)), q)).slice(0, MAX_LOCAL) : [];

  const remoteMatches = q.length < 2 ? [] : dedupe(dedupeFoods(rankFoods(remoteResults, q))).slice(0, 8);

  const pickLocal = (food) => {
    // Carries its own macros too, so it fully replaces a branded pick's values.
    onChange({ food: food.id, name: food.name, p: food.p, c: food.c, f: food.f, fi: food.fi || 0, micros: food.micros || null, servingSizeG: food.serving || null, servingLabel: food.unit ? `1 ${food.unit} · ${food.serving}g` : null, unit: food.unit || null, unitStep: food.unitStep ?? null, sizes: food.sizes || null });
    setQuery(food.name);
    setOpen(false);
  };

  const pickRemote = (food) => {
    // The branded database carries no fiber column, so a remote
    // high-fiber tortilla would log 0 fiber; borrow the curated
    // counterpart's fiber density when the label name clearly matches.
    const borrowed = !(Number(food.fi) > 0) ? curatedMatchForName(food.name, localList) : null;
    onChange({
      food: food.id,
      name: food.name,
      p: food.p,
      c: food.c,
      f: food.f,
      fi: food.fi || borrowed?.fi || 0,
      servingSizeG: food.servingSizeG ?? null,
      servingLabel: food.servingLabel ?? null,
    });
    setQuery(food.name);
    setOpen(false);
  };

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <input
        ref={inputRef}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={query}
        placeholder={placeholder ?? "Search foods, including branded…"}
        onFocus={(e) => { setOpen(true); setTimeout(() => e.target.scrollIntoView({ block: "start", behavior: "smooth" }), 250); }}
        onChange={(e) => {
          // Preserve the raw typed text exactly, spaces included.
          setQuery(e.target.value);
          onQueryChange?.(e.target.value);
          // Typed text no longer matches the picked food -- clear it once,
          // not per keystroke: parent updates mid-typing can drop chars.
          if (value?.food || value?.name) onClear?.();
          setOpen(true);
        }}
        style={{ ...inputStyle, scrollMarginTop: 80, paddingRight: onBarcode ? 52 : 12, boxSizing: "border-box" }}
      />
      {onBarcode && (
        <button type="button" aria-label="Scan barcode" title="Scan barcode"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onBarcode}
          style={{ position: "absolute", right: 5, top: 5, width: 40, height: 34, borderRadius: 8, border: "none", background: "#0a0a0a", color: "#fff", fontSize: 16, cursor: "pointer", fontFamily: "inherit", touchAction: "manipulation" }}>
          ▦
        </button>
      )}
      {open && !suppressResults && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            marginTop: 4,
            background: "#fff",
            border: "1.5px solid #e8e8e8",
            borderRadius: 10,
            maxHeight: "min(340px, 48dvh)",
            overflowY: "auto",
            zIndex: 20,
            boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
          }}
        >
          {localMatches.length === 0 && remoteMatches.length === 0 && (
            <div style={{ padding: "10px 12px", fontSize: 13, fontWeight: 600, color: "#bbb" }}>
              {searching
                ? "Searching…"
                : searchError
                  ? "Branded search unavailable — whole foods above still work"
                  : q
                    ? "No matches"
                    : "Type to search"}
            </div>
          )}

          {localMatches.length > 0 && (
            <>
              <div style={{ padding: "7px 12px 4px", fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Whole foods
              </div>
              {localMatches.map((f) => (
                <div key={f.id} onMouseDown={() => pickLocal(f)} style={resultRowStyle}>
                  <div>{f.name}{formatUnitAmount(f, f.serving) ? <span style={{ color: "#888", fontWeight: 700 }}> · {formatUnitAmount(f, f.serving)}{f.serving ? ` · ${f.serving}g` : ""}</span> : null}</div>
                  {foodSizesLabel(f) && (
                    <div style={{ fontSize: 11, color: "#bbb", fontWeight: 600, marginTop: 2 }}>
                      {foodSizesLabel(f)}
                    </div>
                  )}
                </div>
              ))}
            </>
          )}

          {remoteMatches.length > 0 && (
            <>
              <div style={{ padding: "7px 12px 4px", fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Branded &amp; packaged
              </div>
              {remoteMatches.map((f) => (
                <div key={f.id} onMouseDown={() => pickRemote(f)} style={resultRowStyle}>
                  <div>{f.name}</div>
                  {f.servingLabel && (
                    <div style={{ fontSize: 11, color: "#bbb", fontWeight: 600, marginTop: 2 }}>
                      {f.servingLabel}
                      {f.servingSizeG ? ` · ${Math.round(f.kcal * f.servingSizeG)} cal/serving` : ""}
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
          {footer && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "8px 12px", borderTop: "1px solid #f0f0f0", background: "#fafafa" }}>
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const resultRowStyle = {
  padding: "9px 12px",
  fontSize: 13,
  fontWeight: 600,
  color: "#0a0a0a",
  cursor: "pointer",
  borderBottom: "1px solid #f5f5f5",
};
