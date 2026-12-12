import { copyFile, mkdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/**
 * Rendered media on local disk (videos, thumbnails). Keys are relative paths such as
 * "campaigns/<id>/<render>/video.mp4". A small interface so it can move to object
 * storage (e.g. Cloudflare R2) later without touching the callers.
 */
export interface MediaStorage {
  readonly root: string;
  /** Absolute path of a key (for streaming). */
  path(key: string): string;
  /** Moves a finished file into storage; returns its size in bytes. */
  put(key: string, sourceFile: string): Promise<number>;
  /** Deletes a key or a whole folder (prefix). Missing = fine. */
  remove(keyOrPrefix: string): Promise<void>;
}

export function createMediaStorage(root: string): MediaStorage {
  const base = resolve(root);
  const path = (key: string) => {
    const full = resolve(base, key);
    if (full !== base && !full.startsWith(base + sep))
      throw new Error(`Kunci media tidak valid: ${key}`);
    return full;
  };
  return {
    root: base,
    path,
    async put(key, sourceFile) {
      const target = path(key);
      await mkdir(dirname(target), { recursive: true });
      try {
        await rename(sourceFile, target);
      } catch {
        // Different file systems (e.g. /tmp on another disk): copy then delete.
        await copyFile(sourceFile, target);
        await unlink(sourceFile);
      }
      return (await stat(target)).size;
    },
    async remove(keyOrPrefix) {
      await rm(path(keyOrPrefix), { recursive: true, force: true });
    },
  };
}

export const campaignMediaPrefix = (campaignId: string) => join('campaigns', campaignId);
