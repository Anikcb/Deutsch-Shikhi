import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Mistakes } from '../data/mistakes';
import { AppShell, navGroups } from './app-shell';

@Component({ template: '' })
class Blank {}

describe('navGroups', () => {
  it("lists the current level's sections, flashcards and der/die/das under Vocabulary, dictation under Listening", () => {
    const level = navGroups('A2')[1];

    expect(level.title).toBe('Level A2 · Grundstufe');
    expect(level.items.map((i) => i.path)).toEqual([
      '/levels/A2',
      '/levels/A2/mistakes',
      '/levels/A2/vocabulary',
      '/levels/A2/flashcards',
      '/levels/A2/articles',
      '/levels/A2/grammar',
      '/levels/A2/reading',
      '/levels/A2/listening',
      '/levels/A2/dictation',
      '/levels/A2/writing',
      '/levels/A2/speaking',
      '/levels/A2/tutorials',
      '/levels/A2/tests',
    ]);
    expect(level.items.filter((i) => i.soon).map((i) => i.label)).toEqual([
      'Speaking',
      'Tutorials',
      'Mock exams',
    ]);
    expect(
      navGroups('A1')[1]
        .items.filter((i) => i.soon)
        .map((i) => i.label),
    ).toEqual(['Tutorials']);
  });
});

describe('AppShell', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
  });

  async function openAt(url: string) {
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(AppShell);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('follows the level in the URL and highlights the open section', async () => {
    const { el } = await openAt('/levels/A2/flashcards');

    expect(
      el.querySelector('.side-label:nth-of-type(2)')?.textContent,
    ).toContain('Level A2');
    const current = el.querySelector('a.nav[aria-current="page"]');
    expect(current?.getAttribute('href')).toBe('/levels/A2/flashcards');
    expect(el.querySelector('a.nav[href="/levels/A1/vocabulary"]')).toBeNull();
  });

  it('highlights the section a lesson belongs to', async () => {
    const { el } = await openAt('/levels/A1/grammar/modal-verbs');

    expect(
      el.querySelector('a.nav[aria-current="page"]')?.getAttribute('href'),
    ).toBe('/levels/A1/grammar');
  });

  it("counts the current level's mistakes that wait for practice", async () => {
    const mistakes = TestBed.inject(Mistakes);
    const { fixture, el } = await openAt('/levels/A2');
    const count = () => el.querySelector('a.nav .count')?.textContent;
    expect(count()).toBeUndefined();

    const task = {
      type: 'fill' as const,
      prompt: 'Ich ___',
      answers: ['bin'],
      explain: { en: '', bn: '' },
    };
    mistakes.add({ source: 'grammar', level: 'A1', yours: 'x', task });
    mistakes.add({ source: 'grammar', level: 'A2', yours: 'x', task });
    await fixture.whenStable();
    expect(count()).toContain('1');
  });

  it('keeps the last level on pages outside a level', async () => {
    const { fixture, el } = await openAt('/levels/A2');
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    await fixture.whenStable();

    expect(
      el.querySelector('a.nav[href="/levels/A2/vocabulary"]'),
    ).not.toBeNull();
    expect(
      el.querySelector('a.nav[aria-current="page"]')?.getAttribute('href'),
    ).toBe('/dashboard');
  });

  it("searches the current level's word list", async () => {
    const { el } = await openAt('/levels/A2/grammar');
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const input = el.querySelector<HTMLInputElement>('#top-search');
    if (!input) throw new Error('search box missing');

    input.value = ' Haus ';
    el.querySelector('form')?.dispatchEvent(new Event('submit'));

    expect(navigate).toHaveBeenCalledWith(['/levels', 'A2', 'vocabulary'], {
      queryParams: { q: 'Haus' },
    });
  });
});
