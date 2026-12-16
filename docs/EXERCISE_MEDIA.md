# Exercise media

## Current state

No demonstration images or videos ship today. Each of the 66 built-in exercises has written
instructions, start and end positions, the muscles worked, common mistakes and safety notes,
written for FORM from standard strength-and-conditioning cues. Where an image would go, the
exercise screen says "Demonstration coming soon" and points to the written steps.

That is deliberate. Media appears only when it meets both rules below, and the code enforces it:
`reviewedMedia()` (`src/features/exercises/logic/media.ts`) returns nothing unless the asset has a
`reviewedAt` date and an HTTPS URL, and the card always shows the attribution and licence.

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

## Adding media

1. Host the files over HTTPS: a CDN, or a public storage bucket created only for catalog media.
   Never use the private per-user buckets.
2. On the exercise in `src/features/exercises/catalog/exercises.ts`, set `media`:
   `startImage`, `endImage` (and later `animation`), `attribution`, `license`, and `reviewedAt` (ISO
   date of the sign-off). Set `reviewedAt` only after the review.
3. Add the media host to `img-src` in `scripts/web-headers.js` so the web build may load it.
4. Run `npm run gen:catalog-sql`, check the generated migration, and deploy it with the app
   release.
5. Check the accessibility labels ("<exercise>, start position") still describe what's shown.
