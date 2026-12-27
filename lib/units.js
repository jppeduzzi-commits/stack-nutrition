// Prominent whole-unit amount for display: 203g boiled egg -> "≈4 eggs",
// 118g banana -> "1 medium banana", 88g Hero tortilla -> "2 tortillas",
// 60g whey -> "2 scoops". Grams stay secondary in the UI. Returns ""
// for foods without a real unit (generic "serving" doesn't count).
const UNIT_PLURALS = { egg: "eggs", "egg white": "egg whites", tortilla: "tortillas", scoop: "scoops", banana: "bananas", apple: "apples", bagel: "bagels", slice: "slices", cup: "cups", can: "cans", bar: "bars", treat: "treats", muffin: "muffins", potato: "potatoes", avocado: "avocados", orange: "oranges", pear: "pears", date: "dates", bottle: "bottles", tbsp: "tbsp", oz: "oz" };
export function formatUnitAmount(food, grams) {
  const serving = Number(food?.serving) > 0 ? Number(food.serving) : Number(food?.servingSizeG) > 0 ? Number(food.servingSizeG) : null;
  const unit = food?.unit;
  if (!serving || !unit || unit === "serving" || !(grams > 0)) return "";
  const exact = grams / serving;
  const count = Math.round(exact * 2) / 2; // nearest half unit for display
  if (count < 0.5) return "";
  const approx = Math.abs(exact - count) > 0.03 ? "≈" : "";
  const countLabel = Number.isInteger(count) ? String(count) : count.toFixed(1);
  // Sized produce: name the size ("1 medium banana", "1 large egg").
  if (Array.isArray(food.sizes) && food.sizes.length && count >= 0.5) {
    const perPiece = grams / count;
    const size = [...food.sizes].sort((a, b) => Math.abs(a.grams - perPiece) - Math.abs(b.grams - perPiece))[0];
    if (size && Math.abs(size.grams - perPiece) <= Math.max(12, serving * 0.15)) {
      const noun = count === 1 ? unit : (UNIT_PLURALS[unit] || `${unit}s`);
      return `${approx}${countLabel} ${size.label} ${noun}`;
    }
  }
  const noun = count === 1 ? unit : (UNIT_PLURALS[unit] || `${unit}s`);
  return `${approx}${countLabel} ${noun}`;
}
const INFERRED_UNITS = [
  [/boiled egg|egg.*boiled|hard.boiled/i, { unit: "egg", serving: 50 }],
  [/hero.*tortilla|tortilla/i, { unit: "tortilla", serving: 44 }],
  [/whey.*protein|protein powder/i, { unit: "scoop", serving: 30 }],
  [/^banana|banana,? raw/i, { unit: "banana", serving: 118, sizes: [{ label: "small", grams: 101 }, { label: "medium", grams: 118 }, { label: "large", grams: 136 }] }],
];
export function itemUnitLabel(item, lookup) {
  const food = lookup?.[item?.foodId] || item;
  const direct = formatUnitAmount(food, item?.grams);
  if (direct) return direct;
  // Branded/custom items logged before unit metadata was carried:
  // infer whole-unit display from the name so rows still read
  // "2 tortillas" / "2 scoops" instead of bare grams.
  const hit = INFERRED_UNITS.find(([re]) => re.test(item?.name || ""));
  return hit ? formatUnitAmount(hit[1], item?.grams) : "";
}

