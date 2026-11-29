import { ViewportScroller, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

/** How long to keep trying to reach the old position while the page loads its content. */
const RESTORE_FOR_MS = 2500;

/**
 * Back and forward return to where the learner was on the page; a new page starts at the top.
 *
 * The router's own restoration scrolls once, right after navigation, when a page that loads
 * its lessons or words over HTTP is still too short to reach the old position. This keeps
 * trying until the page is long enough, and gives up as soon as the learner scrolls.
 */
@Injectable({ providedIn: 'root' })
export class ScrollRestorer {
  private readonly scroller = inject(ViewportScroller);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private stop: (() => void) | null = null;

  constructor() {
    if (!this.browser) return;
    inject(Router)
      .events.pipe(filter((e): e is Scroll => e instanceof Scroll))
      .subscribe((e) => {
        this.stop?.();
        if (e.position) this.restore(e.position);
        else if (e.anchor) this.scroller.scrollToAnchor(e.anchor);
        else this.scroller.scrollToPosition([0, 0]);
      });
  }

  private restore([x, y]: [number, number]): void {
    const started = performance.now();
    let frame = 0;
    const userEvents = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    const cancel = () => this.stop?.();
    this.stop = () => {
      cancelAnimationFrame(frame);
      userEvents.forEach((type) => removeEventListener(type, cancel));
      this.stop = null;
    };
    userEvents.forEach((type) =>
      addEventListener(type, cancel, { passive: true, once: true }),
    );

    const step = () => {
      this.scroller.scrollToPosition([x, y]);
      const reached = Math.abs(scrollY - y) <= 2;
      if (reached || performance.now() - started > RESTORE_FOR_MS) {
        this.stop?.();
        return;
      }
      frame = requestAnimationFrame(step);
    };
    step();
  }
}
