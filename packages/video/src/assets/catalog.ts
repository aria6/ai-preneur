import {
  SM_COMPOSE_LAYOUT_INFO,
  type SmSceneVisual,
  type SmVideoRecipe,
  type SmVideoSegment,
} from '@ai-preneur/shared';

import { ILLUSTRATIONS } from './illustration-list.js';

/**
 * The picture library of the `animasi-2d` style — one flat illustration style:
 * - `gambar-*`: built-in illustrations (src/remotion/Illustration.tsx);
 * - library pictures drawn by the AI Illustrator (database), passed in with the job.
 * A picture is used only when its name matches what the script asks for (no guessing
 * from the narration): a wrong picture is worse than none.
 */

/** An AI-drawn picture (sanitized SVG, viewBox 0 0 200 200). */
export interface LibraryPicture {
  key: string;
  /** Names it answers to (Indonesian + English). */
  names: string[];
  svg: string;
}

export const normalizeName = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export class PictureLibrary {
  private readonly byName = new Map<string, string>();
  private readonly svgs = new Map<string, string>();

  constructor(library: LibraryPicture[] = []) {
    for (const picture of library) {
      this.svgs.set(picture.key, picture.svg);
      for (const name of picture.names) this.byName.set(normalizeName(name), picture.key);
      this.byName.set(normalizeName(picture.key), picture.key);
    }
    // A built-in keeps a name both claim.
    for (const [key, names] of Object.entries(ILLUSTRATIONS)) {
      this.byName.set(key, key);
      for (const name of names) this.byName.set(normalizeName(name), key);
    }
  }

  /** The picture for a name, or null: exact name (also without a leading "gambar"). */
  find(value: string | undefined): string | null {
    if (!value?.trim()) return null;
    if (this.byName.has(value.trim())) return this.byName.get(value.trim()) ?? null;
    const name = normalizeName(value);
    return this.byName.get(name) ?? this.byName.get(name.replace(/^gambar /, '')) ?? null;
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

  /** SVG data URIs of the library pictures among `keys` (built-ins are drawn in React). */
  dataUris(keys: Iterable<string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const key of keys) {
      const svg = this.svgs.get(key);
      if (svg) result[key] = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    }
    return result;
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

/** Picture names a scene asks for with `<Gambar nama="…">` (literal names only). */
export function scenePictureNames(code: string): string[] {
  const names = new Set<string>();
  const patterns = [
    /<Gambar\b[^>]*?\bnama=(?:"([^"]+)"|'([^']+)'|\{\s*["'`]([^"'`$]+)["'`]\s*\})/g,
    // Names in data the scene maps over: { nama: 'buku', … }.
    /\bnama\s*:\s*(?:"([^"]+)"|'([^']+)'|`([^`$]+)`)/g,
  ];
  for (const pattern of patterns)
    for (const match of code.matchAll(pattern)) {
      const name = (match[1] ?? match[2] ?? match[3] ?? '').trim();
      if (name) names.add(name);
    }
  return [...names];
}

/** Pictures an `animasi-2d` recipe asks for that the library lacks (for the Illustrator). */
export function missingPictures(recipe: SmVideoRecipe, library: PictureLibrary): string[] {
  if (recipe.visualStyle !== 'animasi-2d') return [];
  const missing = new Map<string, string>();
  for (const segment of [recipe.hook, ...recipe.points, recipe.cta]) {
    const visual = segment.visual;
    const names = [
      ...(visual ? [visual.icon, ...visual.items.map((item) => item.icon)] : []),
      // Pictures a directed scene asks for by name.
      ...(segment.scene?.status === 'ok' ? scenePictureNames(segment.scene.code) : []),
    ];
    for (const name of names)
      if (name?.trim() && !library.find(name))
        missing.set(normalizeName(name), name.trim().toLowerCase());
  }
  return [...missing.values()];
}
