"use client";

import { useRef, useState } from "react";
import { formatKey, shiftKey } from "@/lib/log";

const card = { background: "#fff", border: "1.5px solid #e8e8e8", borderRadius: 14, padding: 14 };
const label = { fontSize: 10, fontWeight: 800, color: "#bbb", letterSpacing: "0.1em", textTransform: "uppercase" };
const input = { border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "7px 8px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none", minWidth: 0 };
const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "6px 12px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer" };
const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };

// Firestore docs cap at 1MB; keep the stored photo well under it.
const MAX_DATA_URL = 700_000;

// Downscale to max 800px JPEG on-device before storing.
function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      let quality = 0.72;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > MAX_DATA_URL && quality > 0.3) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length > MAX_DATA_URL) reject(new Error("too big"));
      else resolve(dataUrl);
    };
    img.onerror = reject;
    img.src = url;
  });
}

// Daily quick inputs: steps + weekly progress photo.
export default function DailyCard({ steps, photos, today, onSaveSteps, onDeleteSteps, onSavePhoto, onDeletePhoto }) {
  const [date, setDate] = useState(null);
  const [val, setVal] = useState("");
  const [photoError, setPhotoError] = useState("");
  const fileRef = useRef(null);
  const day = date || today;
  const n = Math.round(Number(val));
  const valid = n > 0 && n < 200000 && day <= today;

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    onSaveSteps(day, n);
    setVal("");
    setDate(null);
  };

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError("");
    try {
      onSavePhoto(today, await compressPhoto(file));
    } catch {
      setPhotoError("Couldn't process that photo. Try another one.");
    }
  };

  const photoDates = Object.keys(photos).sort().reverse();
  const latest = photoDates[0];
  const compare = photoDates.find((d) => d <= shiftKey(today, -21)) || photoDates[1];
  const duePhoto = !latest || latest <= shiftKey(today, -7);

  return (
    <section style={card}>
      <div style={{ ...label, marginBottom: 10 }}>Steps &amp; photo</div>
      <form noValidate onSubmit={submit} style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input type="date" aria-label="Steps date" value={day} max={today} onChange={(e) => setDate(e.target.value || null)} style={{ ...input, flex: 1 }} />
        <input type="number" inputMode="numeric" min="0" aria-label="Step count" placeholder="steps" value={val} onChange={(e) => setVal(e.target.value)} style={{ ...input, width: 96 }} />
        <button type="submit" disabled={!valid} style={{ ...dark, opacity: valid ? 1 : 0.3 }}>
          {steps[day] ? "Update" : "Add"}
        </button>
      </form>
      {steps[today] > 0 && (
        <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 8 }}>
          Today: {steps[today].toLocaleString()} steps
          <button onClick={() => { if (window.confirm("Delete today's step count?")) onDeleteSteps(today); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>delete</button>
        </div>
      )}

      <div style={{ borderTop: "1px solid #f0f0f0", marginTop: 12, paddingTop: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 13, fontWeight: 800 }}>
            Weekly photo
            <div style={{ fontSize: 11, fontWeight: 600, color: duePhoto ? "#E4574C" : "#888" }}>
              {latest ? `Last: ${formatKey(latest, today)}${duePhoto ? " — due" : ""}` : "None yet — take your starting photo"}
            </div>
          </div>
          <button style={pill} onClick={() => fileRef.current?.click()}>{latest === today ? "Retake" : "Add photo"}</button>
          <input ref={fileRef} type="file" accept="image/*" aria-label="Progress photo" onChange={pickPhoto} style={{ display: "none" }} />
        </div>
        {photoError && <div style={{ fontSize: 12, fontWeight: 700, color: "#a4302a", marginTop: 8 }}>{photoError}</div>}
        {latest && (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {compare && compare !== latest && (
              <figure style={{ flex: 1, margin: 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[compare]} alt={`Progress photo ${compare}`} style={{ width: "100%", borderRadius: 10, display: "block" }} />
                <figcaption style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 4 }}>{formatKey(compare, today)}</figcaption>
              </figure>
            )}
            <figure style={{ flex: 1, margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos[latest]} alt={`Progress photo ${latest}`} style={{ width: "100%", borderRadius: 10, display: "block" }} />
              <figcaption style={{ fontSize: 11, fontWeight: 700, color: "#888", marginTop: 4 }}>
                {formatKey(latest, today)}
                <button onClick={() => { if (window.confirm(`Delete the progress photo from ${formatKey(latest, today)}? This can't be undone.`)) onDeletePhoto(latest); }} style={{ background: "none", border: "none", color: "#bbb", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>delete</button>
              </figcaption>
            </figure>
          </div>
        )}
      </div>
    </section>
  );
}
