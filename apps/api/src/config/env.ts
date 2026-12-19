import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

/**
 * Repo-root `.env`. `src/config` and `dist/config` sit at the same depth,
 * so this path is valid both under `tsx` (dev) and `node dist` (prod).
 */
const ROOT_ENV_FILE = resolve(import.meta.dirname, '../../../../.env');

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().min(1).default('localhost'),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  /** Express "trust proxy": false | true | hop count | comma-separated subnets. */
  TRUST_PROXY: z.string().default('false'),
  DATABASE_URL: z
    .string({ error: 'DATABASE_URL is required' })
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must start with postgres:// or postgresql://'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  SESSION_TTL_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .default(24 * 7),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(60 * 24 * 30)
    .default(60 * 24),
  /** Defaults to true in production. Must be true whenever the site is served over HTTPS. */
  SESSION_COOKIE_SECURE: booleanString.optional(),
  /** Google API key used to read publicly shared Drive folders (Social Media AIgency). */
  GOOGLE_API_KEY: z.string().trim().optional(),
  /** 32-byte base64 key encrypting social media tokens: `openssl rand -base64 32`. */
  SOCIAL_CREDENTIALS_KEY: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || Buffer.from(value, 'base64').length === 32, {
      message: 'SOCIAL_CREDENTIALS_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)',
    }),
  /** Runs the scheduled-upload worker (real uploads to Instagram at each row's schedule). */
  SOCIAL_PUBLISHER_ENABLED: booleanString.default(false),
  SOCIAL_PUBLISHER_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(30),
  /** Admin Sosmed AIgent: automatic pulls, AI reply drafts, sending approved replies. */
  SOCIAL_ADMIN_ENABLED: booleanString.default(true),
  /** Runs queued Bank Idea researches (one at a time). */
  BANK_IDEA_WORKER_ENABLED: booleanString.default(true),
  BANK_IDEA_WORKER_INTERVAL_SECONDS: z.coerce.number().int().min(2).max(600).default(10),
  /** AI provider for Bank Idea. Only the Claude Code CLI today. */
  BANK_IDEA_AI_PROVIDER: z.enum(['claude-cli']).default('claude-cli'),
  /** Path or name of the Claude Code CLI binary (must be installed and logged in on the server). */
  BANK_IDEA_CLAUDE_BIN: z.string().trim().min(1).default('claude'),
  /** Optional model alias/name passed with --model (e.g. sonnet, opus). Empty = CLI default. */
  BANK_IDEA_CLAUDE_MODEL: z.string().trim().optional(),
  /** A research is stopped (and marked failed) after this long. */
  BANK_IDEA_RESEARCH_TIMEOUT_MINUTES: z.coerce.number().int().min(2).max(60).default(15),
  /** Runs queued Project Manager HQ AI jobs (charter, delegation, HQ tasks, final report). */
  BD_WORKER_ENABLED: booleanString.default(true),
  BD_WORKER_INTERVAL_SECONDS: z.coerce.number().int().min(2).max(600).default(10),
  BD_DRAFT_TIMEOUT_MINUTES: z.coerce.number().int().min(2).max(60).default(15),
  PM_HQ_WORKER_ENABLED: booleanString.default(true),
  PM_HQ_WORKER_INTERVAL_SECONDS: z.coerce.number().int().min(2).max(600).default(10),
  /** An HQ research task is stopped (and marked failed) after this long. Uses the BANK_IDEA_CLAUDE_* CLI settings. */
  PM_HQ_TASK_TIMEOUT_MINUTES: z.coerce.number().int().min(2).max(60).default(15),
  /** Renders campaign videos (Remotion), one at a time in a low-priority child process. */
  VIDEO_RENDER_ENABLED: booleanString.default(true),
  /** Narration: edge (Microsoft Edge voices) or silent (testing without TTS). */
  VIDEO_TTS_PROVIDER: z.enum(['edge', 'silent']).default('edge'),
  /** Chrome/Chromium for rendering; empty = Remotion downloads its headless shell once. */
  VIDEO_BROWSER_EXECUTABLE: z.string().trim().optional(),
  /** Frames rendered in parallel; 1 keeps RAM low on a small VPS. */
  VIDEO_RENDER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
  /** Sutradara Adegan: the AI writes an animation scene (code) per animasi-2d screen. */
  VIDEO_DIRECTOR_ENABLED: booleanString.default(true),
  /** Penilai Adegan: the AI looks at stills of the directed scenes and fixes unclear ones. */
  VIDEO_DIRECTOR_REVIEW: booleanString.default(true),
  /**
   * Local clone of the scene-code repository (e.g. aria6/ai-preneur-videos): every directed
   * video is written there as a folder and committed. Empty = no mirror.
   */
  VIDEO_REPO_DIR: z.string().trim().optional(),
  /** Push the scene repository after each commit (needs a deploy key with write access). */
  VIDEO_REPO_PUSH: booleanString.default(true),
  /** Where rendered videos/thumbnails are stored (default: <repo>/storage/media). */
  MEDIA_DIR: z.string().trim().optional(),
  /**
   * Public base URL of this API (e.g. https://app.example.com/api), so Instagram can fetch
   * the cover of campaign Reels. Empty = Reels are posted without a custom cover.
   */
  VIDEO_PUBLIC_URL: z.string().trim().url().optional().or(z.literal('')),
  /** Hours (WIB, "HH-HH") when content videos are rendered; empty = any time. */
  VIDEO_RENDER_HOURS: z
    .string()
    .trim()
    .regex(/^(\d{1,2})-(\d{1,2})$|^$/, 'VIDEO_RENDER_HOURS harus berformat HH-HH, mis. 0-6')
    .default('0-6'),
});

