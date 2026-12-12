import type { SmSceneVisual, SmVideoSegment } from '@ai-preneur/shared';

import { ICONS } from './icons.generated.js';
import { ILLUSTRATIONS } from './illustration-list.js';

/**
 * The picture catalog of the `animasi-2d` style: flat full-color illustrations
 * (`gambar-*`) and outline icons (Tabler, MIT). The Creator may only use these names;
 * anything else is replaced by the closest match of the screen's text.
 */
const KEYWORDS: Record<string, string[]> = {
  ...ILLUSTRATIONS,
  ...Object.fromEntries(Object.entries(ICONS).map(([key, icon]) => [key, icon.k])),
};

export const ASSET_KEYS: readonly string[] = Object.keys(KEYWORDS);
const FALLBACK = 'gambar-ide';

export function isAsset(key: string | undefined): key is string {
  return !!key && key in KEYWORDS;
}

/** Compact list for the Creator prompt: "key (kata kunci)". */
export function assetCatalogForPrompt(): string {
  const illustrations = Object.keys(ILLUSTRATIONS).join(', ');
  const icons = Object.entries(ICONS)
    .map(([key, icon]) => `${key} (${icon.k.slice(0, 2).join('/')})`)
    .join(', ');
  return `Ilustrasi berwarna (utamakan untuk gambar utama): ${illustrations}\nIkon garis: ${icons}`;
}

const normalize = (text: string) =>
  ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')} `;

/** Best picture for a piece of text (keyword hits; illustrations win ties). */
export function pickAsset(text: string, avoid: ReadonlySet<string> = new Set()): string {
  const haystack = normalize(text);
  let best: { key: string; score: number } | null = null;
  for (const [key, words] of Object.entries(KEYWORDS)) {
    let score = 0;
    for (const word of words) if (haystack.includes(` ${word} `)) score += word.length;
    if (score === 0) continue;
    if (key.startsWith('gambar-')) score += 0.5;
    if (avoid.has(key)) score -= 0.25;
    if (!best || score > best.score) best = { key, score };
  }
  return best?.key ?? FALLBACK;
}

/** The closing screen shows what it asks for (save, share, comment, follow). */
function ctaAsset(text: string): string {
  const value = normalize(text);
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
 * A complete, renderable visual for one screen: unknown pictures replaced, scenes that
 * lack their data (items, number) fall back to a big picture.
 */
export function resolveVisual(
  segment: SmVideoSegment,
  used: Set<string>,
  cta = false,
): SmSceneVisual {
  const source = segment.visual;
  const text = `${segment.heading} ${segment.text} ${segment.narration}`;
  const icon = isAsset(source?.icon) ? source.icon : cta ? ctaAsset(text) : pickAsset(text, used);
  used.add(icon);
  let scene = source?.scene ?? 'ikon';
  const items = (source?.items ?? []).slice(0, MAX_ITEMS[scene]).map((item) => ({
    ...item,
    icon: isAsset(item.icon) ? item.icon : pickAsset(item.label, used),
  }));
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
