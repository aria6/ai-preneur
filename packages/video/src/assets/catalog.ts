import {
  SM_COMPOSE_LAYOUT_INFO,
  type SmSceneVisual,
  type SmVideoSegment,
} from '@ai-preneur/shared';

import { ILLUSTRATIONS } from './illustration-list.js';

/**
 * The pictures of the template `animasi-2d` scenes (the fallback when a screen has no
 * directed scene) and of the cover of such videos: the built-in flat illustrations
 * (`gambar-*`, src/remotion/Illustration.tsx). A name finds its picture exactly, or a
 * built-in whose name appears as whole words in it ("kolam ikan lele" → lele); otherwise
 * none — the scene shows the word instead, never a wrong picture.
 */

export const normalizeName = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export class PictureLibrary {
  private readonly byName = new Map<string, string>();
  /** Names longest first (for the whole-word match). */
  private readonly longestFirst: string[];

  constructor() {
    for (const [key, names] of Object.entries(ILLUSTRATIONS)) {
      this.byName.set(key, key);
      for (const name of names) this.byName.set(normalizeName(name), key);
    }
    this.longestFirst = [...this.byName.keys()]
      .filter((name) => !name.startsWith('gambar'))
      .toSorted((a, b) => b.length - a.length);
  }

  /** The picture for a name, or null. */
  find(value: string | undefined): string | null {
    if (!value?.trim()) return null;
    if (this.byName.has(value.trim())) return this.byName.get(value.trim()) ?? null;
    const name = normalizeName(value).replace(/^gambar /, '');
    const exact = this.byName.get(name);
    if (exact) return exact;
    const padded = ` ${name} `;
    const near = this.longestFirst.find((known) => padded.includes(` ${known} `));
    return near ? (this.byName.get(near) ?? null) : null;
  }

  /** One name per picture (for the Creator prompt). */
  names(): string[] {
    const best = new Map<string, string>();
    for (const [name, key] of this.byName) {
      if (name.startsWith('gambar')) continue;
      const current = best.get(key);
      if (!current || name.length < current.length) best.set(key, name);
    }
    return [...best.values()].toSorted();
  }
}

/** The closing screen shows what it asks for (share, comment; otherwise a heart). */
function ctaPicture(text: string): string {
  const value = ` ${normalizeName(text)}`;
  if (/ (bagikan|share|kirim ke)/.test(value)) return 'gambar-bagikan';
  if (/ (komentar|comment|tulis)/.test(value)) return 'gambar-komentar';
  return 'gambar-hati';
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
  rakit: 7,
};
const MIN_ITEMS: Partial<Record<SmSceneVisual['scene'], number>> = {
  banding: 2,
  langkah: 2,
  grafik: 2,
  'daftar-ikon': 2,
  'sebab-akibat': 2,
};

/**
 * A renderable visual for one screen: pictures resolved to library keys (missing ones
 * left out — the scene shows a word or a number instead), scenes lacking their data
 * (items, number) fall back to a single picture.
 */
export function resolveVisual(
  segment: SmVideoSegment,
  library: PictureLibrary,
  cta = false,
): SmSceneVisual {
  const source = segment.visual;
  const icon =
    library.find(source?.icon) ??
    (cta ? ctaPicture(`${segment.heading} ${segment.text} ${segment.narration}`) : null);
  let scene = source?.scene ?? 'ikon';
  // A `rakit` scene needs a known layout and as many elements as the layout takes.
  const layout = scene === 'rakit' && source?.layout ? SM_COMPOSE_LAYOUT_INFO[source.layout] : null;
  if (scene === 'rakit' && !layout) scene = 'ikon';
  const limit = layout ? layout.max : MAX_ITEMS[scene];
  const items = (source?.items ?? []).slice(0, limit).map((item) => {
    const picture = library.find(item.icon) ?? library.find(item.label);
    return {
      label: item.label,
      ...(item.value === undefined ? {} : { value: item.value }),
      ...(item.note ? { note: item.note } : {}),
      ...(picture ? { icon: picture } : {}),
    };
  });
  if (layout && items.length < layout.min) scene = 'ikon';
  if (items.length < (MIN_ITEMS[scene] ?? 0)) scene = 'ikon';
  if (scene === 'grafik' && items.some((item) => item.value === undefined)) scene = 'daftar-ikon';
  if (scene === 'angka' && !source?.number?.trim()) scene = 'ikon';
  return {
    scene,
    ...(icon ? { icon } : {}),
    ...(source?.number ? { number: source.number } : {}),
    items: scene === 'ikon' || scene === 'angka' || scene === 'kutipan' ? [] : items,
    ...(scene === 'rakit' && source?.layout
      ? {
          layout: source.layout,
          ...(source.connector ? { connector: source.connector } : {}),
          ...(source.operators?.length ? { operators: source.operators } : {}),
        }
      : {}),
  };
}
