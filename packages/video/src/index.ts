import { fileURLToPath } from 'node:url';

export { ASSET_KEYS, assetCatalogForPrompt, isAsset } from './assets/catalog.js';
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
