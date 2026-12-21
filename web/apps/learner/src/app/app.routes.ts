import { inject } from '@angular/core';
import { Route } from '@angular/router';
import { CurrentLevel } from './data/current-level';
import { SECTIONS } from './data/sections';

const site = (title: string) => `${title} · Deutsch-Shikhi`;
const code = (route: { paramMap: { get(name: string): string | null } }) =>
  route.paramMap.get('code')?.toUpperCase() ?? '';

/** A level's section that is not built yet, e.g. /levels/A1/grammar. */
const comingSoon = (section: (typeof SECTIONS)[number]): Route => ({
  path: `levels/:code/${section.id}`,
  title: (route) => site(`${code(route)} ${section.title}`),
  data: {
    section: section.title,
    sectionBn: section.titleBn,
    message: section.comingSoon,
  },
  loadComponent: () =>
    import('./pages/coming-soon/coming-soon').then((m) => m.ComingSoon),
});

/**
 * Links from before every level had its own sections (/review, /grammar, …) open that
 * section in the level the learner was last in.
 */
const toCurrentLevel = (path: string, section: string): Route => ({
  path,
  redirectTo: () => `/levels/${inject(CurrentLevel).code()}/${section}`,
});

export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/public-layout').then((m) => m.PublicLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Deutsch-Shikhi · জার্মান শিখুন',
        loadComponent: () => import('./pages/home/home').then((m) => m.Home),
      },
      {
        path: 'join',
        title: site('Sign up or log in'),
        loadComponent: () => import('./pages/join/join').then((m) => m.Join),
      },
      { path: 'login', redirectTo: '/join?mode=login' },
      { path: 'register', redirectTo: 'join' },
      {
        path: 'status',
        title: site('System status'),
        loadComponent: () =>
          import('./pages/status/status').then((m) => m.Status),
      },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./layout/app-shell').then((m) => m.AppShell),
    children: [
      {
        path: 'dashboard',
        title: site('Dashboard'),
        loadComponent: () =>
          import('./pages/dashboard/dashboard').then((m) => m.DashboardPage),
      },
      {
        path: 'passport',
        title: site('Reisepass'),
        loadComponent: () =>
          import('./pages/passport/passport').then((m) => m.PassportPage),
      },
      {
        path: 'levels',
        pathMatch: 'full',
        title: site('Levels'),
        loadComponent: () =>
          import('./pages/levels/levels').then((m) => m.LevelsPage),
      },
      {
        path: 'levels/:code',
        title: (route) => site(`Level ${code(route)}`),
        loadComponent: () =>
          import('./pages/level/level').then((m) => m.LevelPage),
      },
      {
        path: 'levels/:code/vocabulary',
        title: (route) => site(`${code(route)} Vocabulary`),
        loadComponent: () =>
          import('./pages/vocabulary/vocabulary').then((m) => m.VocabularyPage),
      },
      {
        path: 'levels/:code/flashcards',
        title: (route) => site(`${code(route)} Flashcards`),
        loadComponent: () =>
          import('./pages/review/review').then((m) => m.Review),
      },
      {
        path: 'levels/:code/articles',
        title: (route) => site(`${code(route)} der · die · das`),
        loadComponent: () =>
          import('./pages/articles/articles').then((m) => m.Articles),
      },
      {
        path: 'levels/:code/mistakes',
        title: (route) => site(`${code(route)} Mistake notebook`),
        loadComponent: () =>
          import('./pages/mistakes/mistakes').then((m) => m.MistakesPage),
      },
      {
        path: 'levels/:code/dictation',
        title: (route) => site(`${code(route)} Dictation`),
        loadComponent: () =>
          import('./pages/dictation/dictation').then((m) => m.Dictation),
      },
      ...(['grammar', 'reading', 'listening', 'speaking', 'tests'] as const).map((kind): Route => ({
        path: `levels/:code/${kind}`,
        title: (route) =>
          site(`${code(route)} ${SECTIONS.find((s) => s.id === kind)?.title}`),
        data: { kind },
        loadComponent: () =>
          import('./pages/lessons/lesson-list').then((m) => m.LessonListPage),
      })),
      {
        path: 'levels/:code/grammar/:slug',
        title: (route) => site(`${code(route)} Grammar`),
        loadComponent: () =>
          import('./pages/grammar/grammar-lesson').then(
            (m) => m.GrammarLessonPage,
          ),
      },
      {
        path: 'levels/:code/reading/:slug',
        title: (route) => site(`${code(route)} Reading`),
        loadComponent: () =>
          import('./pages/reading/reading-lesson').then(
            (m) => m.ReadingLessonPage,
          ),
      },
      {
        path: 'levels/:code/listening/:slug',
        title: (route) => site(`${code(route)} Listening`),
        loadComponent: () =>
          import('./pages/listening/listening-lesson').then(
            (m) => m.ListeningLessonPage,
          ),
      },
      {
        path: 'levels/:code/speaking/:slug',
        title: (route) => site(`${code(route)} Speaking`),
        loadComponent: () =>
          import('./pages/speaking/speaking-set').then(
            (m) => m.SpeakingSetPage,
          ),
      },
      {
        path: 'levels/:code/tests/:slug',
        title: (route) => site(`${code(route)} Mock exam`),
        loadComponent: () =>
          import('./pages/mock-exam/mock-exam').then((m) => m.MockExamPage),
      },
      {
        path: 'levels/:code/writing',
        title: (route) => site(`${code(route)} Writing`),
        loadComponent: () =>
          import('./pages/writing/writing-list').then((m) => m.WritingListPage),
      },
      {
        path: 'levels/:code/writing/:taskId',
        title: (route) => site(`${code(route)} Writing`),
        loadComponent: () =>
          import('./pages/writing/writing-task').then((m) => m.WritingTaskPage),
      },
      ...SECTIONS.filter((s) => s.comingSoon).map(comingSoon),
      {
        path: 'exams',
        title: site('Exam preparation'),
        loadComponent: () => import('./pages/exams/exams').then((m) => m.Exams),
      },
      toCurrentLevel('vocabulary', 'vocabulary'),
      toCurrentLevel('review', 'flashcards'),
      toCurrentLevel('flashcards', 'flashcards'),
      toCurrentLevel('articles', 'articles'),
      toCurrentLevel('mistakes', 'mistakes'),
      ...SECTIONS.filter((s) => s.id !== 'vocabulary').map((s) =>
        toCurrentLevel(s.id, s.id),
      ),
    ],
  },
  { path: '**', redirectTo: '' },
];
