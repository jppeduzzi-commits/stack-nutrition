import assert from "node:assert";
import { formatUnitAmount } from "../lib/units.js";
assert.equal(formatUnitAmount({serving:50,unit:"egg"},203),"≈4 eggs");
assert.equal(formatUnitAmount({serving:118,unit:"banana",sizes:[{label:"small",grams:101},{label:"medium",grams:118},{label:"large",grams:136}]},118),"1 medium banana");
assert.equal(formatUnitAmount({serving:44,unit:"tortilla"},88),"2 tortillas");
assert.equal(formatUnitAmount({serving:30,unit:"scoop"},60),"2 scoops");
assert.equal(formatUnitAmount({serving:40,unit:"serving"},80),"");
console.log("units ok");
