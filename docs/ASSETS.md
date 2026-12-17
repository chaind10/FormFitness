# Assets and licensing

Everything visual in FORM is either original or used under a licence that allows it. Nothing is
taken from other fitness apps.

## What ships today

| Asset                                                                                                         | Source                                                                                                                                                                                                     | Licence                   |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| App icon, Android adaptive icon (foreground, background, monochrome), splash mark, favicon (`assets/images/`) | Drawn from code by `scripts/generate-icons.mjs`: a lime progress ring around a geometric "F"                                                                                                               | Original work for FORM    |
| Welcome artwork (`src/features/auth/components/WelcomeHero.tsx`)                                              | The back squat demo over progress rings, drawn with react-native-svg. Production builds show the rings until the demo is signed off                                                                        | Original work for FORM    |
| Charts and progress rings                                                                                     | Drawn in code (react-native-svg)                                                                                                                                                                           | Original work for FORM    |
| Inter typeface (`@expo-google-fonts/inter`)                                                                   | Rasmus Andersson                                                                                                                                                                                           | SIL Open Font License 1.1 |
| Interface icons (`lucide-react-native`)                                                                       | Lucide contributors                                                                                                                                                                                        | ISC                       |
| Exercise demonstrations (`src/features/exercises/demos/`)                                                     | Animated figures drawn in code: start and end positions and a looping motion demo for each of the 66 exercises. Shown in production builds only after sign-off; see [EXERCISE_MEDIA.md](EXERCISE_MEDIA.md) | Original work for FORM    |
| Food illustrations (`src/features/nutrition/components/FoodArt.tsx`)                                          | Drawn in code where the designs show food photos                                                                                                                                                           | Original work for FORM    |

## Regenerating the icons

```bash
node scripts/generate-icons.mjs
```

The script has no dependencies. Colours come from the brand palette, and the geometry is at the top
of the file. It writes:

- `icon.png`: 1024 × 1024, no transparency (the App Store rejects icons with an alpha channel);
- `android-icon-foreground.png` and `android-icon-monochrome.png`: the mark sized inside Android's
  66 dp safe zone, so no launcher mask crops it;
- `android-icon-background.png`: the brand background;
- `splash-icon.png`: the mark on transparency (the splash background colour is set in
  `app.config.ts`);
- `favicon.png`: 48 × 48 with rounded corners.

## Adding photography or illustrations

1. Use only commissioned work, the team's own photos (with model releases), or stock licensed for use
   in a commercial app. Generated images are allowed only after the same review as any other image.
2. Record each file's source, licence and proof in the asset register (see
   [EXERCISE_MEDIA.md](EXERCISE_MEDIA.md)).
3. Keep text legible: the welcome screen's gradient exists for that, so keep it if a photo replaces
   the rings.
4. Provide every image with an accessibility label, or mark it decorative.

## Third-party notices

Before release, generate the open-source notices for the dependencies (for example with
`npx license-checker --production --summary`) and publish them with the legal pages. The Inter
(OFL) and Lucide (ISC) notices must be included.

## Store assets

Take screenshots from the real app on current devices, in both themes, using demo data that is
clearly fictional. Store artwork follows the same licensing rules as in-app assets.
