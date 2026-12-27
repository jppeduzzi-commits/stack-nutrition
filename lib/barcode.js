// Barcode -> food lookup (Open Food Facts, free, no key), split out of
// the scanner component so the decode -> lookup -> result flow is
// testable without a camera. Every outcome is an explicit status the
// UI must surface: "found" (show the food, let the user add it),
// "not-found" / "no-nutrition" (say so, offer custom food), or
// "error" (network/timeout, offer retry). A scan must never end in
// silence.

export const normalizeBarcode = (raw) => String(raw || "").replace(/\D/g, "");

const per100 = (n, k) => Math.max(0, Number(n?.[`${k}_100g`]) || 0) / 100;

// Parses one Open Food Facts product response into a custom-food-shaped
// object (macros per gram), or explains why there is nothing to add.
export function parseOpenFoodFacts(data, barcode) {
  const prod = data?.product;
  if (!prod || data?.status === 0) return { status: "not-found", barcode };
  const n = prod.nutriments || {};
  const p = per100(n, "proteins");
  const c = per100(n, "carbohydrates");
  const f = per100(n, "fat");
  if (!(p + c + f > 0)) return { status: "no-nutrition", barcode };
  const micro = (k, scale) => (Number(n[`${k}_100g`]) > 0 ? (Number(n[`${k}_100g`]) * scale) / 100 : 0);
  const serving = Number(prod.serving_quantity) > 0 ? Number(prod.serving_quantity) : null;
  return {
    status: "found",
    barcode,
    food: {
      id: `barcode_${barcode}`,
      name: [prod.brands?.split(",")[0], prod.product_name].filter(Boolean).join(" ") || `Barcode ${barcode}`,
      p, c, f,
      fi: per100(n, "fiber"),
      ...(serving ? { serving, unit: "serving", unitStep: 0.5 } : {}),
      micros: {
        na: micro("sodium", 1000), k: micro("potassium", 1000), ca: micro("calcium", 1000),
        fe: micro("iron", 1000), vc: micro("vitamin-c", 1000), vd: micro("vitamin-d", 1000000),
      },
    },
  };
}

const fetchProduct = async (barcode, fetchFn, timeoutMs) => {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,nutriments,serving_size,serving_quantity`,
      controller ? { signal: controller.signal } : undefined
    );
    if (!res.ok) return { status: "error", barcode, message: `Open Food Facts returned ${res.status}.` };
    return parseOpenFoodFacts(await res.json().catch(() => ({})), barcode);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

// Looks a barcode up, retrying a 12-digit UPC-A as its 13-digit EAN
// form (leading zero) when the first form isn't in the database --
// scanners report either form depending on the label.
export async function lookupBarcode(raw, { fetchFn = fetch, timeoutMs = 12000 } = {}) {
  const barcode = normalizeBarcode(raw);
  if (barcode.length < 8) return { status: "error", barcode, message: "Enter the full barcode number from the package." };
  try {
    const first = await fetchProduct(barcode, fetchFn, timeoutMs);
    if (first.status === "not-found" && barcode.length === 12) {
      const retry = await fetchProduct(`0${barcode}`, fetchFn, timeoutMs);
      if (retry.status !== "not-found") return { ...retry, barcode };
    }
    return first;
  } catch (e) {
    return {
      status: "error",
      barcode,
      message:
        e?.name === "AbortError"
          ? "Lookup timed out. Check your connection and try again."
          : "Couldn't reach Open Food Facts. Check your connection and try again.",
    };
  }
}
