# Exercise media

## Current state

Every one of the 66 built-in exercises has an animated demonstration: a muscular figure drawn by
the app itself, so there are no image files and nothing to license. The exercise screen shows the
start and end positions side by side, with the main muscles in lime, and a "Play demo" button that
plays the movement in a loop (pause, resume, and "Start and end" to go back). Inside a workout, a
smaller card shows the two positions with a "Motion demo" link. Cardio exercises show
two points of the movement, such as "Stride" and "Opposite stride".

Each exercise also has written instructions, start and end positions, the muscles worked, common
mistakes and safety notes, written for FORM from standard strength-and-conditioning cues.

The demos are generated illustrations, so Rule 2 below applies to them, and the code enforces it:

- **Development and preview builds** show every demo with an "Awaiting coach review" badge, so a
  reviewer can check them on a phone.
- **Production builds** show a demo only once it is signed off in `DEMO_REVIEWS`
  (`src/features/exercises/demos/review.ts`), and only while it is unchanged since the sign-off.
  Until then the screen falls back to licensed media if the exercise has any, or to "Demonstration
  coming soon" and the written steps.

**No demo is signed off yet**, so a production build today shows the written steps only. See
[Reviewing the demos](#reviewing-the-demos).

The welcome screen's moving figure is the back squat demo (`HERO_EXERCISE` in
`src/features/auth/components/WelcomeHero.tsx`), so the same rule applies there: a production build
shows it once the back squat is signed off, and the progress-ring artwork until then.

Licensed photos and videos follow both rules below too: `reviewedMedia()`
(`src/features/exercises/logic/media.ts`) returns nothing unless the asset has a `reviewedAt` date
and an HTTPS URL, and the card always shows the attribution and licence.

## Reviewing the demos

1. Run `npm run demos:sheet`. It writes `demo-review/index.html` (dark theme) and
   `demo-review/light.html`: for each exercise, the start and end images with the written start and
   end positions, eight frames from across the movement, a looping player, the muscles, and the
   demo's **fingerprint**. Open them in any browser. `DEMO_ONLY=back-squat,deadlift` limits the
   sheet to some exercises. The folder is ignored by git.
2. The reviewer, someone qualified (see Rule 2), checks each demo against the list under Rule 2:
   joint angles, back and neck position, range of motion, grip, stance, equipment setup, bar or
   handle path, and that the lime and green muscles match the exercise. A preview build (see
   [DEVICES.md](DEVICES.md)) shows the same demos on a phone.
3. For each demo that passes, add an entry to `DEMO_REVIEWS` with the reviewer's full name, their
   qualification (for example "CSCS" or a physiotherapy registration), the date (YYYY-MM-DD) and
   the fingerprint from the sheet:

   ```ts
   export const DEMO_REVIEWS = {
     'back-squat': {
       reviewer: 'Name Surname',
       qualification: 'CSCS',
       date: '2027-01-15',
       fingerprint: '1a2b3c4d',
     },
   };
   ```

4. Run `npm test`. A test fails if a sign-off names an exercise that has no demo, or if its
   fingerprint doesn't match the demo as it is now.
5. Keep the reviewer's written approval with the asset register (Rule 1).

A demo that fails goes back for a fix in `src/features/exercises/demos/library/`. Changing a demo's
poses, timing, stills, captions or description changes its fingerprint, which voids its sign-off
until it is reviewed again. Changing how every figure is drawn (proportions, muscle placement) means
raising `DEMO_ENGINE_VERSION` in `review.ts`, which voids every sign-off.

## Rule 1: every asset is licensed

Acceptable sources:

- work commissioned for FORM, with a written licence or assignment that covers app and store use;
- stock media whose licence explicitly covers use inside a commercial app;
- the team's own photos or video, with signed model releases;
- generated images, but only after they pass Rule 2 like anything else.

Never use images, GIFs or videos taken from other fitness apps, websites or social media, even as
placeholders. "Found online" is not a licence.

Keep an asset register (a spreadsheet is fine) with, for each file: the exercise id, source,
licence, proof (contract, invoice or licence URL), attribution text, reviewer and review date.

## Rule 2: a qualified person reviews every asset

Anatomical illustrations and demonstrations must be checked for accuracy before release, by
someone qualified (for example a certified strength and conditioning specialist or a
physiotherapist). Don't assume generated exercise imagery is anatomically or biomechanically
correct: it often shows impossible joints, extra or missing fingers, the wrong grip, or a bar path
no lifter could follow.

The reviewer checks:

- joint angles, spine and neck position, and range of motion at the start and end positions;
- grip, stance, foot placement and equipment setup (bench angle, pin height, cable height);
- that the highlighted muscles match the exercise's `primaryMuscles` and `secondaryMuscles`;
- that nothing shown is unsafe or contradicts the written steps, mistakes and safety notes;
- inclusive representation across bodies, ages and abilities where possible.

Record the review in the register. Review again whenever the image or the exercise's written
instructions change.

## Adding licensed media

Photos or video can sit alongside the demos, for example a filmed demonstration. Where both exist
and the demo is signed off, the exercise screen shows the demo.

1. Host the files over HTTPS: a CDN, or a public storage bucket created only for catalog media.
   Never use the private per-user buckets.
2. On the exercise in `src/features/exercises/catalog/exercises.ts`, set `media`:
   `startImage`, `endImage` (and later `animation`), `attribution`, `license`, and `reviewedAt` (ISO
   date of the sign-off). Set `reviewedAt` only after the review.
3. Add the media host to `img-src` in `scripts/web-headers.js` so the web build may load it.
4. Run `npm run gen:catalog-sql`, check the generated migration, and deploy it with the app
   release.
5. Check the accessibility labels ("<exercise>, start position") still describe what's shown.
