import {
  asc,
  eq,
  inArray,
  isNotNull,
  pmSmIllustrations,
  type Database,
  type PmSmIllustrationRow,
} from '@ai-preneur/database';
import {
  type SmIllustrationDto,
  type SmIllustrationListResponse,
  type SmIllustrationStatus,
  type UpdateSmIllustrationRequest,
} from '@ai-preneur/shared';
import type { SmVideoRecipe } from '@ai-preneur/shared';
import {
  ILLUSTRATION_SVGS,
  ILLUSTRATIONS,
  missingPictures,
  normalizeName,
  type LibraryPicture,
  type PictureLibrary,
} from '@ai-preneur/video';

import type { AiSlot } from '../../../core/ai/ai-slot.js';
import { conflict, fieldError, notFound } from '../../../core/errors.js';
import type { Logger } from '../../../core/logger.js';
import type { PmAi } from '../ai/pm-ai.js';
import type { SmIllustration, SmIllustratorRequest } from '../ai/sm-illustrator.js';

/**
 * Pustaka Ilustrasi: pictures drawn by the AI Illustrator for `animasi-2d` videos. The
 * Creator job draws what its scripts ask for and the library lacks (used right away);
 * the owner can redraw, rename or remove a picture in Sistem → Pustaka Ilustrasi.
 */

/** Pictures drawn per AI call (a bigger batch risks a cut-off answer). */
const BATCH = 8;
const KEY_PREFIX = 'lib:';
const RETRY_MS = 5_000;

const libraryKey = (id: string) => `${KEY_PREFIX}${id}`;

/** The drawn pictures as the renderer takes them (a redraw keeps the old one meanwhile). */
export async function loadLibrary(db: Database): Promise<LibraryPicture[]> {
  const rows = await db
    .select()
    .from(pmSmIllustrations)
    .where(isNotNull(pmSmIllustrations.svg))
    .orderBy(asc(pmSmIllustrations.createdAt));
  return rows.map((row) => ({
    key: libraryKey(row.id),
    names: [row.name, ...row.keywords],
    svg: row.svg!,
  }));
}

/** Saves fresh drawings (new names inserted, existing names updated). */
async function saveDrawings(db: Database, drawings: Iterable<SmIllustration>): Promise<void> {
  for (const drawing of drawings) {
    const name = normalizeName(drawing.name).slice(0, 40);
    await db
      .insert(pmSmIllustrations)
      .values({ name, keywords: drawing.keywords, svg: drawing.svg, status: 'ready' })
      .onConflictDoUpdate({
        target: pmSmIllustrations.name,
        set: {
          keywords: drawing.keywords,
          svg: drawing.svg,
          status: 'ready',
          note: null,
          errorMessage: null,
        },
      });
  }
}

/**
 * Creator job: draws what the scripts ask for and the library lacks, before the renders
 * are queued. Names that failed before are skipped (the owner retries them from the
 * library). Never fails the job: a missing picture becomes a word on screen.
 */
export async function drawMissingPictures(deps: {
  db: Database;
  ai: PmAi;
  logger: Logger;
  library: PictureLibrary;
  recipes: { recipe: SmVideoRecipe; context: string }[];
  signal: AbortSignal;
}): Promise<number> {
  const { db, ai, logger, library } = deps;
  const failed = new Set(
    (
      await db
        .select({ name: pmSmIllustrations.name })
        .from(pmSmIllustrations)
        .where(eq(pmSmIllustrations.status, 'failed'))
    ).map((row) => row.name),
  );
  const requests = new Map<string, SmIllustratorRequest>();
  for (const { recipe, context } of deps.recipes)
    for (const name of missingPictures(recipe, library)) {
      const key = normalizeName(name);
      if (!failed.has(key) && !requests.has(key))
        requests.set(key, { name: key, context, note: null, previous: null });
    }
  let drawn = 0;
  const pending = [...requests.values()];
  for (let start = 0; start < pending.length; start += BATCH) {
    const batch = pending.slice(start, start + BATCH);
    try {
      const { drawings } = await ai.smIllustrator(batch, deps.signal);
      await saveDrawings(db, drawings.values());
      drawn += drawings.size;
      const skipped = batch.filter((request) => !drawings.has(request.name));
      await markFailed(db, skipped, 'AI tidak menghasilkan gambar yang bisa dipakai.');
    } catch (error) {
      if (deps.signal.aborted) throw error;
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('Illustrator failed', { names: batch.map((r) => r.name), message });
      await markFailed(db, batch, message);
    }
  }
  return drawn;
}

async function markFailed(db: Database, requests: SmIllustratorRequest[], message: string) {
  for (const request of requests)
    await db
      .insert(pmSmIllustrations)
      .values({ name: request.name, status: 'failed', errorMessage: message.slice(0, 1000) })
      .onConflictDoUpdate({
        target: pmSmIllustrations.name,
        set: { status: 'failed', errorMessage: message.slice(0, 1000) },
      });
}

