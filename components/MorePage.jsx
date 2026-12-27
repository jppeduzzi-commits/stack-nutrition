"use client";

import { useState } from "react";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 };
const button = { width: "100%", border: "1.5px solid #e8e8e8", background: "#fff", color: "#0a0a0a", borderRadius: 10, padding: "11px 14px", fontSize: 13, fontWeight: 800, cursor: "pointer" };
const note = { fontSize: 12, fontWeight: 600, color: "#888", lineHeight: 1.5 };

// onDelete() removes everything and throws if it couldn't.
export default function MorePage({ person, onSwitch, onDelete, onNavigate, customFoodCount = 0, recipeCount = 0 }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const fullName = `${person.firstName} ${person.lastName}`;
  const tidy = (s) => s.trim().replace(/\s+/g, " ").replace(/\u2019/g, "'").toLowerCase(); // iOS types curly apostrophes
  const matches = tidy(typed) === tidy(fullName);

  const remove = async () => {
    if (!matches || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await onDelete();
    } catch (e) {
      console.error(e);
      setError("Couldn't finish deleting. Some data may remain. Check your connection and try again.");
      setDeleting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.02em" }}>More</div>
        <div style={{ fontSize: 12, fontWeight: 600, color: "#888", marginTop: 2 }}>Profile, feature settings, library, and account.</div>
      </div>
      <section style={card}>
        <div style={label}>Profile</div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div aria-hidden="true" style={{ width: 48, height: 48, borderRadius: "50%", background: "#0a0a0a", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, fontWeight: 900 }}>
            {(person.firstName?.[0] || "")}{(person.lastName?.[0] || "")}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 900 }}>{fullName}</div>
            <div style={note}>Stack Nutrition account</div>
          </div>
        </div>
        <button style={{ ...button, marginTop: 12 }} onClick={onSwitch} disabled={deleting}>Switch person</button>
        <div style={{ ...note, marginTop: 8 }}>Your log stays saved. Enter your name again to reopen it.</div>
      </section>

      <section style={card}>
        <div style={label}>Feature settings</div>
        {[
          ["dashboard", "Dashboard", "Nutrition targets, energy balance, habits"],
          ["log", "Food Log", "Meals, Calculate day, barcode & recipes"],
          ["strategy", "Strategy & settings", "Goal, check-in, targets, daily meals"],
        ].map(([tab, name, desc]) => (
          <button key={tab} onClick={() => onNavigate?.(tab)} style={{ ...button, display: "flex", alignItems: "center", gap: 10, textAlign: "left", marginBottom: 8 }}>
            <span style={{ flex: 1 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 900 }}>{name}</span>
              <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#888", marginTop: 2 }}>{desc}</span>
            </span>
            <span aria-hidden="true" style={{ color: "#bbb", fontSize: 18 }}>›</span>
          </button>
        ))}
      </section>

      <section style={card}>
        <div style={label}>Your library</div>
        {[["Custom foods", customFoodCount], ["Saved recipes", recipeCount]].map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13, fontWeight: 700 }}>
            <span>{k}</span><span style={{ color: "#888" }}>{v}</span>
          </div>
        ))}
        <div style={{ ...note, marginTop: 8 }}>Manage both from the Food Log actions toolbar: Custom and Recipes.</div>
      </section>

      <section style={card}>
        <div style={label}>Units</div>
        {[["Food", "Grams"], ["Body weight", "Pounds"], ["Energy", "Calories"]].map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13, fontWeight: 700 }}>
            <span>{k}</span><span style={{ color: "#888" }}>{v}</span>
          </div>
        ))}
      </section>

      <section style={card}>
        <div style={label}>Delete account</div>
        {!confirming ? (
          <button style={{ ...button, color: "#a4302a" }} onClick={() => setConfirming(true)}>Delete account</button>
        ) : (
          <>
            <div style={{ ...note, color: "#a4302a", marginBottom: 10 }}>
              This permanently deletes {fullName}&rsquo;s targets, meals, weight log and entire food history, on every device. It can&rsquo;t be undone.
            </div>
            <div style={{ ...note, marginBottom: 6 }}>Type <b style={{ color: "#0a0a0a" }}>{fullName}</b> to confirm.</div>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label="Type your full name to confirm"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={deleting}
              style={{ width: "100%", border: "1.5px solid #e8e8e8", borderRadius: 10, padding: "10px 12px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", marginBottom: 10 }}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button style={button} disabled={deleting} onClick={() => { setConfirming(false); setTyped(""); setError(""); }}>Cancel</button>
              <button
                style={{ ...button, background: matches ? "#a4302a" : "#e8e8e8", borderColor: matches ? "#a4302a" : "#e8e8e8", color: matches ? "#fff" : "#bbb" }}
                disabled={!matches || deleting}
                onClick={remove}
              >
                {deleting ? "Deleting…" : "Delete forever"}
              </button>
            </div>
            {error && <div style={{ ...note, color: "#a4302a", marginTop: 10 }}>{error}</div>}
          </>
        )}
      </section>

      <div style={{ ...note, fontSize: 11, color: "#bbb", textAlign: "center" }}>Food data from USDA FoodData Central and Open Food Facts (barcode).</div>
    </div>
  );
}
