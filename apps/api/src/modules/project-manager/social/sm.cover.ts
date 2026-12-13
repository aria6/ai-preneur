import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import { pmSmRenders, eq, type Database } from '@ai-preneur/database';
import express, { type Router } from 'express';

import type { VideoConfig } from '../../../config/env.js';
import type { MediaStorage } from '../../../core/media-storage.js';

/**
 * Public cover link of a campaign video: Instagram fetches the Reels cover (`cover_url`)
 * from the internet, so the thumbnail is served without a session — only to whoever has
 * the link, which carries an HMAC of the render id (unguessable, no listing).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function token(secret: string, renderId: string): string {
  return createHmac('sha256', secret).update(`sm-cover:${renderId}`).digest('base64url');
}

/** Public URL of a render's cover, or null when VIDEO_PUBLIC_URL / the secret is not set. */
export function coverUrl(video: VideoConfig, renderId: string): string | null {
  if (!video.publicUrl || !video.coverSecret) return null;
  return `${video.publicUrl}/public/sm-covers/${renderId}/${token(video.coverSecret, renderId)}.jpg`;
}

export function createCoverRouter(deps: {
  db: Database;
  media: MediaStorage;
  secret: string | null;
}): Router {
  const router = express.Router();
  router.get('/:renderId/:file', (req, res, next) => {
    void (async () => {
      const { renderId, file } = req.params;
      const given = /^([\w-]+)\.jpg$/.exec(file ?? '')?.[1];
      if (!deps.secret || !renderId || !UUID.test(renderId) || !given) {
        res.status(404).end();
        return;
      }
      const expected = Buffer.from(token(deps.secret, renderId));
      const actual = Buffer.from(given);
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        res.status(404).end();
        return;
      }
      const [render] = await deps.db
        .select({ thumbnailKey: pmSmRenders.thumbnailKey })
        .from(pmSmRenders)
        .where(eq(pmSmRenders.id, renderId));
      if (!render?.thumbnailKey) {
        res.status(404).end();
        return;
      }
      const path = deps.media.path(render.thumbnailKey);
      const info = await stat(path).catch(() => null);
      if (!info) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(info.size));
      res.setHeader('Cache-Control', 'no-store');
      createReadStream(path).pipe(res);
    })().catch(next);
  });
  return router;
}