export interface AuthConfig {
  sessionTtlHours: number;
  sessionIdleTimeoutMinutes: number;
  cookieName: string;
  cookieSecure: boolean;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  server: {
    host: string;
    port: number;
    shutdownTimeoutMs: number;
    trustProxy: boolean | number | string;
  };
  cors: { origins: string[] };
  database: { url: string; poolMax: number };
  auth: AuthConfig;
  social: SocialConfig;
  bankIdea: BankIdeaConfig;
  businessDevelopment: BusinessDevelopmentConfig;
  pmHq: PmHqConfig;
}

export interface PmHqConfig {
  workerEnabled: boolean;
  workerIntervalMs: number;
  taskTimeoutMs: number;
  video: VideoConfig;
}

function parseHours(value: string): { start: number; end: number } | null {
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!match) return null;
  const start = Number(match[1]) % 24;
  const end = Number(match[2]) % 24;
  return start === end ? null : { start, end };
}

export interface VideoConfig {
  /** Off-peak hours (WIB) for content renders; null = any time. Samples always run. */
  renderHours: { start: number; end: number } | null;
  renderEnabled: boolean;
  tts: 'edge' | 'silent';
  browserExecutable: string | null;
  concurrency: number;
  mediaDir: string;
  /** Public API base URL for cover links (VIDEO_PUBLIC_URL), or null. */
  publicUrl: string | null;
  /** Signs cover links (derived from SOCIAL_CREDENTIALS_KEY), or null. */
  coverSecret: string | null;
  /** Sutradara Adegan on (VIDEO_DIRECTOR_ENABLED). */
  directorEnabled: boolean;
  /** Penilai Adegan on (VIDEO_DIRECTOR_REVIEW). */
  directorReview: boolean;
  /** Local clone of the scene-code repository, or null (no mirror). */
  repoDir: string | null;
  repoPush: boolean;
}

/** BD Manager AIgent "Cek Proyeksi" worker (same Claude CLI and AI slot as Bank Idea). */
export interface BusinessDevelopmentConfig {
  workerEnabled: boolean;
  workerIntervalMs: number;
  draftTimeoutMs: number;
}

export interface BankIdeaConfig {
  workerEnabled: boolean;
  workerIntervalMs: number;
  provider: 'claude-cli';
  claudeBin: string;
  claudeModel: string | null;
  researchTimeoutMs: number;
}

export interface SocialConfig {
  googleApiKey: string | null;
  credentialsKey: string | null;
  publisherEnabled: boolean;
  publisherIntervalMs: number;
  adminEnabled: boolean;
}

