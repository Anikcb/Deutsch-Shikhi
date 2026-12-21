import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LessonProgress, lessonKey } from '../../data/lesson-progress';
import {
  ExerciseAnswer,
  LessonSummary,
  ReadingLesson,
  ReadingWord,
  TextPiece,
  TextType,
  lessonUrl,
  lessonsUrl,
  textPieces,
  wordIndex,
  wordLevels,
} from '../../data/lessons';
import { findLevel } from '../../data/levels';
import { Mistakes } from '../../data/mistakes';
import { SaveResult, SavedWords } from '../../data/saved-words';
import { Speech } from '../../data/speech';
import { ExerciseSet } from '../../shared/exercise-set';
import { Icon } from '../../shared/icon';

/** How each kind of text is labelled above it, in German as in the exam, and in Bengali. */
const TEXT_TYPES: Record<TextType, { de: string; bn: string }> = {
  email: { de: 'E-Mail', bn: 'ইমেইল' },
  message: { de: 'Nachricht', bn: 'মেসেজ' },
  notice: { de: 'Aushang', bn: 'নোটিস' },
  ad: { de: 'Anzeige', bn: 'বিজ্ঞাপন' },
  story: { de: 'Text', bn: 'লেখা' },
  postcard: { de: 'Postkarte', bn: 'পোস্টকার্ড' },
  schedule: { de: 'Plan', bn: 'সময়সূচি' },
};

/**
 * One Lesen lesson. Key words in the text can be tapped for their meaning; the whole text can
 * be read aloud and translated paragraph by paragraph; then the questions.
 */
