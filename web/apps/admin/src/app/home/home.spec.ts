import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SERVICE_NAMES } from '@deutsch-shikhi/shared/api';
import { Home } from './home';

describe('Home', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('shows the status of every backend service', async () => {
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    const http = TestBed.inject(HttpTestingController);
    for (const name of SERVICE_NAMES) {
      http.expectOne(`/api/${name}/info`).flush({
        service: name,
        version: '1.0.0',
        environment: 'Development',
      });
    }
    await fixture.whenStable();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'ds-status-list li',
    );
    expect(rows).toHaveLength(SERVICE_NAMES.length);
    expect(rows[0].textContent).toContain('v1.0.0');
    http.verify();
  });
});
