# Data sources

FORM shows nutrition data from two public databases and a small bundled set. Values are never
invented: a nutrient the source doesn't report is left out, and a food without an energy value is
marked incomplete in the app.

## USDA FoodData Central

- **What:** generic and branded foods (Foundation, SR Legacy, Survey/FNDDS, Branded).
- **Licence:** public domain (CC0 1.0). Attribution is shown anyway: "USDA FoodData Central".
- **Access:** through the `foods` Edge Function only, with `USDA_API_KEY` (a free api.data.gov key)
  held as an Edge Function secret. Without a key, USDA search is switched off and Open Food Facts
  still works.
- **Normalisation** (`supabase/functions/_shared/normalize-usda.ts`): nutrient ids are mapped to
  FORM's nutrient keys, values are converted to per 100 g or 100 ml, and household servings are
  parsed into gram amounts (`serving-parse.ts`).

## Open Food Facts

- **What:** packaged products, looked up by barcode or searched by name.
- **Licence:** the database is under the Open Database License (ODbL), individual contents under the
  Database Contents License, and product images under CC BY-SA. FORM shows "Open Food Facts
  contributors (ODbL)" with every result and on each food's page.
- **Access:** through the `foods` Edge Function. Open Food Facts asks every app to identify itself:
  set `OFF_USER_AGENT` to `FORM/<version> (<contact email or URL>)`.
- **Normalisation** (`normalize-off.ts`): nutriments are mapped and converted from grams, barcodes
  are validated with their GTIN check digit (`gtin.ts`), text is cleaned and length-capped, and
  image URLs are kept only if they are HTTPS on `images.openfoodfacts.org` or
  `static.openfoodfacts.org`. The app doesn't show them today: foods are drawn.
- **Share-alike:** results are cached in `food_cache`, which is never published. If you ever export
  or share a substantial part of it, ODbL requires releasing that data under the ODbL as well.
- **Quality:** Open Food Facts is crowd-sourced. Products with missing energy values are flagged as
  incomplete, and people can always create a custom food instead.

## Bundled reference foods

`src/features/nutrition/catalog/reference-foods.ts` holds 59 common whole foods per 100 g, taken from
USDA FoodData Central (SR Legacy). They make search useful offline and in device-only mode. Before
each release, spot-check a sample against [fdc.nal.usda.gov](https://fdc.nal.usda.gov) and fix any
drift.

## Caching and limits

- Results are cached server-side for 30 days (`food_cache`, service role only), which keeps the
  app fast and well under the providers' rate limits.
- People are limited to 60 searches, 30 barcode lookups and 60 detail lookups a minute.
- Foods a person logs are copied into the diary entry as a snapshot, so their history doesn't
  change if a source edits a product later.

## Nutrition and health content

Targets and coaching tips use established, conservative formulas (Mifflin-St Jeor resting energy,
activity multipliers, protein in g/kg) with safeguards: a floor of the higher of resting energy and
1,200 kcal, deficits of at most 15 %, no deficits or surpluses for anyone under 18, and no service
for anyone under 13. FORM is not medical advice, and the app says so where it matters. Have a
registered dietitian review the target logic (`src/features/goals/logic/`) and the coaching copy
(`src/features/ai-coach/logic/insights.ts`) before release.
