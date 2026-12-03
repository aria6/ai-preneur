import type { Database } from '@ai-preneur/database';

import type { Logger } from '../../core/logger.js';
import { createCredentialsCipher, parseCredentialsKey } from './security/credentials-cipher.js';
import { createPerformanceService } from './services/performance.service.js';

/** A Publisher idea that has an Instagram account (what a campaign posts from). */
export interface SocialInstagramIdea {
  batchId: string;
  ideaNumber: number;
  title: string;
  username: string | null;
  /** Account status in Publisher: connected, or why it needs attention. */
  status: string;
  archived: boolean;
}

/** One recent Instagram post with the numbers a strategist reads. */
export interface SocialPostSummary {
  caption: string;
  timestamp: string | null;
  productType: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
}

/** Read-only view of the social-media module for other modules (PM HQ departments). */
export interface SocialMediaLookup {
  instagramIdeas(): Promise<SocialInstagramIdea[]>;
  /** The latest posts of the idea's Instagram account, live from Instagram. Throws on failure. */
  recentInstagramPosts(batchId: string, limit: number): Promise<SocialPostSummary[]>;
}

export function createSocialMediaLookup(deps: {
  db: Database;
  logger: Logger;
  credentialsKey: string | null;
}): SocialMediaLookup {
  const performance = createPerformanceService({
    db: deps.db,
    logger: deps.logger,
    cipher: createCredentialsCipher(parseCredentialsKey(deps.credentialsKey ?? undefined)),
  });

  return {
    async instagramIdeas() {
      const ideas = [
        ...(await performance.listIdeas('active')),
        ...(await performance.listIdeas('archived')),
      ];
      return ideas.flatMap((idea) => {
        const account = idea.accounts.find((candidate) => candidate.platform === 'instagram');
        if (!account) return [];
        return [
          {
            batchId: idea.id,
            ideaNumber: idea.ideaNumber,
            title: idea.title,
            username: account.username,
            status: account.status,
            archived: idea.archivedAt !== null,
          },
        ];
      });
    },

    async recentInstagramPosts(batchId, limit) {
      const page = await performance.instagramMedia(batchId, undefined, false);
      return page.items.slice(0, limit).map((post) => ({
        caption: post.caption,
        timestamp: post.timestamp,
        productType: post.productType,
        views: post.metrics.views,
        reach: post.metrics.reach,
        likes: post.metrics.likes,
        comments: post.metrics.comments,
        shares: post.metrics.shares,
        saved: post.metrics.saved,
      }));
    },
  };
}
