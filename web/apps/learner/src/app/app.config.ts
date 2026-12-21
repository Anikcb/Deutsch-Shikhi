import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import { authInterceptor, provideAuth } from '@deutsch-shikhi/shared/api';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';
import { appRoutes } from './app.routes';
import { offlineLessonsInterceptor } from './data/lessons';
import { offlineVocabularyInterceptor } from './data/vocabulary';
import { AccountSync } from './data/account-sync';
import { ProgressSync } from './data/progress-sync';
import { ScrollRestorer } from './data/scroll-restorer';
import {
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';

export const appConfig: ApplicationConfig = {
  providers: [
    provideClientHydration(withEventReplay()),
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      appRoutes,
      withComponentInputBinding(),
      // ScrollRestorer does the scrolling: back returns to where the learner was, once the
      // page has loaded enough content to get there.
      withInMemoryScrolling({
        scrollPositionRestoration: 'disabled',
        anchorScrolling: 'enabled',
      }),
    ),
    provideHttpClient(
      withFetch(),
      withInterceptors([
        authInterceptor,
        offlineVocabularyInterceptor,
        offlineLessonsInterceptor,
      ]),
    ),
    provideAuth(),
    // Starts syncing review progress with the account whenever a learner is signed in.
    provideAppInitializer(() => {
      inject(ProgressSync);
      inject(AccountSync);
    }),
    provideAppInitializer(() => void inject(ScrollRestorer)),
  ],
};
