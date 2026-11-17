import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { SERVICE_NAMES, SystemStatusService } from './system-status';

describe('SystemStatusService', () => {
  let service: SystemStatusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SystemStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('marks a service up when its info endpoint answers', async () => {
    const result = firstValueFrom(service.check('content'));
    http.expectOne('/api/content/info').flush({
      service: 'content',
      version: '1.0.0',
      environment: 'Development',
    });

    expect(await result).toEqual({
      name: 'content',
      up: true,
      info: {
        service: 'content',
        version: '1.0.0',
        environment: 'Development',
      },
    });
  });

  it('marks a service down when the request fails', async () => {
    const result = firstValueFrom(service.check('media'));
    http
      .expectOne('/api/media/info')
      .flush('Bad gateway', { status: 502, statusText: 'Bad Gateway' });

    expect(await result).toEqual({ name: 'media', up: false });
  });

  it('checks every service', async () => {
    const result = firstValueFrom(service.checkAll());
    for (const name of SERVICE_NAMES) {
      http.expectOne(`/api/${name}/info`).flush({
        service: name,
        version: '1.0.0',
        environment: 'Development',
      });
    }

    expect((await result).every((s) => s.up)).toBe(true);
  });
});
