// Unit tests for the phase countdown and barcode lookup flow.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseCountdown } from "../lib/phase.js";
import { lookupBarcode, normalizeBarcode, parseOpenFoodFacts } from "../lib/barcode.js";

const cut = { startDate: "2027-01-01", startWeight: 220, goalWeight: 195, targetRate: 1.7, type: "cut" };
// 25 lb at 1.7 lb/wk = 14.7 weeks -> 103 days -> goal Apr 14, 2027.
const weighIns = (endKey, lb, n = 7) => {
  const out = {};
  const [y, m, d] = endKey.split("-").map(Number);
  for (let i = 0; i < n; i++) {
    const date = new Date(y, m - 1, d - i);
    out[`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`] = lb;
  }
  return out;
};

test("countdown: total length, goal date, day X of Y, days left", () => {
  const day1 = phaseCountdown(cut, {}, "2027-01-01");
  assert.equal(day1.totalDays, 103);
  assert.ok(Math.abs(day1.totalWeeks - 25 / 1.7) < 0.01);
  assert.equal(day1.goalDate, "2027-04-14");
  assert.equal(day1.dayNumber, 1);
  assert.equal(day1.daysLeft, 103);
  assert.equal(day1.started, true);

  const mid = phaseCountdown(cut, {}, "2027-02-15"); // 45 days in
  assert.equal(mid.dayNumber, 46);
  assert.equal(mid.daysLeft, 58);
  assert.ok(mid.progressPct > 40 && mid.progressPct < 48);

  const after = phaseCountdown(cut, {}, "2027-05-01");
  assert.equal(after.dayNumber, 103, "day number caps at total");
  assert.equal(after.daysLeft, 0);
});

test("countdown: before start and open-ended maintain", () => {
  const upcoming = phaseCountdown(cut, {}, "2026-12-27");
  assert.equal(upcoming.started, false);
  assert.equal(upcoming.daysUntilStart, 5);
  assert.equal(upcoming.dayNumber, 0);
  assert.equal(upcoming.pace.kind, "upcoming");

  const maintain = phaseCountdown(
    { startDate: "2027-01-01", startWeight: 200, goalWeight: 200, targetRate: 0, type: "maintain" },
    weighIns("2027-01-20", 200.2),
    "2027-01-20"
  );
  assert.equal(maintain.totalDays, null);
  assert.equal(maintain.goalDate, null);
  assert.equal(maintain.dayNumber, 20);
  assert.equal(maintain.daysLeft, null);
  assert.equal(phaseCountdown(null, {}, "2027-01-01"), null);
  assert.equal(phaseCountdown({ startDate: "soon" }, {}, "2027-01-01"), null);
});

test("countdown: pace vs expected trend and adjustment suggestion", () => {
  // 4 weeks in: expected 220 - 1.7*4 = 213.2 lb. Daily weigh-ins
  // interpolating start -> current, like real logging.
  const daily = (endLb) => {
    const out = {};
    for (let i = 0; i <= 28; i++) {
      const date = new Date(2027, 0, 1 + i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      out[key] = 220 + ((endLb - 220) * i) / 28;
    }
    return out;
  };
  const onPace = phaseCountdown(cut, daily(213.2), "2027-01-29");
  assert.ok(Math.abs(onPace.expectedWeight - 213.2) < 0.05);
  assert.ok(Math.abs(onPace.positionLb) < 1);
  assert.equal(onPace.pace.kind, "ontrack");
  assert.equal(onPace.adjustment.suggested, false);

  // Barely moved in 4 weeks: behind, check-in suggests cutting carbs.
  const behind = phaseCountdown(cut, daily(219), "2027-01-29");
  assert.ok(behind.positionLb < -4);
  assert.equal(behind.pace.kind, "behind");
  assert.equal(behind.adjustment.suggested, true);
  assert.ok(behind.adjustment.carbCut > 0);

  // Well ahead of schedule.
  const ahead = phaseCountdown(cut, daily(208), "2027-01-29");
  assert.equal(ahead.pace.kind, "ahead");
  assert.equal(ahead.adjustment.suggested, false);
});

// --- Barcode ------------------------------------------------------------

const product = {
  status: 1,
  product: {
    product_name: "Protein Bar",
    brands: "Acme, Other",
    serving_quantity: 60,
    nutriments: { proteins_100g: 33, carbohydrates_100g: 40, fat_100g: 12, fiber_100g: 8, sodium_100g: 0.2 },
  },
};
const fakeFetch = (byCode) => async (url) => {
  const code = url.match(/product\/(\d+)\.json/)[1];
  const body = byCode[code];
  if (!body) return { ok: true, status: 200, json: async () => ({ status: 0 }) };
  return { ok: true, status: 200, json: async () => body };
};

test("barcode: found product parses to per-gram food with serving", () => {
  const r = parseOpenFoodFacts(product, "012345678905");
  assert.equal(r.status, "found");
  assert.equal(r.food.name, "Acme Protein Bar");
  assert.equal(r.food.p, 0.33);
  assert.equal(r.food.fi, 0.08);
  assert.equal(r.food.serving, 60);
  assert.equal(r.food.micros.na, 2); // 0.2g/100g sodium -> 2mg per gram
});

test("barcode: not-found and no-nutrition are explicit outcomes", async () => {
  assert.equal(parseOpenFoodFacts({ status: 0 }, "12345678").status, "not-found");
  assert.equal(
    parseOpenFoodFacts({ status: 1, product: { product_name: "Mystery", nutriments: {} } }, "12345678").status,
    "no-nutrition"
  );
  const r = await lookupBarcode("12345678", { fetchFn: fakeFetch({}) });
  assert.equal(r.status, "not-found");
});

test("barcode: UPC-A retries as EAN-13; errors surface, never silence", async () => {
  // Only the 13-digit form is in the database.
  const r = await lookupBarcode("012345678905", { fetchFn: fakeFetch({ "0012345678905": product }) });
  assert.equal(r.status, "found");
  assert.equal(r.barcode, "012345678905");

  const boom = await lookupBarcode("012345678905", {
    fetchFn: async () => { throw new Error("offline"); },
  });
  assert.equal(boom.status, "error");
  assert.match(boom.message, /connection/);

  const short = await lookupBarcode("123", { fetchFn: fakeFetch({}) });
  assert.equal(short.status, "error");
  assert.equal(normalizeBarcode(" 0123-4567 8905 "), "012345678905");
});
