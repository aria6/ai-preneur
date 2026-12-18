import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The kit's example scenes (src/remotion/kit/examples, type-checked with the package). */
const EXAMPLES_DIR = fileURLToPath(new URL('../src/remotion/kit/examples', import.meta.url));

/** Example scenes (checked like any scene) for the Sutradara's prompt: name → code. */
export function kitExamples(): { name: string; code: string }[] {
  const dir = EXAMPLES_DIR;
  return readdirSync(dir)
    .filter((name) => name.endsWith('.tsx'))
    .toSorted()
    .map((name) => ({
      name: name.replace(/\.tsx$/, ''),
      code: readFileSync(join(dir, name), 'utf8'),
    }));
}
