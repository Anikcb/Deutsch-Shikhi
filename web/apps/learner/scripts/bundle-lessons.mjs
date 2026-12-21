// Copies the lesson files from content-samples into tmp/lesson-data, laid out like the
// Content service API, so the learner app can show lessons when the service is down
// (see offlineContentInterceptor). The build copies tmp/lesson-data to /data/lessons.
//
//   <kind>/<LEVEL>/index.json   the level's lessons in learning order, as LessonSummary[]
//   <kind>/<LEVEL>/<slug>.json  one lesson, byte for byte as in content-samples
//
// Order and exercise counts follow the Content service's LessonImporter: files sort by
// name (NN-slug.json); grammar counts "exercises", speaking "cards", the other kinds count "questions".
// A level without lessons gets an empty list, as from the API.
//
// Run from the web/ folder: node apps/learner/scripts/bundle-lessons.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SOURCE = '../content-samples';
const TARGET = 'tmp/lesson-data';
const KINDS = ['grammar', 'listening', 'reading', 'speaking', 'tests'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

await rm(TARGET, { recursive: true, force: true });
let total = 0;

for (const kind of KINDS) {
  const kindDir = join(SOURCE, kind);
  const folders = await readdir(kindDir);

  for (const level of LEVELS) {
    const files = (
      folders.includes(level) ? await readdir(join(kindDir, level)) : []
    )
      .filter((f) => f.endsWith('.json'))
      .sort();
    const outDir = join(TARGET, kind, level);
    await mkdir(outDir, { recursive: true });

    const index = [];
    for (const file of files) {
      const body = await readFile(join(kindDir, level, file), 'utf8');
      const lesson = JSON.parse(body);
      const exercises =
        lesson[
          { grammar: 'exercises', speaking: 'cards' }[kind] ?? 'questions'
        ];
      index.push({
        slug: lesson.slug,
        level: lesson.level,
        title: lesson.title,
        summary: lesson.summary,
        exercises: Array.isArray(exercises) ? exercises.length : 0,
      });
      await writeFile(join(outDir, `${lesson.slug}.json`), body);
    }
    await writeFile(join(outDir, 'index.json'), JSON.stringify(index));
    total += index.length;
  }
}

console.log(`Bundled ${total} lessons into ${TARGET}.`);
