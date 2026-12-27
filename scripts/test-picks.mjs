import assert from "node:assert";
import { picksForMeal, latestFoods, historyMatches } from "../lib/picks.js";
const item=(foodId,name,grams,p=0.2,c=0.1,f=0.05)=>({id:Math.random()+"",foodId,name,grams,p,c,f,fi:0});
const days={
 "2026-12-24":{entries:{a:{id:"a",mealId:"breakfast",items:[item("egg","Egg",150),item("bagel","Bagel",105)]}}},
 "2026-12-25":{entries:{a:{id:"a",mealId:"breakfast",items:[item("egg","Egg",150)]},b:{id:"b",mealId:"dinner",items:[item("turkey","Turkey",196)]}}},
 "2026-12-26":{entries:{a:{id:"a",mealId:"breakfast",items:[item("egg","Egg",200)]}}},
};
const meals=[{id:"breakfast",time:"07:00"},{id:"dinner",time:"19:30"}];
const picks=picksForMeal(days,meals,{mealId:"breakfast"});
assert.equal(picks[0].name,"Egg"); assert.equal(picks[0].times,3); assert.equal(picks[0].servingSizeG,150);
assert.ok(!picks.some(p=>p.name==="Turkey"));
assert.equal(picksForMeal(days,meals,{hour:20})[0].name,"Turkey");
assert.equal(latestFoods(days)[0].name,"Egg");
assert.equal(historyMatches(days,"turk")[0].name,"Turkey");
console.log("picks ok");
