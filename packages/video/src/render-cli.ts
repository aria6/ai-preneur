/**
 * Render one reel in its own process (the API spawns it with low priority, one at a
 * time): `node render-cli.js <job.json>`. Progress lines go to stderr as
 * "progress 0.42"; the result is the last stdout line (JSON).
 */
import { readFile } from 'node:fs/promises';

import { renderReel, type RenderJob } from './render.js';

const file = process.argv[2];
if (!file) {
  process.stderr.write('Pemakaian: render-cli <job.json>\n');
  process.exit(2);
}

try {
  const job = JSON.parse(await readFile(file, 'utf8')) as RenderJob;
  let last = -1;
  const result = await renderReel(job, (fraction) => {
    const percent = Math.floor(fraction * 100);
    if (percent !== last) {
      last = percent;
      process.stderr.write(`progress ${fraction.toFixed(2)}\n`);
    }
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(0);
} catch (error) {
  process.stderr.write(`error ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
