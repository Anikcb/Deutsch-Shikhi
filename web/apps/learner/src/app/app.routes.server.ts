import { RenderMode, ServerRoute } from '@angular/ssr';
import { LEVELS } from './data/levels';
import { SECTIONS } from './data/sections';

const everyLevel = async () => LEVELS.map((level) => ({ code: level.code }));

export const serverRoutes: ServerRoute[] = [
  {
    path: 'levels/:code',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: everyLevel,
  },
  // Sections that are not built yet are the same for everyone, so they are prerendered.
  ...SECTIONS.filter((s) => s.comingSoon).map((s): ServerRoute => ({
    path: `levels/:code/${s.id}`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: everyLevel,
  })),
  // Word lists load at runtime from the Content API and progress lives on the device,
  // so these screens render in the browser.
  { path: 'levels/:code/vocabulary', renderMode: RenderMode.Client },
  { path: 'levels/:code/flashcards', renderMode: RenderMode.Client },
  { path: 'levels/:code/articles', renderMode: RenderMode.Client },
  { path: 'levels/:code/dictation', renderMode: RenderMode.Client },
  // Lessons come from the Content API and results live on the device.
  { path: 'levels/:code/grammar', renderMode: RenderMode.Client },
  { path: 'levels/:code/grammar/:slug', renderMode: RenderMode.Client },
  { path: 'levels/:code/reading', renderMode: RenderMode.Client },
  { path: 'levels/:code/reading/:slug', renderMode: RenderMode.Client },
  { path: 'levels/:code/listening', renderMode: RenderMode.Client },
  { path: 'levels/:code/listening/:slug', renderMode: RenderMode.Client },
  // The mistake notebook is kept on the device.
  { path: 'levels/:code/mistakes', renderMode: RenderMode.Client },
  { path: 'levels/:code/speaking', renderMode: RenderMode.Client },
  { path: 'levels/:code/speaking/:slug', renderMode: RenderMode.Client },
  { path: 'levels/:code/tests', renderMode: RenderMode.Client },
  { path: 'levels/:code/tests/:slug', renderMode: RenderMode.Client },
  // Writing tasks come from the Assessment API; answers and feedback need the signed-in learner.
  { path: 'levels/:code/writing', renderMode: RenderMode.Client },
  { path: 'levels/:code/writing/:taskId', renderMode: RenderMode.Client },
  { path: 'dashboard', renderMode: RenderMode.Client },
  // Stamps come from progress kept on the device.
  { path: 'passport', renderMode: RenderMode.Client },
  { path: 'status', renderMode: RenderMode.Client },
  // Sign-up vs log-in depends on ?mode= and on the session, both only known in the browser.
  { path: 'join', renderMode: RenderMode.Client },
  // Old section links redirect to the level the learner was last in (kept on the device).
  ...['vocabulary', 'review', 'flashcards', 'articles']
    .concat(SECTIONS.filter((s) => s.id !== 'vocabulary').map((s) => s.id))
    .map((path): ServerRoute => ({ path, renderMode: RenderMode.Client })),
  { path: '**', renderMode: RenderMode.Prerender },
];
