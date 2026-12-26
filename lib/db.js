import { db } from "./firebase";
import { doc, getDoc, setDoc, updateDoc, getDocs, getDocsFromServer, deleteDoc, writeBatch, deleteField, collection, query, orderBy, limit } from "firebase/firestore";

// Firestore paths:
//   people/{personId}              → { firstName, lastName, inputs, targets, trainingTime, carbTiming, updatedAt }
//   people/{personId}/meals/{id}   → { id, name, pctOfDay, proteinFood, carbFood, fatFood, extras, updatedAt }
//   people/{personId}/days/{date}  → { date, targets, entries: { [id]: { id, name, mealId, loggedAt, items } }, updatedAt }
//   people/{personId}/weights/{date} → { date, lb }
//   people/{personId}/steps/{date}   → { date, steps }
//   people/{personId}/photos/{date}  → { date, dataUrl } (compressed JPEG)
//   person doc also carries: phase, autoLog, autoLogSince, customFoods, savedMeals
//   day doc also carries: planSkipped { [mealId]: true } -- plan meals the
//   user deleted that day, so auto-log doesn't recreate them.
//   users/{uid}[/meals/{id}]       → legacy per-device data, copied once by fbOpenPerson
//
// entries is a map keyed by id so two devices logging at once don't
// overwrite each other. targets is that day's own copy, so changing your
// targets later doesn't rewrite how past days measured up.
//
// Everything here throws on failure. Treating a failed load as "no data"
// would reseed defaults over a real plan.

const personRef = (id) => doc(db, "people", id);
const mealsCol = (id) => collection(db, "people", id, "meals");
const dayRef = (id, date) => doc(db, "people", id, "days", date);

export async function fbPersonExists(personId) {
  return (await getDoc(personRef(personId))).exists();
}

// Early versions saved these sample numbers for every device, so finding them
// untouched means targets were never actually set.
function isOldSample({ inputs: i, targets: t }) {
  return (
    !!i && !!t &&
    i.calories === 2500 && i.bodyWeight === 200 && i.lbm === 178 && i.proteinRatio === 1.5 && i.fatPct === 30 &&
    t.calories === 2500 && t.proteinG === 267 && Math.abs(t.fatG - 2500 / 30) < 0.01 && Math.abs(t.carbG - 170.5) < 0.01
  );
}

// Creates the person if new, carrying over this device's pre-name data once.
export async function fbOpenPerson(person, uid) {
  if (await fbPersonExists(person.id)) return;
  const legacyRef = doc(db, "users", uid);
  const legacy = (await getDoc(legacyRef)).data();
  const carry = legacy && !legacy.migratedTo;
  if (carry) {
    const meals = await getDocs(collection(db, "users", uid, "meals"));
    await Promise.all(meals.docs.map((d) => setDoc(doc(mealsCol(person.id), d.id), d.data())));
  }
  const profile = carry ? { ...legacy } : {};
  if (isOldSample(profile)) {
    delete profile.inputs;
    delete profile.targets;
  }
  // Written after the meals, so an interrupted copy is retried, not skipped.
  await setDoc(personRef(person.id), {
    ...profile,
    firstName: person.firstName,
    lastName: person.lastName,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  if (carry) await setDoc(legacyRef, { migratedTo: person.id }, { merge: true });
}

export async function fbLoadPerson(personId) {
  const snap = await getDoc(personRef(personId));
  return snap.exists() ? snap.data() : null;
}

export const fbSavePerson = (personId, data) =>
  setDoc(personRef(personId), { ...data, updatedAt: Date.now() }, { merge: true });

export async function fbLoadMeals(personId) {
  const meals = (await getDocs(mealsCol(personId))).docs.map((d) => d.data());
  // Ids start with their creation time, so this is meal order.
  return meals.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}

export const fbSaveMeal = (personId, meal) =>
  setDoc(doc(mealsCol(personId), meal.id), { ...meal, updatedAt: Date.now() });

export const fbDeleteMeal = (personId, mealId) => deleteDoc(doc(mealsCol(personId), mealId));

export async function fbLoadRecentDays(personId, count = 90) {
  const snap = await getDocs(query(collection(db, "people", personId, "days"), orderBy("date", "desc"), limit(count)));
  return snap.docs.map((d) => d.data());
}

export async function fbLoadDay(personId, date) {
  const snap = await getDoc(dayRef(personId, date));
  return snap.exists() ? snap.data() : null;
}

export const fbSaveEntry = (personId, date, targets, entry) =>
  setDoc(dayRef(personId, date), { date, targets, entries: { [entry.id]: entry }, updatedAt: Date.now() }, { merge: true });

export const fbDeleteEntry = (personId, date, entryId) =>
  updateDoc(dayRef(personId, date), { [`entries.${entryId}`]: deleteField(), updatedAt: Date.now() });

export async function fbLoadWeights(personId) {
  const snap = await getDocs(collection(db, "people", personId, "weights"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().lb]));
}

export const fbSaveWeight = (personId, date, lb) => setDoc(doc(db, "people", personId, "weights", date), { date, lb });
export const fbDeleteWeight = (personId, date) => deleteDoc(doc(db, "people", personId, "weights", date));

export async function fbLoadSteps(personId) {
  const snap = await getDocs(collection(db, "people", personId, "steps"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().steps]));
}
export const fbSaveSteps = (personId, date, steps) => setDoc(doc(db, "people", personId, "steps", date), { date, steps });
export const fbDeleteSteps = (personId, date) => deleteDoc(doc(db, "people", personId, "steps", date));

export async function fbLoadPhotos(personId) {
  const snap = await getDocs(collection(db, "people", personId, "photos"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().dataUrl]));
}
export const fbSavePhoto = (personId, date, dataUrl) => setDoc(doc(db, "people", personId, "photos", date), { date, dataUrl });
export const fbDeletePhoto = (personId, date) => deleteDoc(doc(db, "people", personId, "photos", date));

// Merge arbitrary fields onto a day doc (e.g. planSkipped exceptions).
export const fbSaveDayFields = (personId, date, fields) =>
  setDoc(dayRef(personId, date), { date, ...fields, updatedAt: Date.now() }, { merge: true });

// Permanently removes a person and everything under them. Lists come from the
// server (never an offline cache) so nothing is missed, and the person doc goes
// last: if this is interrupted, the account still exists and can be retried.
export async function fbDeletePerson(personId, uid) {
  const legacyRef = doc(db, "users", uid);
  const legacy = (await getDoc(legacyRef)).data();
  const ownsLegacy = legacy?.migratedTo === personId;
  const lists = await Promise.all([
    getDocsFromServer(mealsCol(personId)),
    getDocsFromServer(collection(db, "people", personId, "days")),
    getDocsFromServer(collection(db, "people", personId, "weights")),
    getDocsFromServer(collection(db, "people", personId, "steps")),
    getDocsFromServer(collection(db, "people", personId, "photos")),
    ...(ownsLegacy ? [getDocsFromServer(collection(db, "users", uid, "meals"))] : []),
  ]);
  const refs = lists.flatMap((l) => l.docs.map((d) => d.ref));
  if (ownsLegacy) refs.push(legacyRef);
  refs.push(personRef(personId));
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db); // a batch holds at most 500
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}
