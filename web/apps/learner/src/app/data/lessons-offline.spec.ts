import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { lessonUrl, lessonsUrl, offlineLessonsInterceptor } from './lessons';

describe('offlineLessonsInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineLessonsInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => http.verify());

  it('reads lessons from the Content service', async () => {
    const result = firstValueFrom(client.get(lessonsUrl('reading', 'a1')));
    http
      .expectOne('/api/content/levels/A1/reading')
      .flush([{ slug: 'eine-email-von-rafi' }]);
    expect(await result).toEqual([{ slug: 'eine-email-von-rafi' }]);
  });

  it('uses the bundled list when the service is down', async () => {
    const result = firstValueFrom(client.get(lessonsUrl('reading', 'A2')));
    http
      .expectOne('/api/content/levels/A2/reading')
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    http
      .expectOne('/data/lessons/reading/A2/index.json')
      .flush([{ slug: 'ein-brief' }]);
    expect(await result).toEqual([{ slug: 'ein-brief' }]);
  });

  it('has bundled mock exams too', async () => {
    const result = firstValueFrom(client.get(lessonsUrl('tests', 'A1')));
    http
      .expectOne('/api/content/levels/A1/tests')
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    http.expectOne('/data/lessons/tests/A1/index.json').flush([]);
    expect(await result).toEqual([]);
  });

  it('has bundled speaking tasks too', async () => {
    const result = firstValueFrom(client.get(lessonsUrl('speaking', 'A1')));
    http
      .expectOne('/api/content/levels/A1/speaking')
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    http.expectOne('/data/lessons/speaking/A1/index.json').flush([]);
    expect(await result).toEqual([]);
  });

  it('uses the bundled lesson when the service cannot be reached', async () => {
    const result = firstValueFrom(
      client.get(lessonUrl('listening', 'A1', 'im-cafe')),
    );
    http
      .expectOne('/api/content/levels/A1/listening/im-cafe')
      .error(new ProgressEvent('error'));
    http
      .expectOne('/data/lessons/listening/A1/im-cafe.json')
      .flush({ slug: 'im-cafe' });
    expect(await result).toEqual({ slug: 'im-cafe' });
  });

  it('passes a missing lesson through', async () => {
    const result = firstValueFrom(
      client.get(lessonUrl('grammar', 'A1', 'nope')),
    ).catch((e: { status: number }) => e.status);
    http
      .expectOne('/api/content/levels/A1/grammar/nope')
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await result).toBe(404);
  });
});
