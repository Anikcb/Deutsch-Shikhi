import { RenderMode, ServerRoute } from '@angular/ssr';
import { LEVELS } from './data/levels';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'levels/:code',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () =>
      LEVELS.map((level) => ({ code: level.code })),
  },
  // Word lists load at runtime (later from the Content API) and progress lives on the
  // device, so these screens render in the browser.
  { path: 'levels/:code/vocabulary', renderMode: RenderMode.Client },
  { path: 'review', renderMode: RenderMode.Client },
  { path: 'dashboard', renderMode: RenderMode.Client },
  { path: 'articles', renderMode: RenderMode.Client },
  { path: 'status', renderMode: RenderMode.Client },
  // Sign-up vs log-in depends on ?mode= and on the session, both only known in the browser.
  { path: 'join', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Prerender },
];
