import { MACRO_COLORS } from "@/lib/constants";

const r = Math.round;
const ROWS = [
  ["protein", "Protein", "p", "proteinG"],
  ["carb", "Carbs", "c", "carbG"],
  ["fat", "Fat", "f", "fatG"],
  ["fiber", "Fiber", "fi", "fiberG"],
];

// Eaten vs. target, shared by the dashboard and the food log.
export default function MacroSummary({ totals, targets }) {
  const cal = Math.max(0, Number(targets.calories) || 0);
  const kcal = Math.max(0, Number(totals.kcal) || 0);
  const left = r(cal) - r(kcal);
  return (
    <section style={{ background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
        <div style={{ fontSize: 24, fontWeight: 900 }}>
          {r(kcal)}<span style={{ fontSize: 13, color: "#888", fontWeight: 700 }}> / {r(cal)} cal</span>
        </div>
        {cal > 0 && <div style={{ fontSize: 13, fontWeight: 800 }}>{left >= 0 ? `${left} left` : `${-left} over`}</div>}
      </div>
      {totals.micros && (totals.micros.na > 0 || totals.micros.k > 0) && (
        <div style={{ fontSize: 11, fontWeight: 600, color: "#888", marginBottom: 4, lineHeight: 1.5 }}>
          Micros (partial data): sodium {Math.round(totals.micros.na)}mg · potassium {Math.round(totals.micros.k)}mg ·
          calcium {Math.round(totals.micros.ca)}mg ({Math.round((totals.micros.ca / 1000) * 100)}% DV) ·
          iron {totals.micros.fe.toFixed(1)}mg ({Math.round((totals.micros.fe / 18) * 100)}% DV) ·
          vit C {Math.round(totals.micros.vc)}mg ({Math.round((totals.micros.vc / 90) * 100)}% DV) ·
          vit D {totals.micros.vd.toFixed(1)}mcg ({Math.round((totals.micros.vd / 20) * 100)}% DV)
        </div>
      )}
      {ROWS.map(([macro, name, k, tk]) => {
        const goal = Math.max(0, Number(targets[tk]) || 0);
        const eaten = Math.max(0, Number(totals[k]) || 0);
        const diff = r(goal) - r(eaten);
        return (
          <div key={macro} style={{ marginTop: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 3 }}>
              <span style={{ color: MACRO_COLORS[macro] }}>{name}</span>
              <span>{r(eaten)} / {r(goal)}g {goal > 0 && <span style={{ color: "#888" }}>· {diff >= 0 ? `${diff} left` : `${-diff} over`}</span>}</span>
            </div>
            <div style={{ height: 6, background: "#f0f0f0", borderRadius: 3, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${goal > 0 ? Math.min(100, Math.max(0, (eaten / goal) * 100)) : 0}%`, background: MACRO_COLORS[macro] }} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
