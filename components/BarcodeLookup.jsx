"use client";

import { useEffect, useRef, useState } from "react";
import { lookupBarcode, normalizeBarcode } from "@/lib/barcode";

// Barcode lookup via Open Food Facts (free, no key). Camera scan uses
// the ZXing JS decoder (@zxing/browser) via getUserMedia, which works
// on Safari/iOS over HTTPS where the native BarcodeDetector is
// unavailable. Manual barcode entry remains the always-works fallback.
//
// Flow: decode (or manual entry) -> result sheet opens immediately
// showing the number and a looking-up state -> found food with macros
// and an explicit "Add" button, or a plain not-in-database message
// with the custom-food path. Nothing is added silently and a scan
// never ends without something on screen -- the old flow handed the
// food straight to the parent, which closed the panel, so a successful
// scan looked like nothing happened.
export default function BarcodeLookup({ onFood, onUseCustomFood, mealName }) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState("");
  // null | { status: "looking"|"found"|"not-found"|"no-nutrition"|"error", barcode, food?, message? }
  const [result, setResult] = useState(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const controlsRef = useRef(null);
  const decodedRef = useRef(false); // one decode per scan session
  const lookupTokenRef = useRef(0); // drop stale lookup responses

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
    const barcode = normalizeBarcode(raw);
    if (barcode.length < 8) {
      setResult({ status: "error", barcode, message: "Enter the full barcode number from the package." });
      return;
    }
    const token = ++lookupTokenRef.current;
    // The sheet appears now, before the network answers, so a found
    // number always visibly leads somewhere.
    setResult({ status: "looking", barcode });
    const outcome = await lookupBarcode(barcode);
    if (lookupTokenRef.current !== token) return; // superseded / dismissed
    setResult(outcome);
  };

  const dismissResult = () => {
    lookupTokenRef.current++;
    setResult(null);
  };

  const startScan = async () => {
    setCameraError("");
    dismissResult();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera isn't available in this browser — type the barcode number instead.");
      return;
    }
    decodedRef.current = false;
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
        (scanResult) => {
          // The decoder fires per frame; act on the first hit only, so
          // one scan can't look up (or add) the same food repeatedly.
          if (!scanResult || decodedRef.current) return;
          decodedRef.current = true;
          const text = scanResult.getText();
          stopScan();
          setCode(text);
          lookup(text);
        }
      );
      // A decode can land before decodeFromConstraints resolves, when
      // stopScan had no controls to stop yet -- stop them now.
      if (decodedRef.current) {
        try { controls.stop(); } catch { /* already stopped */ }
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      } else {
        controlsRef.current = controls;
        streamRef.current = videoRef.current?.srcObject || null;
      }
    } catch (e) {
      console.error(e);
      stopScan();
      if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
        setCameraError("Camera permission denied. Allow camera access for this site in your browser settings, or type the barcode number instead.");
      } else if (e?.name === "NotFoundError" || e?.name === "OverconstrainedError") {
        setCameraError("No camera found on this device — type the barcode number instead.");
      } else {
        setCameraError("Camera unavailable — type the barcode number instead.");
      }
    }
  };

  const input = { flex: 1, minWidth: 140, border: "1.5px solid #e8e8e8", borderRadius: 8, padding: "8px 10px", fontSize: 16, fontWeight: 700, color: "#0a0a0a", background: "#fff", outline: "none" };
  const pill = { border: "1.5px solid #e8e8e8", background: "#fff", borderRadius: 16, padding: "7px 14px", fontSize: 12, fontWeight: 800, color: "#0a0a0a", cursor: "pointer", fontFamily: "inherit", minHeight: 40 };
  const dark = { ...pill, background: "#0a0a0a", borderColor: "#0a0a0a", color: "#fff" };

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="Barcode number"
          aria-label="Barcode number" style={input}
          onKeyDown={(e) => { if (e.key === "Enter") lookup(code); }}
          onFocus={(e) => setTimeout(() => e.target.scrollIntoView({ block: "start", behavior: "smooth" }), 250)} />
        <button style={dark} disabled={result?.status === "looking"} onClick={() => lookup(code)}>
          {result?.status === "looking" ? "Looking up…" : "Look up"}
        </button>
        <button style={pill} onClick={scanning ? stopScan : startScan}>{scanning ? "Stop camera" : "Scan with camera"}</button>
      </div>
      {scanning && (
        <>
          <video ref={videoRef} playsInline muted style={{ width: "100%", borderRadius: 12, marginTop: 8, background: "#000" }} />
          <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 6 }}>
            Point the camera at the barcode — the result will pop up here.
          </div>
        </>
      )}
      {cameraError && <div style={{ fontSize: 12, fontWeight: 700, color: "#a4302a", marginTop: 6, lineHeight: 1.5 }}>{cameraError}</div>}
      <div style={{ fontSize: 10, fontWeight: 600, color: "#bbb", marginTop: 6 }}>
        Packaged food lookup via Open Food Facts — real label macros, fiber and micros when available.
      </div>

      {result && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Barcode result"
          onClick={dismissResult}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 70, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: "20px 20px 0 0", padding: "18px 16px calc(18px + env(safe-area-inset-bottom))", width: "100%", maxWidth: 720, maxHeight: "88dvh", overflowY: "auto", boxSizing: "border-box" }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 900 }}>
                  {result.status === "looking" ? "Found it — looking up…"
                    : result.status === "found" ? "Barcode found"
                    : result.status === "error" ? "Lookup problem"
                    : "Not in the database"}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 2 }}>
                  Barcode {result.barcode || "—"}
                </div>
              </div>
              <button type="button" aria-label="Close barcode result" onClick={dismissResult}
                style={{ background: "none", border: "none", color: "#888", fontSize: 20, cursor: "pointer", padding: "0 4px", fontFamily: "inherit" }}>
                ×
              </button>
            </div>

            {result.status === "looking" && (
              <div style={{ fontSize: 13, fontWeight: 700, color: "#888", padding: "18px 0 6px", lineHeight: 1.5 }}>
                Checking Open Food Facts for this barcode…
              </div>
            )}

            {result.status === "found" && result.food && (
              <FoundFood
                food={result.food}
                mealName={mealName}
                dark={dark}
                pill={pill}
                onAdd={() => { const food = result.food; dismissResult(); setCode(""); onFood(food); }}
                onScanAnother={() => { dismissResult(); startScan(); }}
              />
            )}

            {(result.status === "not-found" || result.status === "no-nutrition") && (
              <div style={{ paddingTop: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#555", lineHeight: 1.55 }}>
                  {result.status === "not-found"
                    ? "That barcode isn't in Open Food Facts yet."
                    : "That product is listed, but with no nutrition data."}{" "}
                  Add it as a custom food from the label instead — it saves for next time.
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
                  {onUseCustomFood && (
                    <button type="button" style={{ ...dark, padding: "11px 18px", fontSize: 13, minHeight: 44 }}
                      onClick={() => { dismissResult(); onUseCustomFood(); }}>
                      Add as custom food
                    </button>
                  )}
                  <button type="button" style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }}
                    onClick={() => { dismissResult(); startScan(); }}>
                    Scan another
                  </button>
                  <button type="button" style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }} onClick={dismissResult}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {result.status === "error" && (
              <div style={{ paddingTop: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#a4302a", lineHeight: 1.55 }}>{result.message}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
                  {result.barcode?.length >= 8 && (
                    <button type="button" style={{ ...dark, padding: "11px 18px", fontSize: 13, minHeight: 44 }}
                      onClick={() => lookup(result.barcode)}>
                      Try again
                    </button>
                  )}
                  {onUseCustomFood && (
                    <button type="button" style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }}
                      onClick={() => { dismissResult(); onUseCustomFood(); }}>
                      Add as custom food
                    </button>
                  )}
                  <button type="button" style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }} onClick={dismissResult}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FoundFood({ food, mealName, dark, pill, onAdd, onScanAnother }) {
  const grams = food.serving || 100;
  const kcal = Math.round((food.p * 4 + food.c * 4 + food.f * 9) * grams);
  const macro = (v) => Math.round(v * grams * 10) / 10;
  return (
    <div style={{ paddingTop: 12 }}>
      <div style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.35 }}>{food.name}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#888", marginTop: 4, lineHeight: 1.55 }}>
        {food.serving ? `Per serving (${food.serving}g)` : "Per 100g"}: {kcal} cal · {macro(food.p)}P {macro(food.c)}C {macro(food.f)}F
        {food.fi > 0 ? ` · ${macro(food.fi)}g fiber` : ""}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
        <button type="button" style={{ ...dark, padding: "11px 18px", fontSize: 13, minHeight: 44 }} onClick={onAdd}>
          Add{mealName ? ` to ${mealName}` : " to meal"}
        </button>
        <button type="button" style={{ ...pill, padding: "11px 18px", fontSize: 13, minHeight: 44 }} onClick={onScanAnother}>
          Scan another
        </button>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#bbb", marginTop: 8, lineHeight: 1.5 }}>
        Adds {food.serving ? "one serving" : "100g"} — adjust the grams on its row, or let Calculate day set them.
      </div>
    </div>
  );
}
