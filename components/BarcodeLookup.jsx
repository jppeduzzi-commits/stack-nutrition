"use client";

import { useEffect, useRef, useState } from "react";

// Barcode lookup via Open Food Facts (free, no key). Camera scan uses the
// ZXing JS decoder (@zxing/browser) via getUserMedia, which works on
// Safari/iOS over HTTPS where the native BarcodeDetector is unavailable.
// Manual barcode entry remains the always-works fallback.
// Result is handed back as a custom-food-shaped object (macros per gram)
// so packaged foods -- a specific high-fiber tortilla, a protein bar --
// enter the plan with real label data instead of a generic guess.
export default function BarcodeLookup({ onFood }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const controlsRef = useRef(null);

  const stopScan = () => {
    try { controlsRef.current?.stop(); } catch { /* already stopped */ }
    controlsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  };
  useEffect(() => stopScan, []);

  const lookup = async (raw) => {
    const barcode = String(raw || "").replace(/\D/g, "");
    if (barcode.length < 8) return setError("Enter the full barcode number from the package.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,nutriments,serving_size,serving_quantity`
      );
      const data = await res.json().catch(() => ({}));
      const prod = data?.product;
      const n = prod?.nutriments || {};
      const per100 = (k) => Math.max(0, Number(n[`${k}_100g`]) || 0) / 100;
      if (!prod || !(per100("proteins") + per100("carbohydrates") + per100("fat") > 0)) {
        setError("That barcode isn't in Open Food Facts yet, or has no nutrition data. Add it as a custom food from the label instead.");
        return;
      }
      const micro = (k, scale) => (Number(n[`${k}_100g`]) > 0 ? (Number(n[`${k}_100g`]) * scale) / 100 : 0);
      onFood({
        id: `barcode_${barcode}`,
        name: [prod.brands?.split(",")[0], prod.product_name].filter(Boolean).join(" ") || `Barcode ${barcode}`,
        p: per100("proteins"),
        c: per100("carbohydrates"),
        f: per100("fat"),
        fi: per100("fiber"),
        serving: Number(prod.serving_quantity) > 0 ? Number(prod.serving_quantity) : undefined,
        unit: Number(prod.serving_quantity) > 0 ? "serving" : undefined,
        unitStep: 0.5,
        micros: {
          na: micro("sodium", 1000), k: micro("potassium", 1000), ca: micro("calcium", 1000),
          fe: micro("iron", 1000), vc: micro("vitamin-c", 1000), vd: micro("vitamin-d", 1000000),
        },
      });
      setCode("");
    } catch (e) {
      console.error(e);
      setError("Couldn't reach Open Food Facts. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const startScan = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera isn't available in this browser — type the barcode number instead.");
      return;
    }
    setScanning(true);
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13, BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);
      const reader = new BrowserMultiFormatReader(hints);
      // Wait a tick so the <video> element is mounted.
      await new Promise((r) => requestAnimationFrame(r));
      if (!videoRef.current) { setScanning(false); return; }
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        videoRef.current,
        (result, err) => {
          if (result) {
            const text = result.getText();
            stopScan();
            setCode(text);
            lookup(text);
          }
          // NotFoundException etc. fire every frame with no barcode: ignore.
        }
      );
      controlsRef.current = controls;
      streamRef.current = videoRef.current?.srcObject || null;
    } catch (e) {
      console.error(e);
      stopScan();
      if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
        setError("Camera permission denied. Allow camera access for this site in your browser settings, or type the barcode number instead.");
      } else if (e?.name === "NotFoundError" || e?.name === "OverconstrainedError") {
        setError("No camera found on this device — type the barcode number instead.");
      } else {
        setError("Camera unavailable — type the barcode number instead.");
      }
    }
  };

  const input = { flex: 1, minWidth: 140, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none" };
  const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "7px 14px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", fontFamily: "inherit" };

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="Barcode number"
          aria-label="Barcode number" style={input}
          onFocus={(e) => setTimeout(() => e.target.scrollIntoView({ block: "start", behavior: "smooth" }), 250)} />
        <button style={{ ...pill, background: "#0a0a0a", color: "#fff" }} disabled={busy} onClick={() => lookup(code)}>
          {busy ? "Looking up…" : "Look up"}
        </button>
        <button style={pill} onClick={scanning ? stopScan : startScan}>{scanning ? "Stop camera" : "Scan with camera"}</button>
      </div>
      {scanning && <video ref={videoRef} playsInline muted style={{ width: "100%", borderRadius: 12, marginTop: 8, background: "#000" }} />}
      {error && <div style={{ fontSize: 12, fontWeight: 700, color: "#a4302a", marginTop: 6, lineHeight: 1.5 }}>{error}</div>}
      <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 6 }}>
        Packaged food lookup via Open Food Facts — real label macros, fiber and micros when available.
      </div>
    </div>
  );
}