function toDto(row: PmSmIllustrationRow): SmIllustrationDto {
  return {
    id: row.id,
    name: row.name,
    keywords: row.keywords,
    svg: row.svg,
    status: row.status as SmIllustrationStatus,
    note: row.note,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createIllustrationService(deps: {
  db: Database;
  ai: PmAi;
  slot: AiSlot;
  logger: Logger;
}) {
  const { db, ai, slot, logger } = deps;
  let running = false;
  let recovered = false;

  /** Redraws the queued pictures in the background, when the AI slot is free. */
  async function drawQueued(): Promise<void> {
    for (;;) {
      const queued = await db
        .select()
        .from(pmSmIllustrations)
        .where(eq(pmSmIllustrations.status, 'queued'))
        .orderBy(asc(pmSmIllustrations.updatedAt))
        .limit(BATCH);
      if (queued.length === 0) return;
      const release = slot.tryAcquire('sm-illustrator');
      if (!release) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        continue;
      }
      try {
        slot.describe(release, `Menggambar ilustrasi: ${queued.map((r) => r.name).join(', ')}`);
        await db
          .update(pmSmIllustrations)
          .set({ status: 'drawing' })
          .where(
            inArray(
              pmSmIllustrations.id,
              queued.map((row) => row.id),
            ),
          );
        const requests = queued.map((row) => ({
          name: row.name,
          context: row.keywords.join(', ') || row.name,
          note: row.note,
          previous: row.svg,
        }));
        try {
          const { drawings } = await ai.smIllustrator(requests, AbortSignal.timeout(12 * 60_000));
          await saveDrawings(db, drawings.values());
          await markDone(
            queued.filter((row) => !drawings.has(row.name)),
            'AI tidak menghasilkan gambar yang bisa dipakai.',
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.warn('Illustration redraw failed', { message });
          await markDone(queued, message);
        }
      } finally {
        release();
      }
    }
  }

  /** A failed redraw keeps the old drawing (status back to ready when there is one). */
  async function markDone(rows: PmSmIllustrationRow[], message: string) {
    for (const row of rows)
      await db
        .update(pmSmIllustrations)
        .set({ status: row.svg ? 'ready' : 'failed', errorMessage: message.slice(0, 1000) })
        .where(eq(pmSmIllustrations.id, row.id));
  }

  function kick(): void {
    if (running) return;
    running = true;
    void drawQueued()
      .catch((error: unknown) =>
        logger.error('Illustration queue failed', {
          message: error instanceof Error ? error.message : String(error),
        }),
      )
      .finally(() => {
        running = false;
      });
  }

  async function findRow(id: string): Promise<PmSmIllustrationRow> {
    const [row] = await db.select().from(pmSmIllustrations).where(eq(pmSmIllustrations.id, id));
    if (!row) throw notFound('Ilustrasi tidak ditemukan.');
    return row;
  }

  return {
    async list(): Promise<SmIllustrationListResponse> {
      if (!recovered) {
        // Drawings cut off by a restart go back to the queue.
        recovered = true;
        await db
          .update(pmSmIllustrations)
          .set({ status: 'queued' })
          .where(eq(pmSmIllustrations.status, 'drawing'));
      }
      const rows = await db.select().from(pmSmIllustrations).orderBy(asc(pmSmIllustrations.name));
      if (rows.some((row) => row.status === 'queued')) kick();
      return {
        items: rows.map(toDto),
        builtIn: Object.entries(ILLUSTRATIONS).map(([key, names]) => ({
          key,
          names,
          svg: ILLUSTRATION_SVGS[key] ?? null,
        })),
      };
    },

    async update(id: string, input: UpdateSmIllustrationRequest): Promise<void> {
      await findRow(id);
      const name = normalizeName(input.name);
      if (!name) throw fieldError('name', 'Nama tidak valid.');
      const [taken] = await db
        .select({ id: pmSmIllustrations.id })
        .from(pmSmIllustrations)
        .where(eq(pmSmIllustrations.name, name));
      if (taken && taken.id !== id) throw conflict('Nama itu sudah dipakai gambar lain.');
      const keywords = [...new Set(input.keywords.map(normalizeName))].filter(
        (word) => word && word !== name,
      );
      await db
        .update(pmSmIllustrations)
        .set({ name, keywords })
        .where(eq(pmSmIllustrations.id, id));
    },

    async redraw(id: string, note: string | undefined): Promise<void> {
      const row = await findRow(id);
      if (row.status === 'queued' || row.status === 'drawing')
        throw conflict('Gambar ini sedang diantrekan/digambar.');
      await db
        .update(pmSmIllustrations)
        .set({ status: 'queued', note: note?.trim() || null, errorMessage: null })
        .where(eq(pmSmIllustrations.id, id));
      logger.info('Illustration redraw queued', { id, name: row.name });
      kick();
    },

    async remove(id: string): Promise<void> {
      await findRow(id);
      await db.delete(pmSmIllustrations).where(eq(pmSmIllustrations.id, id));
    },
  };
}

export type IllustrationService = ReturnType<typeof createIllustrationService>;
