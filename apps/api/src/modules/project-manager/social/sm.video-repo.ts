import { execFile } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { PmSmCampaignRow, PmSmContentRow } from '@ai-preneur/database';
import { recipeScreens, type SmVideoRecipe } from '@ai-preneur/shared';

import type { Logger } from '../../../core/logger.js';

const run = promisify(execFile);

export interface VideoRepoEntry {
  projectTitle: string;
  campaign: PmSmCampaignRow;
  content: PmSmContentRow;
  recipe: SmVideoRecipe;
  /** Screens (re)written this time. */
  screens: number[];
}

export interface VideoRepo {
  /** Writes the video's folder and commits it (in the background; never throws). */
  save(entry: VideoRepoEntry): void;
}

const slug = (text: string, max = 40) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '') || 'tanpa-judul';

const screenFile = (recipe: SmVideoRecipe, index: number) =>
  index === 0
    ? '00-hook'
    : index === recipe.points.length + 1
      ? `${String(index).padStart(2, '0')}-cta`
      : `${String(index).padStart(2, '0')}-poin-${index}`;

/** `/* … *\/`-safe comment text. */
const comment = (text: string) => text.replace(/\*\//g, '* /');

/**
 * The scene-code repository (e.g. aria6/ai-preneur-videos), like list-of-video-ai: one
 * folder per video with its script and one file per directed scene, committed (and pushed)
 * after every write — the history of each "Tulis ulang adegan" is the git log.
 */
export function createVideoRepo(deps: { dir: string; push: boolean; logger: Logger }): VideoRepo {
  const { dir, push, logger } = deps;
  let queue: Promise<void> = Promise.resolve();
  const git = (...args: string[]) => run('git', ['-C', dir, ...args], { timeout: 120_000 });

  async function write(entry: VideoRepoEntry): Promise<void> {
    const { campaign, content, recipe } = entry;
    const folder = join(
      `${slug(entry.projectTitle)}-${campaign.id.slice(0, 8)}`,
      `${content.ref.toLowerCase()}-${slug(content.title)}`,
    );
    const root = join(dir, folder);
    await rm(join(root, 'adegan'), { recursive: true, force: true });
    await mkdir(join(root, 'adegan'), { recursive: true });
    const screens = recipeScreens(recipe);
    const status = screens.map((segment, index) => ({
      layar: screenFile(recipe, index),
      status: segment.scene?.status ?? 'template',
      versi: segment.scene?.version ?? 0,
      ...(segment.scene?.error ? { masalah: segment.scene.error } : {}),
    }));
    // The script without the code (the code lives in adegan/).
    const script = {
      ...recipe,
      hook: { ...recipe.hook, scene: undefined },
      points: recipe.points.map((point) => ({ ...point, scene: undefined })),
      cta: { ...recipe.cta, scene: undefined },
    };
    await writeFile(
      join(root, 'naskah.json'),
      `${JSON.stringify(
        {
          konten: { ref: content.ref, judul: content.title, tayang: content.scheduledAt },
          campaign: { id: campaign.id, akun: campaign.accountUsername },
          adegan: status,
          naskah: script,
        },
        null,
        2,
      )}\n`,
    );
    for (const [index, segment] of screens.entries()) {
      const scene = segment.scene;
      if (!scene?.code) continue;
      const header = [
        `/*`,
        ` * ${content.ref} · ${comment(content.title)} — layar ${screenFile(recipe, index)}`,
        ` * Status: ${scene.status} (versi ${scene.version})`,
        ` * Narasi: ${comment(segment.narration)}`,
        ` * Rencana adegan: ${comment(segment.plan ?? '-')}`,
        ...(scene.note ? [` * Catatan owner: ${comment(scene.note)}`] : []),
        ...(scene.error ? [` * Masalah: ${comment(scene.error.replace(/\n/g, ' | '))}`] : []),
        ` * Suara: ${JSON.stringify(scene.sounds)} · tahan ${scene.hold} dtk`,
        ` */`,
      ].join('\n');
      await writeFile(
        join(root, 'adegan', `${screenFile(recipe, index)}.tsx`),
        `${header}\n${scene.code}\n`,
      );
    }
    await git('add', '-A', folder);
    const staged = await git('diff', '--cached', '--quiet').then(
      () => false,
      () => true,
    );
    if (!staged) return;
    const ok = status.filter((item) => item.status === 'ok').length;
    await git(
      '-c',
      'user.name=AI Preneur',
      '-c',
      'user.email=ai-preneur@localhost',
      'commit',
      '-m',
      `Adegan ${content.ref} ${content.title.slice(0, 60)}: ${ok}/${status.length} layar (${entry.screens.map((index) => screenFile(recipe, index)).join(', ')})`,
    );
    if (push) await git('push', '--quiet', 'origin', 'HEAD');
  }

  return {
    save(entry) {
      queue = queue
        .then(() => write(entry))
        .catch((error: unknown) => {
          logger.warn('Scene repository not updated', {
            contentId: entry.content.id,
            message: error instanceof Error ? error.message : String(error),
          });
        });
    },
  };
}
