/**
 * Global Zod settings. Imported first by the app entry (index.ts), before any schema runs.
 *
 * `jitless` stops Zod from compiling parsers with `new Function`. The web build's
 * Content-Security-Policy forbids eval (see scripts/web-headers.mjs), and Zod's eval probe would
 * otherwise be reported as a policy violation. The interpreted parsers are plenty fast for the
 * small objects FORM validates.
 */
import { z } from 'zod';

z.config({ jitless: true });