/**
 * Loads the repo-root `.env` into `process.env`.
 * Variables already set in the real environment always win.
 */
export function loadEnvFile(path: string = ROOT_ENV_FILE): void {
  loadDotenv({ path, quiet: true });
}

function parseTrustProxy(value: string): boolean | number | string {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'false' || normalized === '') return false;
  if (normalized === 'true') return true;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return value.trim();
}

/**
 * Validates environment variables and returns a typed, immutable config.
 * Throws with a readable list of problems so the process fails fast at startup.
 */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';
  const cookieSecure = env.SESSION_COOKIE_SECURE ?? isProduction;

  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction,
    logLevel: env.LOG_LEVEL,
    server: {
      host: env.API_HOST,
      port: env.API_PORT,
      shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
      trustProxy: parseTrustProxy(env.TRUST_PROXY),
    },
    cors: {
      origins: env.CORS_ORIGIN.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    },
    database: {
      url: env.DATABASE_URL,
      poolMax: env.DATABASE_POOL_MAX,
    },
    auth: {
      sessionTtlHours: env.SESSION_TTL_HOURS,
      sessionIdleTimeoutMinutes: env.SESSION_IDLE_TIMEOUT_MINUTES,
      // `__Host-` binds the cookie to this exact host, HTTPS-only, path `/`.
      cookieName: cookieSecure ? '__Host-aip_session' : 'aip_session',
      cookieSecure,
    },
    social: {
      googleApiKey: env.GOOGLE_API_KEY || null,
      credentialsKey: env.SOCIAL_CREDENTIALS_KEY || null,
      publisherEnabled: env.SOCIAL_PUBLISHER_ENABLED,
      publisherIntervalMs: env.SOCIAL_PUBLISHER_INTERVAL_SECONDS * 1000,
      adminEnabled: env.SOCIAL_ADMIN_ENABLED,
    },
    bankIdea: {
      workerEnabled: env.BANK_IDEA_WORKER_ENABLED,
      workerIntervalMs: env.BANK_IDEA_WORKER_INTERVAL_SECONDS * 1000,
      provider: env.BANK_IDEA_AI_PROVIDER,
      claudeBin: env.BANK_IDEA_CLAUDE_BIN,
      claudeModel: env.BANK_IDEA_CLAUDE_MODEL || null,
      researchTimeoutMs: env.BANK_IDEA_RESEARCH_TIMEOUT_MINUTES * 60_000,
    },
    businessDevelopment: {
      workerEnabled: env.BD_WORKER_ENABLED,
      workerIntervalMs: env.BD_WORKER_INTERVAL_SECONDS * 1000,
      draftTimeoutMs: env.BD_DRAFT_TIMEOUT_MINUTES * 60_000,
    },
    pmHq: {
      workerEnabled: env.PM_HQ_WORKER_ENABLED,
      workerIntervalMs: env.PM_HQ_WORKER_INTERVAL_SECONDS * 1000,
      taskTimeoutMs: env.PM_HQ_TASK_TIMEOUT_MINUTES * 60_000,
      video: {
        renderEnabled: env.VIDEO_RENDER_ENABLED,
        tts: env.VIDEO_TTS_PROVIDER,
        browserExecutable: env.VIDEO_BROWSER_EXECUTABLE || null,
        concurrency: env.VIDEO_RENDER_CONCURRENCY,
        renderHours: parseHours(env.VIDEO_RENDER_HOURS),
        mediaDir: resolve(
          env.MEDIA_DIR || resolve(import.meta.dirname, '../../../../storage/media'),
        ),
        publicUrl: env.VIDEO_PUBLIC_URL ? env.VIDEO_PUBLIC_URL.replace(/\/+$/, '') : null,
        coverSecret: env.SOCIAL_CREDENTIALS_KEY || null,
        directorEnabled: env.VIDEO_DIRECTOR_ENABLED,
        directorReview: env.VIDEO_DIRECTOR_REVIEW,
        repoDir: env.VIDEO_REPO_DIR ? resolve(env.VIDEO_REPO_DIR) : null,
        repoPush: env.VIDEO_REPO_PUSH,
      },
    },
  });
}
