import { TestBed } from '@angular/core/testing';
import { StatusList } from './status-list';

describe('StatusList', () => {
  it('renders one row per item with its state', async () => {
    const fixture = TestBed.createComponent(StatusList);
    fixture.componentRef.setInput('items', [
      { label: 'identity', up: true, detail: 'v1.0.0' },
      { label: 'media', up: false },
      { label: 'content', up: null },
    ]);
    await fixture.whenStable();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('li');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('v1.0.0');
    expect(rows[1].textContent).toContain('not reachable');
    expect(rows[2].textContent).toContain('checking');
  });
});
