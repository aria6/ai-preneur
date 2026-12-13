import type { SmPaletteColors } from '@ai-preneur/shared';

import { extractJson, OutputError } from '../../../core/ai/json-output.js';
import { sanitizeSvg } from './sm-illustrator.js';

/**
 * Desainer Tema: 3 video themes for a campaign — a dark gradient palette with accents and
 * a background motif (flat SVG, drawn in white, shown faintly). Colors are checked for
 * contrast here (text stays readable), never trusted as given.
 */

export interface SmDesignerInput {
  projectTitle: string;
  language: string;
  /** From the approved strategy. */
  summary: string;
  audience: string;
  pillars: string[];
  /** The owner's direction ("segar, alami"), or null. */
  direction: string | null;
  /** Names of themes made before (avoid repeating them). */
  existing: string[];
}

export interface SmDesignedTheme {
  name: string;
  description: string;
  colors: SmPaletteColors;
  motif: string | null;
}

export const SM_DESIGNER_SHAPE =
  '{ "themes": [{ "name": "", "description": "", "from": "#rrggbb", "to": "#rrggbb", "accent": "#rrggbb", "accent2": "#rrggbb", "motif": "<svg viewBox=\\"0 0 200 200\\">…</svg>" }] }';

export function smDesignerPrompt(input: SmDesignerInput): string {
  return `Kamu adalah Desainer Tema di platform AI Preneur. Rancang TEPAT 3 tema visual berbeda untuk video Instagram Reels (motion graphic 9:16, ilustrasi flat, teks putih besar) sebuah campaign.

<campaign>
Project: ${input.projectTitle}
Bahasa konten: ${input.language}
Ringkasan strategi: ${input.summary}
Audiens: ${input.audience}
Pilar konten: ${input.pillars.join('; ') || '-'}
</campaign>
${input.direction ? `\nArahan owner (WAJIB diikuti): ${input.direction}\n` : ''}${input.existing.length ? `\nTema yang sudah ada (jangan diulang): ${input.existing.join(', ')}\n` : ''}
Aturan tiap tema:
- name: 1–3 kata bahasa Indonesia yang menggambarkan suasananya (mis. "Kebun Pagi", "Laut Dalam").
- description: 1 kalimat singkat kenapa cocok untuk campaign ini.
- from & to: dua warna latar gradasi yang GELAP (teks putih harus jelas terbaca), senada dengan topik; jangan hitam polos.
- accent: warna sorotan terang dan kontras di atas latar (angka, kata yang sedang diucapkan, tombol); accent2: warna pendamping yang berbeda jelas dari accent (grafik, sisi B perbandingan).
- motif: ornamen latar SVG sederhana yang mewakili topik (mis. daun, gelembung air, ombak, gandum, roda gigi, garis grafik), viewBox "0 0 200 200", 1–6 bentuk, SEMUA fill/stroke "#ffffff", tanpa teks. Akan ditampilkan sangat samar dan berulang di latar, jadi bentuknya harus bersih dan mudah dikenali.
- Elemen SVG yang boleh: g, path, circle, ellipse, rect, polygon, polyline, line; atribut: d, cx, cy, r, rx, ry, x, y, width, height, points, x1, y1, x2, y2, fill, stroke, stroke-width, stroke-linecap, stroke-linejoin, opacity, transform.
- Ketiga tema harus jelas berbeda suasananya (mis. satu segar, satu hangat, satu tegas).

Balas HANYA dengan satu objek JSON (tanpa teks lain, tanpa markdown):
${SM_DESIGNER_SHAPE}`;
}

// ---- Colors ------------------------------------------------------------------------------

type Rgb = [number, number, number];

const parseHex = (value: unknown): Rgb | null => {
  if (typeof value !== 'string') return null;
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(value.trim());
  if (!match) return null;
  const hex =
    match[1]!.length === 3
      ? match[1]!
          .split('')
          .map((c) => c + c)
          .join('')
      : match[1]!;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
};

const toHex = (rgb: Rgb) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance. */
function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const WHITE: Rgb = [255, 255, 255];
const mix = (color: Rgb, target: Rgb, amount: number): Rgb =>
  color.map((c, i) => c + (target[i]! - c) * amount) as Rgb;

/** Darkens a background until white text reaches `ratio` (WCAG AA: 4.5). */
function darkenFor(color: Rgb, ratio: number): Rgb {
  let result = color;
  for (let step = 0; step < 40 && contrast(result, WHITE) < ratio; step++)
    result = mix(result, [0, 0, 0], 0.08);
  return result;
}

/** Lightens an accent until it stands out from both background colors. */
function lightenFor(color: Rgb, backgrounds: Rgb[], ratio: number): Rgb {
  let result = color;
  for (let step = 0; step < 40 && backgrounds.some((bg) => contrast(result, bg) < ratio); step++)
    result = mix(result, WHITE, 0.08);
  return result;
}

/** Readable palette from the AI's colors (white text ≥ 4.5:1, accents ≥ 3:1). */
export function fixPalette(
  name: string,
  raw: { from: unknown; to: unknown; accent: unknown; accent2: unknown },
): SmPaletteColors | null {
  const from = parseHex(raw.from);
  const to = parseHex(raw.to);
  const accent = parseHex(raw.accent);
  const accent2 = parseHex(raw.accent2);
  if (!from || !to || !accent || !accent2) return null;
  const bgFrom = darkenFor(from, 4.5);
  const bgTo = darkenFor(to, 4.5);
  return {
    label: name,
    from: toHex(bgFrom),
    to: toHex(bgTo),
    accent: toHex(lightenFor(accent, [bgFrom, bgTo], 3)),
    accent2: toHex(lightenFor(accent2, [bgFrom, bgTo], 3)),
    text: '#ffffff',
    soft: 'rgba(255,255,255,0.8)',
    card: 'rgba(255,255,255,0.11)',
  };
}

/** The motif in white only (it is shown faintly; its colors would not show anyway). */
export function whiteMotif(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const svg = sanitizeSvg(raw, 1);
  if (!svg) return null;
  return svg.replace(/(fill|stroke)="(?!none")[^"]*"/g, '$1="#ffffff"');
}

// ---- Parsing -----------------------------------------------------------------------------

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function parseSmDesigner(raw: string): SmDesignedTheme[] {
  const value = extractJson(raw) as { themes?: unknown };
  if (!Array.isArray(value.themes)) throw new OutputError('themes tidak ada.');
  const themes: SmDesignedTheme[] = [];
  for (const item of value.themes as Record<string, unknown>[]) {
    const name = text(item?.name, 60);
    if (!name) continue;
    const colors = fixPalette(name, {
      from: item.from,
      to: item.to,
      accent: item.accent,
      accent2: item.accent2,
    });
    if (!colors) continue;
    themes.push({
      name,
      description: text(item.description, 300),
      colors,
      motif: whiteMotif(item.motif),
    });
  }
  if (themes.length === 0) throw new OutputError('Tidak ada tema yang bisa dipakai.');
  return themes.slice(0, 3);
}
