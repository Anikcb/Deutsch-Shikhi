import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Schreiben practice from the Assessment service: writing tasks and a learner's answers with AI
 * feedback. The feedback follows ml/schreiben-feedback/RUBRIC.md and schreiben.schema.json.
 */

export const SCHREIBEN_URL = '/api/assessment/schreiben';
export const SUBMISSIONS_URL = `${SCHREIBEN_URL}/submissions`;
export const tasksUrl = (level: string) => `${SCHREIBEN_URL}/tasks?level=${level}`;
export const taskUrl = (id: string) => `${SCHREIBEN_URL}/tasks/${id}`;

/** How often the page asks whether the feedback is ready. */
export const POLL_MS = 3000;

export interface TaskText {
  de: string;
  en: string;
  bn: string;
}

export interface WordRange {
  min: number;
  max: number;
}

export interface TaskSummary {
  id: string;
  level: string;
  kind: 'message' | 'email' | string;
  register: 'formal' | 'informal' | string;
  situation: TaskText;
  pointCount: number;
  words: WordRange;
}

export interface TaskDetail extends Omit<TaskSummary, 'pointCount'> {
  points: TaskText[];
}

export interface Bilingual {
  en: string;
  bn: string;
}

export type PointStatus = 'covered' | 'partly' | 'missing';
export type ScoreName = 'task' | 'coherence' | 'vocabulary' | 'accuracy';

export interface Correction {
  original: string;
  corrected: string;
  type: string;
  severity: 'meaning' | 'error' | 'style';
  explain: Bilingual;
}

export interface Feedback {
  version: number;
  points: PointStatus[];
  scores: Record<ScoreName, { score: number; reason: Bilingual }>;
  corrections: Correction[];
  correctedText: string;
  praise: Bilingual;
  summary: Bilingual;
  practice: string[];
}

export type SubmissionStatus = 'pending' | 'working' | 'ready' | 'failed';

export interface Submission {
  id: string;
  taskId: string;
  answer: string;
  status: SubmissionStatus;
  feedback: Feedback | null;
  /** Rubric checks the feedback still fails after repair: shown with a stronger warning. */
  problems: string[];
  createdAt: string;
  completedAt: string | null;
}

export const SCORE_NAMES: readonly { id: ScoreName; en: string; bn: string }[] = [
  { id: 'task', en: 'Task', bn: 'কাজ' },
  { id: 'coherence', en: 'Coherence', bn: 'সুসংগতি' },
  { id: 'vocabulary', en: 'Vocabulary', bn: 'শব্দভান্ডার' },
  { id: 'accuracy', en: 'Accuracy', bn: 'নির্ভুলতা' },
];

export const isWaiting = (s: Submission | null | undefined) =>
  s?.status === 'pending' || s?.status === 'working';

/** Words as the rubric counts them: anything between spaces or line breaks. */
export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

@Injectable({ providedIn: 'root' })
export class SchreibenApi {
  private readonly http = inject(HttpClient);

  submit(taskId: string, answer: string): Observable<Submission> {
    return this.http.post<Submission>(SUBMISSIONS_URL, { taskId, answer });
  }

  get(id: string): Observable<Submission> {
    return this.http.get<Submission>(`${SUBMISSIONS_URL}/${id}`);
  }

  forTask(taskId: string): Observable<Submission[]> {
    return this.http.get<Submission[]>(SUBMISSIONS_URL, { params: { taskId } });
  }
}
