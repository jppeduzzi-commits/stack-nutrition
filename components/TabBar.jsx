"use client";

// Bottom navigation, always visible, with a raised center + that opens
// the add-food sheet from anywhere.
export default function TabBar({ tabs, active, onChange, onCenter }) {
  const mid = Math.ceil(tabs.length / 2);
  const renderTab = (tab) => {
    const on = tab.key === active;
    return (
      <button
        key={tab.key}
        onClick={() => onChange(tab.key)}
        aria-current={on ? "page" : undefined}
        style={{ flex: 1, padding: "15px 4px", background: "none", border: "none", borderTop: `2px solid ${on ? "#0a0a0a" : "transparent"}`, marginTop: -1.5, fontSize: 12, fontWeight: 800, color: on ? "#0a0a0a" : "#aaa", cursor: "pointer", fontFamily: "inherit" }}
      >
        {tab.label}
      </button>
    );
  };
  return (
    <nav style={{ flexShrink: 0, display: "flex", alignItems: "flex-start", borderTop: "1.5px solid #e8e8e8", background: "#fff", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {tabs.slice(0, mid).map(renderTab)}
      {onCenter && (
        <button type="button" aria-label="Add food" onClick={onCenter}
          style={{ flexShrink: 0, width: 52, height: 52, margin: "-18px 6px 6px", borderRadius: 999, border: "3px solid #f5f5f5", background: "#0a0a0a", color: "#fff", fontSize: 28, fontWeight: 800, lineHeight: 1, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 6px 18px rgba(0,0,0,0.25)", touchAction: "manipulation" }}>
          +
        </button>
      )}
      {tabs.slice(mid).map(renderTab)}
    </nav>
  );
}
