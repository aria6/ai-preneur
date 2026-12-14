import { fileURLToPath } from 'node:url';

export {
  missingPictures,
  normalizeName,
  PictureLibrary,
  scenePictureNames,
  type LibraryPicture,
} from './assets/catalog.js';
export { kitExamples } from './kit-examples.js';

/**
 * The kit reference and example scenes for the Sutradara Adegan's prompt. Loaded on demand
 * (it pulls in the TypeScript compiler).
 */
export async function kitPromptMaterial(): Promise<{
  reference: string;
  examples: { name: string; code: string }[];
}> {
  const { kitExamples, kitReference } = await import('./directed.js');
  return { reference: kitReference(), examples: kitExamples() };
}
export { ILLUSTRATIONS } from './assets/illustration-list.js';
export { ILLUSTRATION_SVGS } from './assets/illustration-svgs.generated.js';
export { listEdgeVoices, previewVoice, synthesize } from './tts.js';
export type { EdgeVoice, TtsProvider, VoiceOptions } from './tts.js';
export type { RenderJob, RenderResult } from './render.js';

/**
 * Entry of the render child process (see render-cli.ts). Always the built file: in dev
 * (API under tsx, this module loaded from src) it still points at dist.
 */
export const RENDER_CLI_PATH = fileURLToPath(
  new URL(
    import.meta.url.endsWith('.ts') ? '../dist/render-cli.js' : './render-cli.js',
    import.meta.url,
  ),
);