@Component({
  selector: 'ds-reading-lesson',
  imports: [RouterLink, Icon, ExerciseSet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (level(); as lv) {
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/levels">Levels</a> /
        <a [routerLink]="['/levels', lv.code]">{{ lv.code }}</a> /
        <a [routerLink]="['/levels', lv.code, 'reading']">Reading</a>
      </nav>

      @if (lesson.isLoading()) {
        <p class="muted">Loading the text…</p>
      } @else if (lesson.hasValue()) {
        @let l = lesson.value();
        <header class="page-head">
          <div>
            <span class="eyebrow"
              >{{ lv.code }} Lesen · Text {{ position() }}</span
            >
            <h1>{{ l.title.en }}</h1>
            <p class="bn-display">{{ l.title.bn }}</p>
          </div>
          @if (result(); as r) {
            <span class="chip c-green big"
              ><ds-icon name="check" [size]="16" />Best {{ r.best }}/{{
                r.total
              }}</span
            >
          }
        </header>

        <div class="layout">
          <div class="main">
            <div class="toolbar" role="group" aria-label="Text tools">
              @if (speech.supported) {
                @if (speech.speaking()) {
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    (click)="speech.stop()"
                  >
                    <span class="stop" aria-hidden="true"></span> Stop
                  </button>
                } @else {
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    (click)="listen(l)"
                  >
                    <ds-icon name="volume" [size]="16" /> Listen · শুনুন
                  </button>
                }
              }
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                [attr.aria-pressed]="showTranslation()"
                (click)="showTranslation.set(!showTranslation())"
              >
                {{ showTranslation() ? 'Hide' : 'Show' }} translation · অনুবাদ
              </button>
            </div>

            <article class="card text" [attr.data-type]="l.textType">
              <span class="type"
                >{{ textType(l).de }} ·
                <span lang="bn">{{ textType(l).bn }}</span></span
              >
              @for (p of paragraphs(); track $index; let i = $index) {
                <div class="para" [class.now]="speech.current() === i">
                  <p class="de" lang="de">
                    <!-- Pieces sit side by side with nothing between them: the text's own spaces are pieces too. -->
                    @for (line of p; track $index) {
                      <span class="line"
                        >@for (piece of line; track $index) {@if (piece.word; as w) {<button type="button" class="w" [class.picked]="picked() === w" [attr.aria-label]="piece.text + ': ' + w.en" (click)="pick(w)">{{ piece.text }}</button>} @else {<span>{{ piece.text }}</span>}}</span
                      >
                    }
                  </p>
                  @if (showTranslation()) {
                    <p class="bn" lang="bn">{{ l.paragraphs[i].bn }}</p>
                    <p class="en muted">{{ l.paragraphs[i].en }}</p>
                  }
                </div>
              }
            </article>
            <p class="hint muted">
              Tap a dotted word for its meaning. · ডট দেওয়া শব্দে চাপ দিলে অর্থ
              দেখা যাবে।
            </p>
          </div>

          <aside class="side">
            <section
              class="card word-card"
              [class.open]="picked()"
              aria-live="polite"
              aria-labelledby="word-title"
            >
              <h2 id="word-title" class="label">Word · শব্দ</h2>
              @if (picked(); as w) {
                <button
                  type="button"
                  class="close"
                  aria-label="Close"
                  (click)="picked.set(null)"
                >
                  <ds-icon name="close" [size]="16" />
                </button>
                <p class="headword" lang="de">
                  <span class="term"
                    >@if (w.article) {<span [class]="'art ' + w.article">{{ w.article }}</span>}{{ w.word }}</span
                  >
                  @if (speech.supported) {
                    <button
                      type="button"
                      class="say"
                      [attr.aria-label]="'Say ' + w.word"
                      (click)="say(w)"
                    >
                      <ds-icon name="volume" [size]="16" />
                    </button>
                  }
                </p>
                <p class="meaning-bn" lang="bn">{{ w.bn }}</p>
                <p class="muted">{{ w.en }}</p>
                <span class="chip c-blue">{{ w.level }}</span>
                @let cardLevel = saved.levelOf(w);
                @if (!cardLevel && saving() !== 'no-card') {
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm save"
                    [disabled]="saving() === 'saving'"
                    (click)="save(w)"
                  >
                    <ds-icon name="cards" [size]="16" /> Add to flashcards ·
                    <span lang="bn">যোগ করুন</span>
                  </button>
                }
                @if (cardLevel) {
                  <p class="save-status">
                    <a [routerLink]="['/levels', cardLevel, 'flashcards']"
                      >In your {{ cardLevel }} flashcards</a
                    >
                    · <span lang="bn">ফ্ল্যাশকার্ডে আছে</span>
                  </p>
                } @else if (saving() === 'no-card') {
                  <p class="save-status muted">
                    There is no flashcard for this word yet. ·
                    <span lang="bn">এই শব্দের ফ্ল্যাশকার্ড এখনো নেই।</span>
                  </p>
                } @else if (saving() === 'failed') {
                  <p class="save-status">
                    The word could not be added. Check your connection and try
                    again. ·
                    <span lang="bn">শব্দটি যোগ করা যায়নি, আবার চেষ্টা করুন।</span>
                  </p>
                }
              } @else {
                <p class="muted">
                  Tap a dotted word in the text. · লেখার যেকোনো ডট দেওয়া শব্দে
                  চাপ দিন।
                </p>
              }
            </section>

            <section class="card levels" aria-labelledby="levels-title">
              <h2 id="levels-title" class="label">Key words by level</h2>
              @for (row of levels(); track row.level) {
                <div class="lvl">
                  <span class="code">{{ row.level }}</span>
                  <span class="bar" aria-hidden="true"
                    ><span [style.width.%]="row.share"></span
                  ></span>
                  <span class="pct">{{ row.share }}%</span>
                </div>
              }
              <p class="muted small">
                {{ l.words.length }} key words in this text
              </p>
            </section>
          </aside>
        </div>

        <details class="card words">
          <summary>
            All words in this text · সব শব্দ ({{ l.words.length }})
          </summary>
          <ul>
            @for (w of l.words; track w.word) {
              <li>
                <span lang="de"
                  >@if (w.article) {
                    <span [class]="'art ' + w.article">{{ w.article }}</span>
                  }
                  {{ w.word }}</span
                >
                <span lang="bn">{{ w.bn }}</span>
                <span class="muted">{{ w.en }}</span>
              </li>
            }
          </ul>
        </details>

        <section class="card panel questions" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions · প্রশ্ন</h2>
          <ds-exercise-set
            label="Question"
            [exercises]="l.questions"
            (answered)="note(l, $event)"
            (completed)="finish($event.score, $event.total)"
          />
        </section>

        <nav class="pager" aria-label="Texts">
          @if (neighbour(-1); as prev) {
            <a
              class="btn btn-ghost"
              [routerLink]="['/levels', lv.code, 'reading', prev.slug]"
              >← {{ prev.title.en }}</a
            >
          } @else {
            <span></span>
          }
          @if (neighbour(1); as nxt) {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'reading', nxt.slug]"
              >{{ nxt.title.en }} →</a
            >
          } @else {
            <a
              class="btn btn-brand"
              [routerLink]="['/levels', lv.code, 'reading']"
              >All {{ lv.code }} reading</a
            >
          }
        </nav>
      } @else {
        <section class="card panel">
          <h1>Text not found</h1>
          <a
            class="btn btn-accent"
            [routerLink]="['/levels', lv.code, 'reading']"
            >All {{ lv.code }} reading</a
          >
        </section>
      }
    } @else {
      <section class="card panel">
        <h1>Level not found</h1>
        <a routerLink="/levels" class="btn btn-accent">See all levels</a>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .big {
      padding: 6px 12px;
      font-size: 13px;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 280px;
      gap: 18px;
      align-items: start;
    }
    .main {
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .stop {
      width: 12px;
      height: 12px;
      border-radius: 2px;
      background: currentColor;
    }
    .text {
      display: grid;
      gap: 14px;
      padding: clamp(18px, 3vw, 30px);
    }
    .text[data-type='message'] {
      max-width: 34em;
      border-radius: 22px 22px 22px 6px;
    }
    .text[data-type='notice'],
    .text[data-type='ad'],
    .text[data-type='schedule'] {
      border-top: 6px solid var(--gold);
    }
    .text[data-type='postcard'] {
      border-left: 6px solid var(--accent);
    }
    .type {
      font-family: var(--f-board);
      font-weight: 700;
      font-size: 14px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .para {
      display: grid;
      gap: 4px;
      margin: 0 -10px;
      padding: 4px 10px;
      border-radius: 10px;
      transition: background 0.2s ease;
    }
    .para.now {
      background: var(--gold-soft);
    }
    .de {
      margin: 0;
      font-size: 18px;
      line-height: 1.75;
    }
    .line {
      display: block;
    }
    .bn,
    .en {
      white-space: pre-line;
    }
    .w {
      padding: 0;
      border: 0;
      border-bottom: 2px dotted var(--muted);
      background: none;
      color: inherit;
      font: inherit;
      line-height: 1.2;
      cursor: pointer;
    }
    .w:hover {
      border-bottom-color: var(--brand);
      color: var(--brand);
    }
    .w.picked {
      border-bottom-style: solid;
      border-bottom-color: var(--accent);
      background: var(--accent-soft);
      border-radius: 3px 3px 0 0;
    }
    .bn {
      margin: 0;
      font-family: var(--f-bn-text);
    }
    .en {
      margin: 0;
      font-size: 14px;
    }
    .hint {
      font-size: 14px;
    }
    .side {
      display: grid;
      gap: 14px;
      min-width: 0;
      position: sticky;
      top: 84px;
    }
    .label {
      margin: 0;
      font-family: var(--f-board);
      font-weight: 700;
      font-size: 14px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .word-card {
      position: relative;
      display: grid;
      gap: 6px;
      justify-items: start;
      padding: 16px 18px;
    }
    .word-card p {
      margin: 0;
    }
    .close {
      position: absolute;
      top: 10px;
      right: 10px;
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border: 0;
      border-radius: 50%;
      background: var(--surface-2);
      color: var(--fg);
      cursor: pointer;
    }
    .headword {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      max-width: 100%;
      padding-right: 34px;
      font-family: var(--f-display);
      font-size: 24px;
      font-weight: 700;
    }
    .term {
      min-width: 0;
      /* Long compounds (Versichertenkarte) break at a German hyphenation point. */
      hyphens: auto;
      overflow-wrap: break-word;
    }
    .art {
      font-weight: 700;
    }
    .term .art {
      margin-right: 0.3em;
    }
    .art.der {
      color: var(--der);
    }
    .art.die {
      color: var(--die);
    }
    .art.das {
      color: var(--das);
    }
    .say {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: transparent;
      color: var(--fg);
      cursor: pointer;
    }
    .meaning-bn {
      font-family: var(--f-bn-text);
      font-size: 18px;
    }
    .save {
      margin-top: 4px;
    }
    .save-status {
      font-size: 14px;
    }
    .levels {
      display: grid;
      gap: 8px;
      padding: 16px 18px;
    }
    .lvl {
      display: grid;
      grid-template-columns: 28px 1fr 40px;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .code {
      font-weight: 700;
    }
    .bar {
      height: 8px;
      border-radius: 999px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      border-radius: 999px;
      background: var(--brand);
    }
    .pct {
      text-align: right;
      color: var(--muted);
    }
    .small {
      margin: 0;
      font-size: 13px;
    }
    .words {
      padding: 14px 18px;
    }
    .words summary {
      font-weight: 700;
      cursor: pointer;
    }
    .words ul {
      display: grid;
      gap: 6px;
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
    }
    .words li {
      display: grid;
      grid-template-columns: minmax(140px, 1fr) 1fr 1fr;
      gap: 12px;
      padding: 6px 0;
      border-top: 1px solid var(--line);
    }
    .words [lang='bn'] {
      font-family: var(--f-bn-text);
    }
    .questions {
      display: grid;
      gap: 12px;
      padding: clamp(18px, 3vw, 28px);
    }
    .pager {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
    @media (max-width: 900px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .side {
        position: static;
      }
      /* On a phone the word card becomes a sheet at the bottom while a word is open. */
      .word-card {
        display: none;
      }
      .word-card.open {
        display: grid;
        position: fixed;
        z-index: 20;
        left: 12px;
        right: 12px;
        bottom: 12px;
        box-shadow: var(--shadow-lg);
      }
      .words li {
        grid-template-columns: 1fr;
        gap: 2px;
      }
    }
  `,
})
export class ReadingLessonPage {
  /** Bound from the :code and :slug route parameters. */
  readonly code = input<string>();
  readonly slug = input<string>();

  protected readonly speech = inject(Speech);
  protected readonly saved = inject(SavedWords);
  private readonly progress = inject(LessonProgress);
  private readonly mistakes = inject(Mistakes);
  protected readonly level = computed(() => findLevel(this.code()));

  protected readonly lesson = httpResource<ReadingLesson>(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug ? lessonUrl('reading', level.code, slug) : undefined;
  });
  private readonly list = httpResource<LessonSummary[]>(() => {
    const level = this.level();
    return level ? lessonsUrl('reading', level.code) : undefined;
  });

  /** Each paragraph's lines split into words, the key words linked to their entry. */
  protected readonly paragraphs = computed<TextPiece[][][]>(() => {
    if (!this.lesson.hasValue()) return [];
    const lesson = this.lesson.value();
    const index = wordIndex(lesson.words);
    return lesson.paragraphs.map((p) =>
      p.de.split('\n').map((line) => textPieces(line, index)),
    );
  });
  protected readonly levels = computed(() =>
    this.lesson.hasValue() ? wordLevels(this.lesson.value().words) : [],
  );

  /** A new text starts untranslated with no word open. */
  protected readonly showTranslation = linkedSignal({
    source: this.slug,
    computation: () => false,
  });
  protected readonly picked = linkedSignal<string | undefined, ReadingWord | null>({
    source: this.slug,
    computation: () => null,
  });

  /** What happened to the open word's "Add to flashcards"; another word starts afresh. */
  protected readonly saving = linkedSignal<
    ReadingWord | null,
    SaveResult | 'saving' | null
  >({
    source: this.picked,
    computation: () => null,
  });

  private readonly index = computed(() =>
    this.list.hasValue()
      ? this.list.value().findIndex((l) => l.slug === this.slug())
      : -1,
  );
  protected readonly position = computed(() =>
    this.index() >= 0 ? this.index() + 1 : '',
  );
  protected readonly result = computed(() => {
    const level = this.level();
    const slug = this.slug();
    return level && slug
      ? this.progress.get(lessonKey('reading', level.code, slug))
      : undefined;
  });

  constructor() {
    // Leaving the page stops the voice.
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected textType(lesson: ReadingLesson) {
    return TEXT_TYPES[lesson.textType];
  }

  protected pick(word: ReadingWord): void {
    this.picked.set(this.picked() === word ? null : word);
  }

  protected async save(word: ReadingWord): Promise<void> {
    this.saving.set('saving');
    const result = await this.saved.save(word);
    if (this.picked() === word) this.saving.set(result);
  }

  protected say(word: ReadingWord): void {
    // "leidtun (tut mir leid)" is read as "leidtun".
    const headword = word.word.replace(/\s*\(.*\)$/, '');
    this.speech.speak(
      word.article ? `${word.article} ${headword}` : headword,
    );
  }

  /** Reads the text aloud paragraph by paragraph; the one being read is highlighted. */
  protected listen(lesson: ReadingLesson): void {
    this.speech.speakAll(lesson.paragraphs.map((p) => ({ text: p.de })));
  }

  protected neighbour(step: number): LessonSummary | undefined {
    const i = this.index();
    return i >= 0 && this.list.hasValue()
      ? this.list.value()[i + step]
      : undefined;
  }

  /** Wrong answers go into the mistake notebook. */
  protected note(lesson: ReadingLesson, answer: ExerciseAnswer): void {
    this.mistakes.note(answer, {
      source: 'reading',
      level: lesson.level,
      slug: lesson.slug,
      title: lesson.title,
      material: {
        kind: 'text',
        lines: lesson.paragraphs.map((p) => ({ de: p.de })),
      },
    });
  }

  protected finish(score: number, total: number): void {
    const level = this.level();
    const slug = this.slug();
    if (level && slug)
      this.progress.record(
        lessonKey('reading', level.code, slug),
        score,
        total,
      );
  }
}
