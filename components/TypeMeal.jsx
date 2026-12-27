"use client";

import { useMemo, useState } from "react";
import { parseTypedMeal, typedItemMacros } from "@/lib/typeMeal";
import { formatUnitAmount } from "@/lib/units";

const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "5px 10px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", fontFamily: "inherit" };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };
const r = Math.round;
const line = (t) => `${r(t.kcal)} cal · ${r(t.p)}P ${r(t.c)}C ${r(t.f)}F${t.fi > 0.5 ? ` ${r(t.fi)} fiber` : ""}`;

// "Type a meal": one line in ("2 McDoubles, large fries, medium
// milkshake"), preview with estimated macros, edit quantities, confirm.
// Estimates are labeled estimated -- restaurant portions vary.
export default function TypeMeal({ mealName, allFoods, onAdd, text: textProp }) {
  const [ownText, setText] = useState("");
  const text = textProp ?? ownText;
  const [editState, setEditState] = useState({ text: null, edits: {} });
  const edits = editState.text === text ? editState.edits : {};
  const setEdits = (fn) => setEditState((prev) => ({ text, edits: typeof fn === "function" ? fn(prev.text === text ? prev.edits : {}) : fn }));
  const parsed = useMemo(() => parseTypedMeal(text, allFoods), [text, allFoods]);
  const rows = parsed.items
    .map((item, i) => ({ ...item, grams: edits[i] === "removed" ? 0 : edits[i] ?? item.grams, removed: edits[i] === "removed", index: i }))
    .filter((row) => !row.removed && row.grams > 0);
  const totals = rows.reduce((acc, row) => {
    const m = typedItemMacros(row);
    return { kcal: acc.kcal + m.kcal, p: acc.p + m.p, c: acc.c + m.c, f: acc.f + m.f, fi: acc.fi + m.fi };
  }, { kcal: 0, p: 0, c: 0, f: 0, fi: 0 });

  const setGrams = (i, grams) => setEdits((prev) => ({ ...prev, [i]: Math.max(0, Math.round(Number(grams) || 0)) }));
  const step = (row, dir) => {
    const unit = row.food.serving || 25;
    setGrams(row.index, Math.max(unit / 2, row.grams + dir * unit));
  };

  return (
    <div style={{ marginTop: 10 }}>
      {textProp == null && (<>
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setEdits({}); }}
        rows={2}
        aria-label={`Type a meal for ${mealName}`}
        placeholder={"Type it like you'd say it:\n2 McDoubles, large fries, medium milkshake"}
        style={{ width: "100%", boxSizing: "border-box", border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "9px 10px", fontSize: 16, fontWeight: 600, background: "#fff", outline: "none", fontFamily: "inherit", resize: "vertical" }}
      />
      <div style={{ fontSize: 11, fontWeight: 600, color: "#999", marginTop: 4 }}>
        Separate foods with commas. Quantities and sizes work: &ldquo;Chipotle bowl: white rice, black beans, barbacoa, cheese&rdquo; or &ldquo;boiled eggs, cantaloupe, strawberries&rdquo;.
      </div>
      </>)}
      {parsed.items.length > 0 && (
        <div style={{ marginTop: 8, borderTop: "1px solid #f0f0f0" }}>
          {rows.map((row) => {
            const unit = formatUnitAmount(row.food, row.grams);
            return (
              <div key={row.index} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 0", borderBottom: "1px solid #f5f5f5" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {row.food.name} <span style={{ fontSize: 9, fontWeight: 900, color: "#B45309", background: "#FEF3C7", borderRadius: 999, padding: "1px 6px", verticalAlign: 1 }}>EST.</span>
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: "#aaa" }}>{line(typedItemMacros(row))}{unit ? ` · ${unit}` : ""}</div>
                </div>
                <button type="button" aria-label={`Less ${row.food.name}`} onClick={() => step(row, -1)} style={{ ...pill, minWidth: 34, minHeight: 34, padding: 0 }}>−</button>
                <input
                  type="number" inputMode="numeric" min="0" value={row.grams}
                  aria-label={`${row.food.name} grams`}
                  onChange={(e) => setGrams(row.index, e.target.value)}
                  style={{ width: 56, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "5px 7px", fontSize: 16, fontWeight: 700, textAlign: "right", fontFamily: "inherit", outline: "none" }}
                />
                <span style={{ fontSize: 11, fontWeight: 700, color: "#888" }}>g</span>
                <button type="button" aria-label={`More ${row.food.name}`} onClick={() => step(row, 1)} style={{ ...pill, minWidth: 34, minHeight: 34, padding: 0 }}>+</button>
                <button type="button" aria-label={`Remove ${row.food.name}`} onClick={() => setEdits((prev) => ({ ...prev, [row.index]: "removed" }))}
                  style={{ background: "none", border: "1.5px solid #f0d9d7", borderRadius: 8, color: "#a4302a", fontSize: 14, fontWeight: 800, minWidth: 34, minHeight: 34, cursor: "pointer", fontFamily: "inherit" }}>×</button>
              </div>
            );
          })}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, fontWeight: 900 }}>Estimated total: {line(totals)}</div>
            <button
              type="button"
              disabled={!rows.length}
              style={{ ...dark, padding: "9px 14px", fontSize: 13, minHeight: 40, opacity: rows.length ? 1 : 0.3 }}
              onClick={() => { onAdd(rows.map((row) => ({ food: row.food, grams: row.grams }))); setText(""); setEdits({}); }}
            >
              Add {rows.length} food{rows.length === 1 ? "" : "s"} to {mealName}
            </button>
          </div>
        </div>
      )}
      {parsed.unmatched.length > 0 && (
        <div style={{ fontSize: 11, fontWeight: 700, color: "#B45309", marginTop: 6 }}>
          Couldn&rsquo;t match: {parsed.unmatched.join(", ")} — add {parsed.unmatched.length === 1 ? "it" : "those"} with search instead.
        </div>
      )}
    </div>
  );
}
