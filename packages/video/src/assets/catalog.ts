import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import type { SmSceneVisual, SmVideoSegment } from '@ai-preneur/shared';

import { EMOJI_INDEX } from './emoji-index.generated.js';
import { ICONS } from './icons.generated.js';
import { ILLUSTRATIONS } from './illustration-list.js';

/**
 * The picture library of the `animasi-2d` style, searched by words (Indonesian or
 * English), so any niche finds a picture without a catalog in the AI prompt:
 * - `gambar-*`: our own flat illustrations (src/remotion/Illustration.tsx);
 * - `emoji:<name>`: Fluent Emoji Flat (Microsoft, MIT) — ±1,600 objects, animals,
 *   food, tools, people… (keywords from Unicode CLDR, en + id);
 * - other names: Tabler outline icons (MIT), for abstract symbols.
 */

type Kind = 'illustration' | 'emoji' | 'icon';
interface Entry {
  key: string;
  kind: Kind;
  /** Normalized phrases the picture is called (rank first). */
  names: string[];
  /** Normalized related keyword phrases. */
  words: string[];
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const ENTRIES: Entry[] = [
  ...Object.entries(ILLUSTRATIONS).map(([key, words]) => ({
    key,
    kind: 'illustration' as const,
    names: words.map(normalize),
    words: [],
  })),
  ...Object.entries(EMOJI_INDEX).map(([name, [names, words]]) => ({
    key: `emoji:${name}`,
    kind: 'emoji' as const,
    names: names.map(normalize),
    words: words.map(normalize),
  })),
  ...Object.entries(ICONS).map(([key, icon]) => ({
    key,
    kind: 'icon' as const,
    names: [normalize(key)],
    words: icon.k.map(normalize),
  })),
];
const BY_KEY = new Map(ENTRIES.map((entry) => [entry.key, entry]));
const FALLBACK = 'gambar-ide';
/** Concrete objects read better as full-color pictures than as outline icons. */
const KIND_BONUS: Record<Kind, number> = { illustration: 1.5, emoji: 1, icon: 0 };

export function isAsset(key: string | undefined): key is string {
  return !!key && BY_KEY.has(key);
}

/**
 * Best picture for some words. A keyword equal to the whole query wins; otherwise
 * keywords found inside the text score by length (short ones only as whole query).
 */
export function findAsset(text: string, avoid: ReadonlySet<string> = new Set()): string | null {
  const query = normalize(text);
  if (!query) return null;
  const padded = ` ${query} `;
  let best: { key: string; score: number } | null = null;
  for (const entry of ENTRIES) {
    let score = 0;
    const consider = (word: string, exact: number, weight: number) => {
      if (!word) return;
      if (word === query) score = Math.max(score, exact);
      else if (word.length >= 4 && padded.includes(` ${word} `))
        score = Math.max(score, (word.length + word.split(' ').length * 3) * weight);
    };
    for (const name of entry.names) consider(name, 200, 1.3);
    for (const word of entry.words) consider(word, 100, 1);
    if (score === 0) continue;
    score += KIND_BONUS[entry.kind];
    // Already on screen: only a tie-breaker, never worth a worse kind of picture.
    if (avoid.has(entry.key)) score -= 0.4;
    if (!best || score > best.score) best = { key: entry.key, score };
  }
  return best?.key ?? null;
}

/** An exact catalog name, or the best match of a description. */
export function resolveAsset(
  value: string | undefined,
  avoid?: ReadonlySet<string>,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  // Exact names of our pictures (the outline icons are found by words, so "fish" gets the
  // full-color fish rather than the outline one).
  if ((trimmed.startsWith('emoji:') || trimmed.startsWith('gambar-')) && isAsset(trimmed))
    return trimmed;
  return findAsset(trimmed, avoid);
}

export function pickAsset(text: string, avoid: ReadonlySet<string> = new Set()): string {
  return findAsset(text, avoid) ?? FALLBACK;
}

/** The closing screen shows what it asks for (save, share, comment, follow). */
function ctaAsset(text: string): string {
  const value = ` ${normalize(text)}`;
  if (/ (simpan|save)/.test(value)) return 'bookmark';
  if (/ (bagikan|share|kirim ke)/.test(value)) return 'share';
  if (/ (komentar|comment|tulis)/.test(value)) return 'message';
  if (/ (kunjungi|link|visit)/.test(value)) return 'world';
  return 'heart';
}

const MAX_ITEMS: Record<SmSceneVisual['scene'], number> = {
  ikon: 0,
  banding: 2,
  langkah: 4,
  angka: 0,
  grafik: 4,
  'daftar-ikon': 4,
  'sebab-akibat': 2,
  kutipan: 0,
};
const MIN_ITEMS: Partial<Record<SmSceneVisual['scene'], number>> = {
  banding: 2,
  langkah: 2,
  grafik: 2,
  'daftar-ikon': 2,
  'sebab-akibat': 2,
};

/**
 * A complete, renderable visual for one screen: pictures resolved to catalog names,
 * scenes that lack their data (items, number) fall back to a big picture.
 */
export function resolveVisual(
  segment: SmVideoSegment,
  used: Set<string>,
  cta = false,
): SmSceneVisual {
  const source = segment.visual;
  const text = `${segment.heading} ${segment.text} ${segment.narration}`;
  const icon = resolveAsset(source?.icon, used) ?? (cta ? ctaAsset(text) : pickAsset(text, used));
  used.add(icon);
  let scene = source?.scene ?? 'ikon';
  const items = (source?.items ?? []).slice(0, MAX_ITEMS[scene]).map((item) => {
    const picture = resolveAsset(item.icon, used) ?? pickAsset(item.label, used);
    used.add(picture);
    return { ...item, icon: picture };
  });
  if (items.length < (MIN_ITEMS[scene] ?? 0)) scene = 'ikon';
  if (scene === 'grafik' && items.some((item) => item.value === undefined)) scene = 'daftar-ikon';
  if (scene === 'angka' && !source?.number?.trim()) scene = 'ikon';
  return {
    scene,
    icon,
    ...(source?.number ? { number: source.number } : {}),
    items: scene === 'ikon' || scene === 'angka' || scene === 'kutipan' ? [] : items,
  };
}

// ---- Emoji SVGs ----------------------------------------------------------------------

let emojiBodies: Record<string, { body: string }> | null = null;

/** Self-contained SVG (as a data URI) of every `emoji:*` key, for the Remotion props. */
export function emojiPictures(keys: Iterable<string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of keys) {
    if (!key.startsWith('emoji:') || result[key]) continue;
    if (!emojiBodies) {
      const require = createRequire(import.meta.url);
      const file = require.resolve('@iconify-json/fluent-emoji-flat/icons.json');
      emojiBodies = (
        JSON.parse(readFileSync(file, 'utf8')) as { icons: Record<string, { body: string }> }
      ).icons;
    }
    const body = emojiBodies[key.slice(6)]?.body;
    if (!body) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`;
    result[key] = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  }
  return result;
}
