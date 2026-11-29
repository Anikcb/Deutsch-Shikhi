import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { ScrollRestorer } from './scroll-restorer';

describe('ScrollRestorer', () => {
  const events = new Subject<unknown>();
  const end = new NavigationEnd(1, '/levels/A1', '/levels/A1');
  let scroller: {
    scrollToPosition: ReturnType<typeof vi.fn>;
    scrollToAnchor: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    scroller = { scrollToPosition: vi.fn(), scrollToAnchor: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events } },
        { provide: ViewportScroller, useValue: scroller },
      ],
    });
    TestBed.inject(ScrollRestorer);
  });

  it('starts a new page at the top', () => {
    events.next(new Scroll(end, null, null));

    expect(scroller.scrollToPosition).toHaveBeenCalledWith([0, 0]);
  });

  it('goes back to the saved position', () => {
    events.next(new Scroll(end, [0, 640], null));

    expect(scroller.scrollToPosition).toHaveBeenCalledWith([0, 640]);
  });

  it('scrolls to an anchor when there is one', () => {
    events.next(new Scroll(end, null, 'topics'));

    expect(scroller.scrollToAnchor).toHaveBeenCalledWith('topics');
    expect(scroller.scrollToPosition).not.toHaveBeenCalled();
  });
});
