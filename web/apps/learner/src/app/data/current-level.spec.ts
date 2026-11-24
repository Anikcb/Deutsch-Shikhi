import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CurrentLevel, levelInPath } from './current-level';

@Component({ template: '' })
class Blank {}

describe('levelInPath', () => {
  it('reads a known level from a level path', () => {
    expect(levelInPath('/levels/a2/flashcards?x=1')).toBe('A2');
    expect(levelInPath('/levels/B1')).toBe('B1');
  });

  it('ignores other paths and unknown levels', () => {
    expect(levelInPath('/dashboard')).toBeUndefined();
    expect(levelInPath('/levels')).toBeUndefined();
    expect(levelInPath('/levels/X9/vocabulary')).toBeUndefined();
  });
});

describe('CurrentLevel', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
  });

  it('starts at A1, follows the URL and remembers the level on this device', async () => {
    const current = TestBed.inject(CurrentLevel);
    expect(current.code()).toBe('A1');

    await TestBed.inject(Router).navigateByUrl('/levels/A2/vocabulary');
    expect(current.code()).toBe('A2');

    await TestBed.inject(Router).navigateByUrl('/dashboard');
    expect(current.code()).toBe('A2');
    expect(localStorage.getItem('ds.level.v1')).toBe('A2');
  });

  it('starts at the level remembered from an earlier visit', () => {
    localStorage.setItem('ds.level.v1', 'B1');

    expect(TestBed.inject(CurrentLevel).code()).toBe('B1');
  });
});
