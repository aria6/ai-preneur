// Bundles the Remotion compositions once at build time (dist/bundle), so the server
// only renders and never runs webpack.
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { bundle } from '@remotion/bundler';

const outDir = fileURLToPath(new URL('../dist/bundle', import.meta.url));
await rm(outDir, { recursive: true, force: true });
await bundle({
  entryPoint: fileURLToPath(new URL('../src/remotion/index.ts', import.meta.url)),
  outDir,
});
console.log(`Remotion bundle → ${outDir}`);
