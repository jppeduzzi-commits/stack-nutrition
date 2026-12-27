// Real whole-food macro database, generated from USDA FoodData Central
// Foundation Foods (CC0 public domain) via usda_to_stack_nutrition.py.
// p/c/f are grams of that macro per gram of food.
//
// Foundation Foods has no pure-fat or protein-powder entries (oils and
// supplements aren't "foundation" ingredients), so a couple of packaged
// exceptions are added by hand per the spec's whey-protein-powder allowance.

import usdaFoods from "./usda-foods.json";

// p/c/f/fi are grams per gram of food. Staples the USDA foundation list
// buries or misses (whole egg, tortilla) plus fiber values for common
// cut foods, since the generated USDA table carries no fiber column.
// Portion metadata drives the sensible-portion solver: `serving`/`unit`
// for unit foods (1 bagel, 2 eggs, 1 tortilla -- not 173g of bagel),
// minG/softMaxG/hardMaxG for realistic per-meal amounts. `micros` are
// per-gram estimates (na/k/ca/vc in mg, fe in mg, vd in mcg) from typical
// USDA values for these staples; foods without micros simply don't
// contribute to micronutrient totals (shown as partial data in the UI).
const PACKAGED_EXCEPTIONS = {
  protein: [
    // Whey is dosed in whole 30g scoops (1-2 per meal, 3 hard cap).
    { id: "whey_protein_powder", name: "Whey protein powder", p: 0.8, c: 0.08, f: 0.02, fi: 0, serving: 30, unit: "scoop", unitStep: 1, minG: 30, softMaxG: 60, hardMaxG: 90, micros: { na: 2.0, k: 4.0, ca: 4.0, fe: 0.005, vc: 0, vd: 0 } },
    { id: "egg_whole_large", name: "Egg, whole, large", p: 0.126, c: 0.007, f: 0.095, fi: 0, serving: 50, unit: "egg", unitStep: 1, minG: 50, softMaxG: 200, hardMaxG: 250, sizes: [{ label: "medium", grams: 44 }, { label: "large", grams: 50 }, { label: "extra large", grams: 56 }, { label: "jumbo", grams: 63 }], micros: { na: 1.24, k: 1.38, ca: 0.56, fe: 0.0175, vc: 0, vd: 0.022 } },
    { id: "egg_boiled", name: "Egg, boiled (hard-boiled)", p: 0.126, c: 0.011, f: 0.106, fi: 0, serving: 50, unit: "egg", unitStep: 1, minG: 50, softMaxG: 200, hardMaxG: 250, micros: { na: 1.24, k: 1.26, ca: 0.5, fe: 0.012, vc: 0, vd: 0.022 } },
    { id: "egg_scrambled", name: "Egg, scrambled", p: 0.1, c: 0.016, f: 0.11, fi: 0, serving: 50, unit: "egg", unitStep: 0.5, minG: 50, softMaxG: 300, hardMaxG: 400, micros: { na: 1.45, k: 1.32, ca: 0.66, fe: 0.014, vc: 0, vd: 0.02 } },
    { id: "egg_fried", name: "Egg, fried", p: 0.136, c: 0.008, f: 0.148, fi: 0, serving: 50, unit: "egg", unitStep: 1, minG: 50, softMaxG: 200, hardMaxG: 300, micros: { na: 2.07, k: 1.32, ca: 0.58, fe: 0.018, vc: 0, vd: 0.022 } },
    { id: "egg_white", name: "Egg white", p: 0.109, c: 0.007, f: 0.002, fi: 0, serving: 33, unit: "egg white", unitStep: 0.5, minG: 33, softMaxG: 300, hardMaxG: 450, micros: { na: 1.66, k: 1.63, ca: 0.07, fe: 0.0008, vc: 0, vd: 0 } },
    { id: "chicken_breast_cooked", name: "Chicken breast, cooked", p: 0.31, c: 0, f: 0.036, fi: 0, minG: 60, softMaxG: 300, hardMaxG: 420, micros: { na: 0.74, k: 2.56, ca: 0.15, fe: 0.0104, vc: 0, vd: 0 } },
    { id: "ground_beef_93_cooked", name: "Ground beef 93% lean, cooked", p: 0.26, c: 0, f: 0.1, fi: 0, minG: 60, softMaxG: 280, hardMaxG: 400, micros: { na: 0.72, k: 3.18, ca: 0.18, fe: 0.026, vc: 0, vd: 0 } },
    { id: "deli_turkey_sliced", name: "Deli turkey, sliced", p: 0.179, c: 0.036, f: 0.018, fi: 0, serving: 28, unit: "slice", unitStep: 1, minG: 56, softMaxG: 196, hardMaxG: 252, micros: { na: 8.5, k: 2.5, ca: 0.1, fe: 0.008, vc: 0, vd: 0 } },
    { id: "greek_yogurt_nonfat", name: "Greek yogurt, plain, nonfat", p: 0.1, c: 0.036, f: 0.004, fi: 0, serving: 170, unit: "cup", unitStep: 0.5, minG: 85, softMaxG: 340, hardMaxG: 510, micros: { na: 0.36, k: 1.41, ca: 1.1, fe: 0.0007, vc: 0, vd: 0 } },
    // Broad staple coverage beyond the USDA foundation list: cooked/common
    // forms athletes actually log, with fiber + micro estimates and portion
    // metadata. Values are typical USDA/label figures per gram.
    { id: "salmon_cooked", name: "Salmon, cooked", p: 0.22, c: 0, f: 0.12, fi: 0, minG: 80, softMaxG: 220, hardMaxG: 340, micros: { na: 0.59, k: 3.6, ca: 0.11, fe: 0.009, vc: 0, vd: 0.11 } },
    { id: "tuna_canned_water", name: "Tuna, canned in water, drained", p: 0.26, c: 0, f: 0.01, fi: 0, serving: 145, unit: "can", unitStep: 0.5, minG: 70, softMaxG: 145, hardMaxG: 290, micros: { na: 3.6, k: 2.4, ca: 0.11, fe: 0.01, vc: 0, vd: 0.02 } },
    { id: "shrimp_cooked", name: "Shrimp, cooked", p: 0.24, c: 0.002, f: 0.003, fi: 0, minG: 60, softMaxG: 200, hardMaxG: 300, micros: { na: 4.0, k: 2.6, ca: 0.7, fe: 0.005, vc: 0, vd: 0 } },
    { id: "turkey_breast_cooked", name: "Turkey breast, cooked", p: 0.29, c: 0, f: 0.02, fi: 0, minG: 60, softMaxG: 300, hardMaxG: 420, micros: { na: 0.63, k: 3.0, ca: 0.1, fe: 0.012, vc: 0, vd: 0 } },
    { id: "pork_tenderloin_cooked", name: "Pork tenderloin, cooked", p: 0.26, c: 0, f: 0.06, fi: 0, minG: 60, softMaxG: 280, hardMaxG: 400, micros: { na: 0.55, k: 4.2, ca: 0.06, fe: 0.012, vc: 0, vd: 0.005 } },
    { id: "ground_turkey_93_cooked", name: "Ground turkey 93% lean, cooked", p: 0.26, c: 0, f: 0.1, fi: 0, minG: 60, softMaxG: 280, hardMaxG: 400, micros: { na: 0.8, k: 3.0, ca: 0.15, fe: 0.015, vc: 0, vd: 0 } },
    { id: "tofu_extra_firm", name: "Tofu, extra firm", p: 0.1, c: 0.02, f: 0.05, fi: 0.01, minG: 50, softMaxG: 200, hardMaxG: 300, micros: { na: 0.15, k: 1.2, ca: 3.0, fe: 0.015, vc: 0, vd: 0 } },
    { id: "tempeh", name: "Tempeh", p: 0.19, c: 0.09, f: 0.11, fi: 0.04, serving: 85, unit: "serving", unitStep: 0.5, minG: 43, softMaxG: 130, hardMaxG: 200, micros: { na: 0.09, k: 4.1, ca: 1.1, fe: 0.027, vc: 0, vd: 0 } },
    { id: "edamame_shelled", name: "Edamame, shelled", p: 0.11, c: 0.09, f: 0.05, fi: 0.05, serving: 155, unit: "cup", unitStep: 0.5, minG: 50, softMaxG: 180, hardMaxG: 280, micros: { na: 0.06, k: 4.4, ca: 0.63, fe: 0.021, vc: 0.06, vd: 0 } },
    { id: "lentils_cooked", name: "Lentils, cooked", p: 0.09, c: 0.2, f: 0.004, fi: 0.079, minG: 60, softMaxG: 220, hardMaxG: 340, micros: { na: 0.02, k: 3.7, ca: 0.19, fe: 0.033, vc: 0.015, vd: 0 } },
    { id: "cottage_cheese_lowfat", name: "Cottage cheese, low-fat", p: 0.12, c: 0.034, f: 0.01, fi: 0, serving: 113, unit: "cup", unitStep: 0.5, minG: 60, softMaxG: 226, hardMaxG: 340, micros: { na: 3.1, k: 1.0, ca: 0.61, fe: 0.001, vc: 0, vd: 0 } },
    { id: "skyr_plain", name: "Skyr, plain", p: 0.11, c: 0.04, f: 0.002, fi: 0, serving: 170, unit: "cup", unitStep: 0.5, minG: 85, softMaxG: 340, hardMaxG: 510, micros: { na: 0.5, k: 1.5, ca: 1.2, fe: 0.001, vc: 0, vd: 0 } },
    { id: "plant_protein_powder", name: "Plant protein powder", p: 0.75, c: 0.1, f: 0.06, fi: 0.03, serving: 35, unit: "scoop", unitStep: 1, minG: 35, softMaxG: 70, hardMaxG: 105, micros: { na: 8.0, k: 1.0, ca: 0.5, fe: 0.15, vc: 0, vd: 0 } },
    { id: "casein_protein_powder", name: "Casein protein powder", p: 0.8, c: 0.05, f: 0.02, fi: 0, serving: 33, unit: "scoop", unitStep: 1, minG: 33, softMaxG: 66, hardMaxG: 99, micros: { na: 6.0, k: 3.0, ca: 12.0, fe: 0.005, vc: 0, vd: 0 } },
    { id: "collagen_peptides", name: "Collagen peptides", p: 0.9, c: 0, f: 0, fi: 0, serving: 20, unit: "scoop", unitStep: 1, minG: 20, softMaxG: 40, hardMaxG: 60, micros: { na: 3.0, k: 0, ca: 0.2, fe: 0, vc: 0, vd: 0 } },
    { id: "protein_bar", name: "Protein bar", p: 0.32, c: 0.4, f: 0.15, fi: 0.1, serving: 60, unit: "bar", unitStep: 0.5, minG: 30, softMaxG: 60, hardMaxG: 120, micros: { na: 3.5, k: 2.0, ca: 2.0, fe: 0.03, vc: 0, vd: 0.01 } },
  ],
  carb: [
    { id: "bagel_plain", name: "Bagel, plain", p: 0.095, c: 0.505, f: 0.014, fi: 0.019, serving: 105, unit: "bagel", unitStep: 1, minG: 53, softMaxG: 105, hardMaxG: 210, micros: { na: 4.48, k: 1.1, ca: 0.6, fe: 0.032, vc: 0, vd: 0 } },
    { id: "flour_tortilla", name: "Flour tortilla (large wrap)", p: 0.08, c: 0.5, f: 0.07, fi: 0.03, serving: 95, unit: "tortilla", unitStep: 1, minG: 48, softMaxG: 95, hardMaxG: 143, micros: { na: 5.8, k: 1.2, ca: 0.9, fe: 0.02, vc: 0, vd: 0 } },
    // High-fiber wrap: ~60g tortilla, ~6g protein / 19g carbs of which
    // ~12g is fiber / 2.4g fat. Carbs are total carbs (incl. fiber),
    // matching how every other food here is counted.
    { id: "high_fiber_tortilla", name: "Tortilla, high-fiber (wrap)", p: 0.1, c: 0.32, f: 0.04, fi: 0.2, serving: 60, unit: "tortilla", unitStep: 1, minG: 30, softMaxG: 60, hardMaxG: 120, micros: { na: 6.0, k: 1.5, ca: 1.5, fe: 0.02, vc: 0, vd: 0 } },
    // Hero flour tortilla, label values per 44g tortilla: 80 cal, 5g
    // protein, 19g carbs, 2g fat, ~11g fiber. Whole tortillas only
    // (unitStep 1 is hard-enforced by the solver -- never 2.75 wraps).
    { id: "hero_flour_tortilla", name: "Hero flour tortilla", p: 0.114, c: 0.432, f: 0.045, fi: 0.25, serving: 44, unit: "tortilla", unitStep: 1, minG: 44, softMaxG: 88, hardMaxG: 132, micros: { na: 4.3, k: 1.5, ca: 1.0, fe: 0.02, vc: 0, vd: 0 } },
    { id: "rice_krispie_treat", name: "Rice Krispie treat", p: 0.045, c: 0.773, f: 0.091, fi: 0, serving: 22, unit: "treat", unitStep: 1, minG: 11, softMaxG: 44, hardMaxG: 66, micros: { na: 4.77, k: 0.3, ca: 0.2, fe: 0.025, vc: 0, vd: 0 } },
    { id: "rice_krispies_cereal", name: "Rice Krispies cereal", p: 0.075, c: 0.875, f: 0, fi: 0, serving: 40, unit: "serving", unitStep: 0.5, minG: 20, softMaxG: 90, hardMaxG: 140, micros: { na: 6.75, k: 0.3, ca: 0, fe: 0.2, vc: 0, vd: 0.05 } },
    { id: "oats_rolled_dry", name: "Oats, rolled, dry", p: 0.132, c: 0.676, f: 0.069, fi: 0.101, serving: 40, unit: "serving", unitStep: 0.5, minG: 20, softMaxG: 100, hardMaxG: 160, micros: { na: 0.02, k: 4.29, ca: 0.54, fe: 0.047, vc: 0, vd: 0 } },
    { id: "rice_white_cooked", name: "Rice, white, cooked", p: 0.027, c: 0.28, f: 0.003, fi: 0.004, minG: 60, softMaxG: 350, hardMaxG: 500, micros: { na: 0.01, k: 0.35, ca: 0.1, fe: 0.002, vc: 0, vd: 0 } },
    { id: "basmati_rice_cooked", name: "Basmati rice, cooked", p: 0.025, c: 0.26, f: 0.003, fi: 0.005, minG: 60, softMaxG: 320, hardMaxG: 450, micros: { na: 0.01, k: 0.35, ca: 0.1, fe: 0.002, vc: 0, vd: 0 } },
    { id: "potato_cooked", name: "Potato, cooked", p: 0.02, c: 0.21, f: 0.001, fi: 0.022, serving: 150, unit: "potato", unitStep: 0.5, minG: 75, softMaxG: 350, hardMaxG: 500, micros: { na: 0.06, k: 4.21, ca: 0.12, fe: 0.008, vc: 0.13, vd: 0 } },
    // Produce caps: fruit/veg portions stay plate-sized (soft cap is a
    // normal serving, hard cap ~1.5-2 servings) instead of absorbing a
    // whole meal's carbs at 400g+.
    { id: "banana", name: "Banana", p: 0.011, c: 0.228, f: 0.003, fi: 0.026, serving: 118, unit: "banana", unitStep: 1, minG: 59, softMaxG: 118, hardMaxG: 236, sizes: [{ label: "small", grams: 101 }, { label: "medium", grams: 118 }, { label: "large", grams: 136 }], micros: { na: 0.01, k: 3.58, ca: 0.05, fe: 0.0026, vc: 0.087, vd: 0 } },
    { id: "apple_raw", name: "Apple, raw", p: 0.003, c: 0.138, f: 0.002, fi: 0.024, serving: 182, unit: "apple", unitStep: 1, minG: 91, softMaxG: 182, hardMaxG: 364, sizes: [{ label: "small", grams: 149 }, { label: "medium", grams: 182 }, { label: "large", grams: 223 }], micros: { na: 0.01, k: 1.07, ca: 0.06, fe: 0.0012, vc: 0.046, vd: 0 } },
    { id: "strawberries_raw", name: "Strawberries, raw", p: 0.007, c: 0.077, f: 0.003, fi: 0.02, minG: 50, softMaxG: 150, hardMaxG: 250, micros: { na: 0.01, k: 1.53, ca: 0.16, fe: 0.0041, vc: 0.588, vd: 0 } },
    { id: "peas_green_cooked", name: "Peas, green, cooked", p: 0.054, c: 0.156, f: 0.003, fi: 0.055, minG: 40, softMaxG: 150, hardMaxG: 210, micros: { na: 0.05, k: 2.44, ca: 0.25, fe: 0.015, vc: 0.4, vd: 0 } },
    // Frozen sweet peas (Publix-style bag): ~85g serving, fiber ~0.05/g.
    { id: "peas_sweet_frozen", name: "Peas, sweet, frozen", p: 0.054, c: 0.145, f: 0.004, fi: 0.05, minG: 40, softMaxG: 150, hardMaxG: 210, micros: { na: 0.05, k: 2.44, ca: 0.25, fe: 0.015, vc: 0.4, vd: 0 } },
    { id: "broccoli_raw", name: "Broccoli, raw", p: 0.028, c: 0.066, f: 0.004, fi: 0.026, minG: 40, softMaxG: 250, hardMaxG: 350, micros: { na: 0.33, k: 3.16, ca: 0.47, fe: 0.0073, vc: 0.89, vd: 0 } },
    { id: "cantaloupe_raw", name: "Cantaloupe, raw", p: 0.008, c: 0.082, f: 0.002, fi: 0.009, serving: 160, unit: "cup", unitStep: 0.5, minG: 80, softMaxG: 160, hardMaxG: 200, micros: { na: 0.16, k: 2.67, ca: 0.09, fe: 0.0021, vc: 0.367, vd: 0 } },
    { id: "pasta_cooked", name: "Pasta, cooked", p: 0.058, c: 0.31, f: 0.009, fi: 0.018, minG: 80, softMaxG: 320, hardMaxG: 480, micros: { na: 0.06, k: 0.44, ca: 0.07, fe: 0.005, vc: 0, vd: 0 } },
    { id: "quinoa_cooked", name: "Quinoa, cooked", p: 0.044, c: 0.21, f: 0.019, fi: 0.028, minG: 60, softMaxG: 260, hardMaxG: 400, micros: { na: 0.07, k: 1.72, ca: 0.17, fe: 0.015, vc: 0, vd: 0 } },
    { id: "brown_rice_cooked", name: "Brown rice, cooked", p: 0.026, c: 0.235, f: 0.009, fi: 0.018, minG: 60, softMaxG: 320, hardMaxG: 450, micros: { na: 0.04, k: 0.79, ca: 0.1, fe: 0.005, vc: 0, vd: 0 } },
    { id: "jasmine_rice_cooked", name: "Jasmine rice, cooked", p: 0.027, c: 0.28, f: 0.003, fi: 0.004, minG: 60, softMaxG: 340, hardMaxG: 480, micros: { na: 0.01, k: 0.35, ca: 0.1, fe: 0.002, vc: 0, vd: 0 } },
    { id: "cream_of_rice_dry", name: "Cream of rice, dry", p: 0.06, c: 0.8, f: 0.005, fi: 0.01, serving: 45, unit: "serving", unitStep: 0.5, minG: 23, softMaxG: 90, hardMaxG: 140, micros: { na: 0.5, k: 0.5, ca: 0.5, fe: 0.1, vc: 0, vd: 0 } },
    { id: "whole_wheat_bread", name: "Bread, whole wheat (slice)", p: 0.13, c: 0.41, f: 0.04, fi: 0.07, serving: 43, unit: "slice", unitStep: 0.5, minG: 22, softMaxG: 86, hardMaxG: 172, micros: { na: 4.0, k: 2.5, ca: 1.0, fe: 0.025, vc: 0, vd: 0 } },
    { id: "white_bread", name: "Bread, white (slice)", p: 0.09, c: 0.49, f: 0.03, fi: 0.027, serving: 25, unit: "slice", unitStep: 0.5, minG: 25, softMaxG: 75, hardMaxG: 150, micros: { na: 4.9, k: 1.2, ca: 1.4, fe: 0.036, vc: 0, vd: 0 } },
    { id: "english_muffin", name: "English muffin", p: 0.09, c: 0.44, f: 0.02, fi: 0.03, serving: 57, unit: "muffin", unitStep: 0.5, minG: 29, softMaxG: 57, hardMaxG: 114, micros: { na: 4.7, k: 1.2, ca: 1.7, fe: 0.025, vc: 0, vd: 0 } },
    { id: "corn_tortilla", name: "Corn tortilla", p: 0.057, c: 0.44, f: 0.029, fi: 0.064, serving: 26, unit: "tortilla", unitStep: 1, minG: 26, softMaxG: 78, hardMaxG: 130, micros: { na: 0.2, k: 1.9, ca: 0.8, fe: 0.012, vc: 0, vd: 0 } },
    { id: "sweet_potato_cooked", name: "Sweet potato, cooked", p: 0.02, c: 0.21, f: 0.001, fi: 0.033, serving: 130, unit: "potato", unitStep: 0.5, minG: 65, softMaxG: 300, hardMaxG: 450, micros: { na: 0.36, k: 4.75, ca: 0.38, fe: 0.006, vc: 0.19, vd: 0 } },
    { id: "granola", name: "Granola", p: 0.1, c: 0.64, f: 0.2, fi: 0.07, serving: 55, unit: "serving", unitStep: 0.5, minG: 28, softMaxG: 90, hardMaxG: 150, micros: { na: 0.3, k: 5.0, ca: 0.8, fe: 0.04, vc: 0, vd: 0 } },
    { id: "black_beans_cooked", name: "Black beans, cooked", p: 0.089, c: 0.237, f: 0.005, fi: 0.087, minG: 60, softMaxG: 220, hardMaxG: 340, micros: { na: 0.02, k: 3.55, ca: 0.27, fe: 0.021, vc: 0, vd: 0 } },
    { id: "chickpeas_cooked", name: "Chickpeas, cooked", p: 0.089, c: 0.27, f: 0.026, fi: 0.076, minG: 60, softMaxG: 220, hardMaxG: 340, micros: { na: 0.07, k: 2.9, ca: 0.49, fe: 0.029, vc: 0.04, vd: 0 } },
    { id: "milk_whole", name: "Milk, whole", p: 0.032, c: 0.048, f: 0.033, fi: 0, serving: 240, unit: "cup", unitStep: 0.5, minG: 120, softMaxG: 240, hardMaxG: 480, micros: { na: 0.43, k: 1.5, ca: 1.13, fe: 0.0003, vc: 0, vd: 0.012 } },
    { id: "milk_skim", name: "Milk, skim", p: 0.034, c: 0.05, f: 0.001, fi: 0, serving: 240, unit: "cup", unitStep: 0.5, minG: 120, softMaxG: 240, hardMaxG: 480, micros: { na: 0.42, k: 1.56, ca: 1.22, fe: 0.0003, vc: 0, vd: 0.012 } },
    { id: "orange_juice", name: "Orange juice", p: 0.007, c: 0.104, f: 0.002, fi: 0.002, serving: 240, unit: "cup", unitStep: 0.5, minG: 120, softMaxG: 240, hardMaxG: 480, micros: { na: 0.02, k: 2.0, ca: 0.11, fe: 0.002, vc: 0.5, vd: 0 } },
    { id: "sports_drink", name: "Sports drink", p: 0, c: 0.06, f: 0, fi: 0, serving: 360, unit: "bottle", unitStep: 0.5, minG: 180, softMaxG: 360, hardMaxG: 720, micros: { na: 0.46, k: 0.12, ca: 0, fe: 0, vc: 0, vd: 0 } },
    { id: "dextrose_powder", name: "Dextrose powder", p: 0, c: 1.0, f: 0, fi: 0, serving: 30, unit: "scoop", unitStep: 0.5, minG: 15, softMaxG: 60, hardMaxG: 100, micros: { na: 0, k: 0, ca: 0, fe: 0, vc: 0, vd: 0 } },
    { id: "maltodextrin_powder", name: "Maltodextrin powder", p: 0, c: 0.95, f: 0, fi: 0, serving: 30, unit: "scoop", unitStep: 0.5, minG: 15, softMaxG: 60, hardMaxG: 100, micros: { na: 0.2, k: 0, ca: 0, fe: 0, vc: 0, vd: 0 } },
    { id: "honey", name: "Honey", p: 0.003, c: 0.824, f: 0, fi: 0, serving: 21, unit: "tbsp", unitStep: 0.5, minG: 10, softMaxG: 30, hardMaxG: 60, micros: { na: 0.04, k: 0.52, ca: 0.06, fe: 0.004, vc: 0.005, vd: 0 } },
    { id: "maple_syrup", name: "Maple syrup", p: 0, c: 0.67, f: 0, fi: 0, serving: 20, unit: "tbsp", unitStep: 0.5, minG: 10, softMaxG: 30, hardMaxG: 60, micros: { na: 0.12, k: 2.12, ca: 1.02, fe: 0.001, vc: 0, vd: 0 } },
    { id: "jam_fruit", name: "Jam, fruit", p: 0.004, c: 0.65, f: 0, fi: 0.01, serving: 20, unit: "tbsp", unitStep: 0.5, minG: 10, softMaxG: 30, hardMaxG: 60, micros: { na: 0.32, k: 0.77, ca: 0.2, fe: 0.005, vc: 0.09, vd: 0 } },
    { id: "blueberries_raw", name: "Blueberries, raw", p: 0.007, c: 0.145, f: 0.003, fi: 0.024, minG: 50, softMaxG: 150, hardMaxG: 250, micros: { na: 0.01, k: 0.77, ca: 0.06, fe: 0.0028, vc: 0.098, vd: 0 } },
    { id: "raspberries_raw", name: "Raspberries, raw", p: 0.012, c: 0.12, f: 0.007, fi: 0.065, minG: 50, softMaxG: 150, hardMaxG: 250, micros: { na: 0.01, k: 1.51, ca: 0.25, fe: 0.0069, vc: 0.26, vd: 0 } },
    { id: "mango_raw", name: "Mango, raw", p: 0.008, c: 0.15, f: 0.004, fi: 0.016, serving: 165, unit: "cup", unitStep: 0.5, minG: 80, softMaxG: 200, hardMaxG: 330, micros: { na: 0.01, k: 1.68, ca: 0.11, fe: 0.0016, vc: 0.364, vd: 0 } },
    { id: "pineapple_raw", name: "Pineapple, raw", p: 0.005, c: 0.13, f: 0.001, fi: 0.014, minG: 80, softMaxG: 200, hardMaxG: 320, micros: { na: 0.01, k: 1.09, ca: 0.13, fe: 0.0029, vc: 0.478, vd: 0 } },
    { id: "orange_raw", name: "Orange, raw", p: 0.009, c: 0.118, f: 0.001, fi: 0.024, serving: 131, unit: "orange", unitStep: 1, minG: 65, softMaxG: 131, hardMaxG: 262, micros: { na: 0, k: 1.81, ca: 0.4, fe: 0.001, vc: 0.53, vd: 0 } },
    { id: "grapes_raw", name: "Grapes, raw", p: 0.007, c: 0.181, f: 0.002, fi: 0.009, minG: 80, softMaxG: 200, hardMaxG: 300, micros: { na: 0.02, k: 1.91, ca: 0.1, fe: 0.0036, vc: 0.032, vd: 0 } },
    { id: "pear_raw", name: "Pear, raw", p: 0.004, c: 0.152, f: 0.001, fi: 0.031, serving: 178, unit: "pear", unitStep: 1, minG: 89, softMaxG: 178, hardMaxG: 356, micros: { na: 0.01, k: 1.16, ca: 0.09, fe: 0.0018, vc: 0.043, vd: 0 } },
    { id: "watermelon_raw", name: "Watermelon, raw", p: 0.006, c: 0.076, f: 0.002, fi: 0.004, minG: 100, softMaxG: 300, hardMaxG: 450, micros: { na: 0.01, k: 1.12, ca: 0.07, fe: 0.0024, vc: 0.081, vd: 0 } },
    { id: "dates_dried", name: "Dates, dried", p: 0.018, c: 0.75, f: 0.001, fi: 0.08, serving: 24, unit: "date", unitStep: 1, minG: 24, softMaxG: 72, hardMaxG: 120, micros: { na: 0.01, k: 6.96, ca: 0.64, fe: 0.01, vc: 0, vd: 0 } },
    { id: "raisins", name: "Raisins", p: 0.03, c: 0.79, f: 0.005, fi: 0.037, serving: 43, unit: "serving", unitStep: 0.5, minG: 22, softMaxG: 60, hardMaxG: 100, micros: { na: 0.11, k: 7.49, ca: 0.5, fe: 0.019, vc: 0.023, vd: 0 } },
    { id: "carrots_raw", name: "Carrots, raw", p: 0.009, c: 0.096, f: 0.002, fi: 0.028, minG: 40, softMaxG: 150, hardMaxG: 250, micros: { na: 0.69, k: 3.2, ca: 0.33, fe: 0.003, vc: 0.059, vd: 0 } },
    { id: "green_beans_cooked", name: "Green beans, cooked", p: 0.018, c: 0.07, f: 0.002, fi: 0.027, minG: 50, softMaxG: 200, hardMaxG: 300, micros: { na: 0.01, k: 1.5, ca: 0.37, fe: 0.01, vc: 0.1, vd: 0 } },
    { id: "spinach_raw", name: "Spinach, raw", p: 0.029, c: 0.036, f: 0.004, fi: 0.022, minG: 30, softMaxG: 100, hardMaxG: 200, micros: { na: 0.79, k: 5.58, ca: 0.99, fe: 0.027, vc: 0.28, vd: 0 } },
    { id: "bell_pepper_raw", name: "Bell pepper, raw", p: 0.01, c: 0.06, f: 0.003, fi: 0.021, minG: 30, softMaxG: 120, hardMaxG: 200, micros: { na: 0.04, k: 2.11, ca: 0.07, fe: 0.0043, vc: 1.28, vd: 0 } },
    { id: "cucumber_raw", name: "Cucumber, raw", p: 0.007, c: 0.036, f: 0.001, fi: 0.005, minG: 30, softMaxG: 150, hardMaxG: 250, micros: { na: 0.02, k: 1.47, ca: 0.16, fe: 0.0028, vc: 0.028, vd: 0 } },
    { id: "corn_cooked", name: "Corn, cooked", p: 0.034, c: 0.19, f: 0.015, fi: 0.027, minG: 50, softMaxG: 200, hardMaxG: 320, micros: { na: 0.15, k: 2.7, ca: 0.02, fe: 0.005, vc: 0.057, vd: 0 } },
  ],
  fat: [
    { id: "olive_oil", name: "Olive oil", p: 0, c: 0, f: 1.0, fi: 0, serving: 14, unit: "tbsp", unitStep: 0.5, minG: 5, softMaxG: 30, hardMaxG: 50, micros: { na: 0.02, k: 0.01, ca: 0.01, fe: 0.0006, vc: 0, vd: 0 } },
    { id: "walnuts", name: "Walnuts", p: 0.152, c: 0.137, f: 0.652, fi: 0.067, serving: 28, unit: "oz", unitStep: 0.5, minG: 14, softMaxG: 60, hardMaxG: 90, micros: { na: 0.02, k: 4.41, ca: 0.98, fe: 0.029, vc: 0.013, vd: 0 } },
    { id: "peanut_butter", name: "Peanut butter", p: 0.25, c: 0.2, f: 0.5, fi: 0.06, serving: 32, unit: "serving", unitStep: 0.5, minG: 16, softMaxG: 65, hardMaxG: 100, micros: { na: 4.59, k: 6.49, ca: 0.43, fe: 0.019, vc: 0, vd: 0 } },
    // Condiment, not a fat source: hard cap at one 30g serving.
    { id: "honey_mustard", name: "Honey mustard sauce", p: 0.01, c: 0.23, f: 0.3, fi: 0, serving: 30, unit: "serving", unitStep: 0.5, minG: 10, softMaxG: 20, hardMaxG: 30, micros: { na: 8.0, k: 0.6, ca: 0.2, fe: 0.005, vc: 0, vd: 0 } },
    { id: "avocado_raw", name: "Avocado, raw", p: 0.02, c: 0.09, f: 0.15, fi: 0.067, serving: 150, unit: "avocado", unitStep: 0.5, minG: 50, softMaxG: 150, hardMaxG: 300, micros: { na: 0.07, k: 4.85, ca: 0.12, fe: 0.0055, vc: 0.1, vd: 0 } },
    { id: "almonds", name: "Almonds", p: 0.21, c: 0.22, f: 0.5, fi: 0.125, serving: 28, unit: "oz", unitStep: 0.5, minG: 14, softMaxG: 56, hardMaxG: 84, micros: { na: 0.01, k: 7.33, ca: 2.69, fe: 0.037, vc: 0, vd: 0 } },
    { id: "cashews", name: "Cashews", p: 0.18, c: 0.3, f: 0.44, fi: 0.033, serving: 28, unit: "oz", unitStep: 0.5, minG: 14, softMaxG: 56, hardMaxG: 84, micros: { na: 0.12, k: 6.6, ca: 0.37, fe: 0.067, vc: 0.005, vd: 0 } },
    { id: "chia_seeds", name: "Chia seeds", p: 0.17, c: 0.42, f: 0.31, fi: 0.34, serving: 28, unit: "serving", unitStep: 0.5, minG: 14, softMaxG: 42, hardMaxG: 60, micros: { na: 0.16, k: 4.07, ca: 6.31, fe: 0.077, vc: 0.016, vd: 0 } },
    { id: "flaxseed_ground", name: "Flaxseed, ground", p: 0.18, c: 0.29, f: 0.42, fi: 0.27, serving: 13, unit: "tbsp", unitStep: 0.5, minG: 7, softMaxG: 30, hardMaxG: 45, micros: { na: 0.3, k: 8.13, ca: 2.55, fe: 0.057, vc: 0.006, vd: 0 } },
    { id: "almond_butter", name: "Almond butter", p: 0.21, c: 0.19, f: 0.56, fi: 0.1, serving: 32, unit: "serving", unitStep: 0.5, minG: 16, softMaxG: 64, hardMaxG: 96, micros: { na: 0.7, k: 7.5, ca: 3.5, fe: 0.04, vc: 0, vd: 0 } },
    { id: "tahini", name: "Tahini", p: 0.17, c: 0.21, f: 0.53, fi: 0.09, serving: 30, unit: "serving", unitStep: 0.5, minG: 15, softMaxG: 60, hardMaxG: 90, micros: { na: 0.35, k: 4.14, ca: 4.26, fe: 0.09, vc: 0, vd: 0 } },
    { id: "hummus", name: "Hummus", p: 0.08, c: 0.14, f: 0.096, fi: 0.06, serving: 30, unit: "serving", unitStep: 0.5, minG: 15, softMaxG: 80, hardMaxG: 120, micros: { na: 3.8, k: 2.3, ca: 0.38, fe: 0.024, vc: 0, vd: 0 } },
    { id: "butter", name: "Butter", p: 0.009, c: 0.001, f: 0.81, fi: 0, serving: 14, unit: "tbsp", unitStep: 0.5, minG: 5, softMaxG: 28, hardMaxG: 45, micros: { na: 6.43, k: 0.24, ca: 0.24, fe: 0.0002, vc: 0, vd: 0.015 } },
    { id: "coconut_oil", name: "Coconut oil", p: 0, c: 0, f: 1.0, fi: 0, serving: 14, unit: "tbsp", unitStep: 0.5, minG: 5, softMaxG: 28, hardMaxG: 45, micros: { na: 0, k: 0, ca: 0, fe: 0, vc: 0, vd: 0 } },
    { id: "cheddar_cheese", name: "Cheddar cheese", p: 0.25, c: 0.001, f: 0.33, fi: 0, serving: 28, unit: "slice", unitStep: 0.5, minG: 14, softMaxG: 56, hardMaxG: 84, micros: { na: 6.21, k: 0.98, ca: 7.21, fe: 0.0068, vc: 0, vd: 0.006 } },
    { id: "mozzarella_cheese", name: "Mozzarella cheese", p: 0.22, c: 0.022, f: 0.22, fi: 0, serving: 28, unit: "slice", unitStep: 0.5, minG: 14, softMaxG: 56, hardMaxG: 84, micros: { na: 6.27, k: 0.76, ca: 5.05, fe: 0.0025, vc: 0, vd: 0.004 } },
    { id: "cream_cheese", name: "Cream cheese", p: 0.06, c: 0.04, f: 0.34, fi: 0, serving: 30, unit: "serving", unitStep: 0.5, minG: 15, softMaxG: 60, hardMaxG: 90, micros: { na: 3.21, k: 1.32, ca: 0.98, fe: 0.001, vc: 0, vd: 0.002 } },
    { id: "mayonnaise", name: "Mayonnaise", p: 0.01, c: 0.01, f: 0.75, fi: 0, serving: 14, unit: "tbsp", unitStep: 0.5, minG: 7, softMaxG: 28, hardMaxG: 45, micros: { na: 6.35, k: 0.2, ca: 0.08, fe: 0.002, vc: 0, vd: 0.001 } },
    { id: "ranch_dressing", name: "Ranch dressing", p: 0.014, c: 0.055, f: 0.44, fi: 0, serving: 30, unit: "serving", unitStep: 0.5, minG: 10, softMaxG: 30, hardMaxG: 45, micros: { na: 6.0, k: 0.7, ca: 0.5, fe: 0.002, vc: 0, vd: 0 } },
    { id: "dark_chocolate", name: "Dark chocolate (70%)", p: 0.075, c: 0.46, f: 0.43, fi: 0.11, serving: 28, unit: "serving", unitStep: 0.5, minG: 14, softMaxG: 42, hardMaxG: 70, micros: { na: 0.2, k: 7.15, ca: 0.73, fe: 0.119, vc: 0, vd: 0 } },
  ],
  extra: [
    // Wrap/sandwich veg: slices, not whole produce -- 30-80g.
    { id: "tomato_raw", name: "Tomato, raw", p: 0.009, c: 0.039, f: 0.002, fi: 0.012, minG: 30, softMaxG: 60, hardMaxG: 80, micros: { na: 0.05, k: 2.37, ca: 0.1, fe: 0.0027, vc: 0.137, vd: 0 } },
    { id: "onion_raw", name: "Onion, raw", p: 0.011, c: 0.093, f: 0.001, fi: 0.017, minG: 30, softMaxG: 50, hardMaxG: 80, micros: { na: 0.04, k: 1.46, ca: 0.23, fe: 0.0021, vc: 0.074, vd: 0 } },
    // Condiments/garnishes: small hard caps so they season the plate
    // instead of becoming a macro source.
    { id: "salsa", name: "Salsa", p: 0.015, c: 0.07, f: 0.002, fi: 0.015, minG: 15, softMaxG: 60, hardMaxG: 100, micros: { na: 7.0, k: 2.7, ca: 0.24, fe: 0.004, vc: 0.04, vd: 0 } },
    { id: "ketchup", name: "Ketchup", p: 0.012, c: 0.26, f: 0.001, fi: 0.003, minG: 10, softMaxG: 30, hardMaxG: 45, micros: { na: 9.07, k: 2.81, ca: 0.15, fe: 0.0035, vc: 0.04, vd: 0 } },
    { id: "mustard_yellow", name: "Mustard, yellow", p: 0.037, c: 0.058, f: 0.033, fi: 0.04, minG: 5, softMaxG: 20, hardMaxG: 30, micros: { na: 11.0, k: 1.5, ca: 0.63, fe: 0.016, vc: 0, vd: 0 } },
    { id: "bbq_sauce", name: "BBQ sauce", p: 0.01, c: 0.4, f: 0.001, fi: 0.01, minG: 10, softMaxG: 30, hardMaxG: 60, micros: { na: 7.0, k: 1.8, ca: 0.3, fe: 0.008, vc: 0.01, vd: 0 } },
    { id: "hot_sauce", name: "Hot sauce", p: 0.005, c: 0.02, f: 0, fi: 0.005, minG: 5, softMaxG: 15, hardMaxG: 30, micros: { na: 20.0, k: 0.5, ca: 0.1, fe: 0.002, vc: 0.02, vd: 0 } },
    { id: "sriracha", name: "Sriracha", p: 0.019, c: 0.19, f: 0.009, fi: 0.01, minG: 5, softMaxG: 20, hardMaxG: 30, micros: { na: 21.0, k: 1.0, ca: 0.1, fe: 0.005, vc: 0.03, vd: 0 } },
    { id: "soy_sauce", name: "Soy sauce", p: 0.08, c: 0.05, f: 0, fi: 0.008, minG: 5, softMaxG: 15, hardMaxG: 30, micros: { na: 55.0, k: 4.35, ca: 0.33, fe: 0.015, vc: 0, vd: 0 } },
    { id: "pickles_dill", name: "Pickles, dill", p: 0.005, c: 0.02, f: 0.001, fi: 0.01, minG: 20, softMaxG: 60, hardMaxG: 100, micros: { na: 12.0, k: 1.17, ca: 0.57, fe: 0.0025, vc: 0.01, vd: 0 } },
    { id: "lettuce_raw", name: "Lettuce, raw", p: 0.014, c: 0.029, f: 0.002, fi: 0.013, minG: 20, softMaxG: 80, hardMaxG: 150, micros: { na: 0.28, k: 1.94, ca: 0.36, fe: 0.0086, vc: 0.092, vd: 0 } },
    // Restaurant items for "Type a meal" quick entry: published menu
    // nutrition per serving, marked estimated (actual portions vary).
    { id: "mcd_mcdouble", name: "McDonald's McDouble", p: 0.1517, c: 0.2276, f: 0.1379, fi: 0.0138, serving: 145, unit: "sandwich", unitStep: 0.5, minG: 72, softMaxG: 145, hardMaxG: 435, estimated: true },
    { id: "mcd_big_mac", name: "McDonald's Big Mac", p: 0.1142, c: 0.2055, f: 0.1553, fi: 0.0137, serving: 219, unit: "sandwich", unitStep: 0.5, minG: 110, softMaxG: 219, hardMaxG: 657, estimated: true },
    { id: "mcd_cheeseburger", name: "McDonald's Cheeseburger", p: 0.1316, c: 0.2632, f: 0.1053, fi: 0.0175, serving: 114, unit: "sandwich", unitStep: 0.5, minG: 57, softMaxG: 114, hardMaxG: 342, estimated: true },
    { id: "mcd_hamburger", name: "McDonald's Hamburger", p: 0.1132, c: 0.2830, f: 0.0849, fi: 0.0189, serving: 106, unit: "sandwich", unitStep: 0.5, minG: 53, softMaxG: 106, hardMaxG: 318, estimated: true },
    { id: "mcd_mcchicken", name: "McDonald's McChicken", p: 0.0979, c: 0.2727, f: 0.1469, fi: 0.0140, serving: 143, unit: "sandwich", unitStep: 0.5, minG: 72, softMaxG: 143, hardMaxG: 429, estimated: true },
    { id: "mcd_nugget", name: "McDonald's Chicken McNugget", p: 0.1437, c: 0.1562, f: 0.1562, fi: 0.0000, serving: 16, unit: "nugget", unitStep: 0.5, minG: 8, softMaxG: 16, hardMaxG: 48, estimated: true },
    { id: "mcd_fries_small", name: "McDonald's fries, small", p: 0.0423, c: 0.4085, f: 0.1549, fi: 0.0423, serving: 71, unit: "small fries", unitStep: 0.5, minG: 36, softMaxG: 71, hardMaxG: 213, estimated: true },
    { id: "mcd_fries_medium", name: "McDonald's fries, medium", p: 0.0404, c: 0.4343, f: 0.1515, fi: 0.0404, serving: 99, unit: "medium fries", unitStep: 0.5, minG: 50, softMaxG: 99, hardMaxG: 297, estimated: true },
    { id: "mcd_fries_large", name: "McDonald's fries, large", p: 0.0417, c: 0.4514, f: 0.1597, fi: 0.0417, serving: 144, unit: "large fries", unitStep: 0.5, minG: 72, softMaxG: 144, hardMaxG: 432, estimated: true },
    { id: "mcd_shake_small", name: "McDonald's milkshake, small", p: 0.0254, c: 0.1915, f: 0.0338, fi: 0.0028, serving: 355, unit: "small shake", unitStep: 0.5, minG: 178, softMaxG: 355, hardMaxG: 1065, estimated: true },
    { id: "mcd_shake_medium", name: "McDonald's milkshake, medium", p: 0.0211, c: 0.1818, f: 0.0317, fi: 0.0021, serving: 473, unit: "medium shake", unitStep: 0.5, minG: 236, softMaxG: 473, hardMaxG: 1419, estimated: true },
    { id: "mcd_shake_large", name: "McDonald's milkshake, large", p: 0.0211, c: 0.1831, f: 0.0324, fi: 0.0014, serving: 710, unit: "large shake", unitStep: 0.5, minG: 355, softMaxG: 710, hardMaxG: 2130, estimated: true },
    { id: "chipotle_white_rice", name: "Chipotle white rice", p: 0.0354, c: 0.3540, f: 0.0354, fi: 0.0088, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_brown_rice", name: "Chipotle brown rice", p: 0.0354, c: 0.3186, f: 0.0531, fi: 0.0177, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_black_beans", name: "Chipotle black beans", p: 0.0708, c: 0.1947, f: 0.0177, fi: 0.0708, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_pinto_beans", name: "Chipotle pinto beans", p: 0.0708, c: 0.1858, f: 0.0177, fi: 0.0708, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_barbacoa", name: "Chipotle barbacoa", p: 0.2124, c: 0.0177, f: 0.0619, fi: 0.0088, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_chicken", name: "Chipotle chicken", p: 0.2832, c: 0.0000, f: 0.0619, fi: 0.0000, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_steak", name: "Chipotle steak", p: 0.1858, c: 0.0088, f: 0.0531, fi: 0.0000, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_carnitas", name: "Chipotle carnitas", p: 0.2035, c: 0.0000, f: 0.1062, fi: 0.0000, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_sofritas", name: "Chipotle sofritas", p: 0.0708, c: 0.0796, f: 0.0885, fi: 0.0265, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_cheese", name: "Chipotle cheese", p: 0.2143, c: 0.0357, f: 0.2857, fi: 0.0000, serving: 28, unit: "serving", unitStep: 0.5, minG: 14, softMaxG: 28, hardMaxG: 84, estimated: true },
    { id: "chipotle_guacamole", name: "Chipotle guacamole", p: 0.0177, c: 0.0708, f: 0.1947, fi: 0.0531, serving: 113, unit: "serving", unitStep: 0.5, minG: 56, softMaxG: 113, hardMaxG: 339, estimated: true },
    { id: "chipotle_sour_cream", name: "Chipotle sour cream", p: 0.0351, c: 0.0351, f: 0.1754, fi: 0.0000, serving: 57, unit: "serving", unitStep: 0.5, minG: 28, softMaxG: 57, hardMaxG: 171, estimated: true },
    { id: "chipotle_queso", name: "Chipotle queso blanco", p: 0.0877, c: 0.0702, f: 0.1579, fi: 0.0000, serving: 57, unit: "serving", unitStep: 0.5, minG: 28, softMaxG: 57, hardMaxG: 171, estimated: true },
    { id: "chipotle_lettuce", name: "Chipotle lettuce", p: 0.0000, c: 0.0357, f: 0.0000, fi: 0.0357, serving: 28, unit: "serving", unitStep: 0.5, minG: 14, softMaxG: 28, hardMaxG: 84, estimated: true },
    { id: "chipotle_tomato_salsa", name: "Chipotle fresh tomato salsa", p: 0.0000, c: 0.0404, f: 0.0000, fi: 0.0101, serving: 99, unit: "serving", unitStep: 0.5, minG: 50, softMaxG: 99, hardMaxG: 297, estimated: true },
    { id: "chipotle_corn_salsa", name: "Chipotle roasted chili-corn salsa", p: 0.0303, c: 0.1616, f: 0.0202, fi: 0.0303, serving: 99, unit: "serving", unitStep: 0.5, minG: 50, softMaxG: 99, hardMaxG: 297, estimated: true },
    { id: "chipotle_fajita_veggies", name: "Chipotle fajita veggies", p: 0.0175, c: 0.0877, f: 0.0000, fi: 0.0175, serving: 57, unit: "serving", unitStep: 0.5, minG: 28, softMaxG: 57, hardMaxG: 171, estimated: true },
    { id: "cheese_pizza_slice", name: "Cheese pizza (mozzarella), large slice", p: 0.096, c: 0.288, f: 0.08, fi: 0.02, serving: 125, unit: "slice", unitStep: 0.5, minG: 62, softMaxG: 250, hardMaxG: 500, estimated: true },
    { id: "pepperoni_pizza_slice", name: "Pepperoni pizza (mozzarella), large slice", p: 0.104, c: 0.272, f: 0.104, fi: 0.02, serving: 125, unit: "slice", unitStep: 0.5, minG: 62, softMaxG: 250, hardMaxG: 500, estimated: true },
    { id: "chipotle_tortilla", name: "Chipotle burrito tortilla", p: 0.0825, c: 0.5155, f: 0.0928, fi: 0.0309, serving: 97, unit: "tortilla", unitStep: 0.5, minG: 48, softMaxG: 97, hardMaxG: 291, estimated: true },
  ],
};

// Multi-word search: every typed word must appear in the name, so
// "chicken breast" finds "Chicken, breast, boneless, skinless, raw".
export function matchesQuery(name, query) {
  const hay = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const tokens = String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.every((t) => hay.includes(t));
}

// USDA "carbs by difference" is negative for a few meats; macros can't be
// below zero, and fiber is missing from the generated table (defaults 0).
const clean = (f) => ({
  ...f,
  p: Math.max(0, Number(f.p) || 0),
  c: Math.max(0, Number(f.c) || 0),
  f: Math.max(0, Number(f.f) || 0),
  fi: Math.max(0, Number(f.fi) || 0),
});

// Curated staples are flagged so search can rank the plain fresh food
// (Tomato, raw) ahead of USDA/branded variants (canned, sauce, juice).
const curated = (list) => list.map((f) => clean({ ...f, curated: true }));

export const FOODS = {
  protein: [...curated(PACKAGED_EXCEPTIONS.protein), ...usdaFoods.protein.map(clean)],
  carb: [...curated(PACKAGED_EXCEPTIONS.carb), ...usdaFoods.carb.map(clean)],
  fat: [...curated(PACKAGED_EXCEPTIONS.fat), ...usdaFoods.fat.map(clean)],
  extra: [...curated(PACKAGED_EXCEPTIONS.extra), ...usdaFoods.extra.map(clean)],
};

// Displayable size options for unit produce (banana small/medium/large),
// e.g. "small 101g · medium 118g · large 136g". Empty string when the
// food carries no size metadata.
export function foodSizesLabel(food) {
  if (!Array.isArray(food?.sizes) || !food.sizes.length) return "";
  return food.sizes.map((s) => `${s.label} ${s.grams}g`).join(" · ");
}

const normalizeName = (name) =>
  String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Processed forms a generic query ("tomato") almost never means; they
// only rank well when the query itself asks for them ("tomato sauce").
const PROCESSED_WORDS = [
  "canned", "sauce", "paste", "juice", "puree", "soup", "ketchup",
  "dried", "powder", "concentrate", "pickled", "jam", "jelly",
];

// Rank search results so a generic query surfaces the plain staple first:
// exact/prefix name match, curated before USDA/branded, fresh/raw ahead
// of canned/sauce/paste/juice (unless queried), shorter (more specific)
// names ahead of long USDA descriptions. Stable for equal scores.
export function rankFoods(list, query) {
  const q = normalizeName(query);
  if (!q) return [...list];
  const qTokens = q.split(" ");
  const score = (food) => {
    const name = normalizeName(food?.name);
    const tokens = name.split(" ");
    let s = 0;
    if (name === q) s += 160;
    else if (name.startsWith(`${q} `) || name.startsWith(q)) s += 110;
    // Prefix match on the main noun (first token) or any token:
    // "cante" -> Cantaloupe, "star" -> Strawberries beat branded
    // substring hits like a mustard brand containing "star".
    if (tokens[0] && qTokens[0] && tokens[0].startsWith(qTokens[0])) s += 90;
    for (const qt of qTokens) {
      if (tokens.some((t) => t === qt)) s += 35;
      else if (tokens.some((t) => t.startsWith(qt))) s += 55;
      else if (name.includes(qt)) s += 5;
    }
    // Curated staples (or anything carrying portion/micro metadata)
    // beat raw USDA/branded rows.
    if (food?.curated || food?.micros || food?.minG) s += 70;
    if (food?.brand || food?.kind === "branded") s -= 45;
    if (tokens.includes("raw") || tokens.includes("fresh")) s += 15;
    for (const w of PROCESSED_WORDS) {
      if (tokens.includes(w) && !qTokens.includes(w)) s -= 55;
    }
    s -= Math.min(40, name.length / 3); // prefer "Tomato, raw" over long USDA names
    return s;
  };
  return list
    .map((food, i) => ({ food, i, s: score(food) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ food }) => food);
}

// Dedupe search results: same normalized name (brand suffix stripped)
// collapses to the best-ranked row -- branded DBs carry dozens of
// identical "Oysters, boiled (Brand X)" rows that flood results.
export function dedupeFoods(list) {
  const seen = new Set();
  return (list || []).filter((f) => {
    const key = normalizeName(String(f?.name || "").replace(/\([^)]*\)\s*$/, ""));
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Best curated match for a branded/label name, used to borrow fiber the
// branded database doesn't carry (e.g. a remote "Hero Flour Tortillas"
// result -> hero_flour_tortilla's fi). A curated food matches when all of
// its name tokens appear in the label name; the longest match wins, and
// processed forms (juice/sauce/oil...) never borrow fresh-food fiber.
export function curatedMatchForName(name, candidates) {
  const stem = (t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t);
  const tokens = new Set(normalizeName(name).split(" ").filter(Boolean).map(stem));
  if (!tokens.size) return null;
  let best = null;
  for (const food of candidates || []) {
    if (!(Number(food?.fi) > 0)) continue;
    const foodTokens = normalizeName(food.name).split(" ").filter((t) => t.length > 2).map(stem);
    if (!foodTokens.length || !foodTokens.every((t) => tokens.has(t))) continue;
    const processed = PROCESSED_WORDS.some((w) => tokens.has(w) && !foodTokens.includes(w));
    if (processed) continue;
    if (!best || foodTokens.length > best.tokens) best = { food, tokens: foodTokens.length };
  }
  return best?.food || null;
}


export const FOOD_LOOKUP = Object.fromEntries(
  Object.values(FOODS).flat().map((f) => [f.id, f])
);

export function foodRole(id) {
  for (const [role, list] of Object.entries(FOODS)) {
    if (list.some((f) => f.id === id)) return role;
  }
  return null;
}
