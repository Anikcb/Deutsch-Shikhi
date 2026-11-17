import { Route } from '@angular/router';

const site = (title: string) => `${title} · Deutsch-Shikhi`;
const code = (route: { paramMap: { get(name: string): string | null } }) =>
  route.paramMap.get('code')?.toUpperCase() ?? '';

const comingSoon = (
  path: string,
  heading: string,
  headingBn: string,
  message: string,
): Route => ({
  path,
  title: site(heading),
  data: { heading, headingBn, message },
  loadComponent: () =>
    import('./pages/coming-soon/coming-soon').then((m) => m.ComingSoon),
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
      { path: 'levels', pathMatch: 'full', redirectTo: 'levels/A1' },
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
      { path: 'vocabulary', redirectTo: 'levels/A1/vocabulary' },
      {
        path: 'review',
        title: site('Review'),
        loadComponent: () =>
          import('./pages/review/review').then((m) => m.Review),
      },
      {
        path: 'articles',
        title: site('der · die · das'),
        loadComponent: () =>
          import('./pages/articles/articles').then((m) => m.Articles),
      },
      {
        path: 'exams',
        title: site('Exam preparation'),
        loadComponent: () => import('./pages/exams/exams').then((m) => m.Exams),
      },
      comingSoon(
        'grammar',
        'Grammar',
        'ব্যাকরণ',
        'Grammar topics with Bengali explanations and practice arrive with the Content service.',
      ),
      comingSoon(
        'tutorials',
        'Tutorials',
        'টিউটোরিয়াল',
        'Video lessons with notes, transcripts and quizzes are on the way.',
      ),
      comingSoon(
        'tests',
        'Mock exams',
        'মক পরীক্ষা',
        'Timed mock exams in Goethe, telc and ÖSD format arrive with the Assessment service.',
      ),
    ],
  },
  { path: '**', redirectTo: '' },
];
