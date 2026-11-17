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
import { offlineVocabularyInterceptor, vocabularyUrl } from './vocabulary';

describe('offlineVocabularyInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineVocabularyInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => http.verify());

  it('reads vocabulary from the Content service', async () => {
    const result = firstValueFrom(client.get(vocabularyUrl('a1')));
    http.expectOne('/api/content/levels/A1/vocabulary').flush([{ word: 'Haus' }]);
    expect(await result).toEqual([{ word: 'Haus' }]);
  });

  it('uses the bundled copy when the service is down', async () => {
    const result = firstValueFrom(client.get(vocabularyUrl('A2')));
    http
      .expectOne('/api/content/levels/A2/vocabulary')
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    http.expectOne('/data/vocabulary/A2.json').flush([{ word: 'Gleis' }]);
    expect(await result).toEqual([{ word: 'Gleis' }]);
  });

  it('passes other errors through', async () => {
    const result = firstValueFrom(client.get(vocabularyUrl('D9'))).catch(
      (e: { status: number }) => e.status,
    );
    http
      .expectOne('/api/content/levels/D9/vocabulary')
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await result).toBe(404);
  });
});
