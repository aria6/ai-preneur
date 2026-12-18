import { SM_BACKDROP_INFO, SM_BACKDROPS, type SmPaletteColors } from '@ai-preneur/shared';

import { extractJson, OutputError } from '../../../core/ai/json-output.js';

/**
 * Desainer Tema: 3 new video themes (dark gradient palette + accents) for a campaign, and
 * the best theme for it among the new and the existing ones, with a reason. Colors are
 * checked for contrast here (text stays readable), never trusted as given.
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
  /** Themes that exist already (built-in + earlier AI themes), as candidates. */
  existing: SmDesignerOption[];
}

/** An existing theme the Designer may pick (`code` is how the AI refers to it). */
export interface SmDesignerOption {
  code: string;
  name: string;
  colors: Pick<SmPaletteColors, 'from' | 'to' | 'accent' | 'accent2' | 'light' | 'backdrop'>;
}

/** The pick: a new theme (index 0–2) or an existing one (its code). */
export type SmDesignerPick = { reason: string } & (
  { kind: 'new'; index: number } | { kind: 'existing'; code: string }
);

export interface SmDesignedTheme {
  name: string;
  description: string;
  colors: SmPaletteColors;
}

export const SM_DESIGNER_SHAPE =
  '{ "themes": [{ "name": "", "description": "", "light": false, "from": "#rrggbb", "to": "#rrggbb", "accent": "#rrggbb", "accent2": "#rrggbb", "backdrop": "gelembung" }], "pick": { "theme": "BARU-1", "reason": "" } }';

export function smDesignerPrompt(input: SmDesignerInput): string {
  return `Kamu adalah Desainer Tema di platform AI Preneur. Rancang TEPAT 3 tema warna berbeda untuk video Instagram Reels (motion graphic 9:16, ilustrasi flat bergerak, teks besar) sebuah campaign.

<campaign>
Project: ${input.projectTitle}
Bahasa konten: ${input.language}
Ringkasan strategi: ${input.summary}
Audiens: ${input.audience}
Pilar konten: ${input.pillars.join('; ') || '-'}
</campaign>
${input.direction ? `\nArahan owner (WAJIB diikuti): ${input.direction}\n` : ''}
<tema_yang_ada>
${input.existing.map((option) => `${option.code}: ${option.name} (${option.colors.light ? 'terang' : 'gelap'}, latar ${option.colors.from}→${option.colors.to}, aksen ${option.colors.accent} & ${option.colors.accent2}${option.colors.backdrop ? `, motif ${option.colors.backdrop}` : ''})`).join('\n') || '(belum ada)'}
</tema_yang_ada>
Aturan tiap tema:
- name: 1–3 kata bahasa Indonesia yang menggambarkan suasananya (mis. "Kebun Pagi", "Laut Dalam").
- description: 1 kalimat singkat kenapa cocok untuk campaign ini.
- light: true = tema TERANG (latar pastel cerah, teks gelap — cocok untuk edukasi bergambar: ilustrasi air, tanaman, ikan terlihat jelas dan ramah); false = tema GELAP (teks putih — tegas, dramatis). Dari 3 tema, MINIMAL 1 terang dan 1 gelap.
- from & to: dua warna latar gradasi senada dengan topik. Tema gelap: keduanya GELAP (jangan hitam polos). Tema terang: keduanya pastel muda/cerah (jangan putih polos).
- accent: warna sorotan yang kontras di atas latar (angka, tombol, kata kunci) — tema gelap: terang; tema terang: tua/pekat. accent2: pendamping yang berbeda jelas dari accent (grafik, sisi B perbandingan).
- backdrop: motif bergerak di belakang video, sesuai niche: ${SM_BACKDROPS.map((name) => `"${name}" (${SM_BACKDROP_INFO[name].hint})`).join(', ')}.
- Ketiga tema harus jelas berbeda suasananya (mis. satu segar, satu hangat, satu tegas) dan tidak mengulang tema yang ada — bukan hanya namanya, tapi WARNANYA: tema dengan warna latar atau aksen yang mirip dengan <tema_yang_ada> akan ditolak sistem.

Lalu PILIH satu tema yang paling cocok untuk campaign ini (topik, audiens, suasana konten) dari 3 tema barumu ("BARU-1", "BARU-2", "BARU-3") ATAU dari <tema_yang_ada> (tulis kodenya, mis. "T2") bila memang lebih pas. Satu tema dipakai untuk semua video campaign supaya feed konsisten. pick.reason: 1 kalimat bahasa Indonesia, mudah dipahami owner, kenapa tema itu dipilih.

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

const DARK_TEXT: Rgb = [14, 42, 59];

/** Lightens a background until dark text reaches `ratio`. */
function lightenBgFor(color: Rgb, ratio: number): Rgb {
  let result = color;
  for (let step = 0; step < 40 && contrast(result, DARK_TEXT) < ratio; step++)
    result = mix(result, WHITE, 0.08);
  return result;
}

/** Darkens an accent until it stands out from both (light) background colors. */
function darkenAgainst(color: Rgb, backgrounds: Rgb[], ratio: number): Rgb {
  let result = color;
  for (let step = 0; step < 40 && backgrounds.some((bg) => contrast(result, bg) < ratio); step++)
    result = mix(result, [0, 0, 0], 0.08);
  return result;
}

/**
 * Readable palette from the AI's colors: dark themes get white text ≥ 4.5:1, light themes
 * dark text ≥ 4.5:1; accents ≥ 3:1 against the background either way.
 */
export function fixPalette(
  name: string,
  raw: {
    from: unknown;
    to: unknown;
    accent: unknown;
    accent2: unknown;
    light?: unknown;
    backdrop?: unknown;
  },
): SmPaletteColors | null {
  const from = parseHex(raw.from);
  const to = parseHex(raw.to);
  const accent = parseHex(raw.accent);
  const accent2 = parseHex(raw.accent2);
  if (!from || !to || !accent || !accent2) return null;
  const backdrop = SM_BACKDROPS.find((option) => option === raw.backdrop);
  if (raw.light === true) {
    const bgFrom = lightenBgFor(from, 7);
    const bgTo = lightenBgFor(to, 6);
    return {
      label: name,
      from: toHex(bgFrom),
      to: toHex(bgTo),
      accent: toHex(darkenAgainst(accent, [bgFrom, bgTo], 3)),
      accent2: toHex(darkenAgainst(accent2, [bgFrom, bgTo], 3)),
      text: toHex(DARK_TEXT),
      soft: 'rgba(14,42,59,0.75)',
      card: 'rgba(255,255,255,0.7)',
      light: true,
      ...(backdrop ? { backdrop } : {}),
    };
  }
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
    ...(backdrop ? { backdrop } : {}),
  };
}

// ---- Similarity --------------------------------------------------------------------------

type Lab = [number, number, number];

/** sRGB → CIELAB (D65), for perceptual color distance. */
function toLab(rgb: Rgb): Lab {
  const [r, g, b] = rgb.map(channel) as Rgb;
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 ΔE between two hex colors (≈2.3 is barely noticeable). */
function deltaE(a: string, b: string): number {
  const ra = parseHex(a);
  const rb = parseHex(b);
  if (!ra || !rb) return Infinity;
  const [la, lb] = [toLab(ra), toLab(rb)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

type ThemeColors = Pick<SmPaletteColors, 'from' | 'to' | 'accent' | 'accent2'>;

/** Background gradients this close look like the same theme in a feed. */
const SAME_BACKGROUND = 14;
/** A slightly different background still reads as the same theme with a close accent. */
const NEAR_BACKGROUND = 22;
const SAME_ACCENT = 22;

/** True when two themes would look alike (mainly the dark background, then the accent). */
export function themesLookAlike(a: ThemeColors, b: ThemeColors): boolean {
  const background = (deltaE(a.from, b.from) + deltaE(a.to, b.to)) / 2;
  if (background < SAME_BACKGROUND) return true;
  return background < NEAR_BACKGROUND && deltaE(a.accent, b.accent) < SAME_ACCENT;
}

/**
 * Splits new themes into the ones that look different from every existing theme (and
 * from each other) and the rejected ones, each with the existing option it resembles.
 */
export function splitDistinctThemes(
  themes: SmDesignedTheme[],
  existing: { code: string; colors: ThemeColors }[],
): {
  kept: { theme: SmDesignedTheme; index: number }[];
  rejected: { theme: SmDesignedTheme; index: number; like: string | null }[];
} {
  const kept: { theme: SmDesignedTheme; index: number }[] = [];
  const rejected: { theme: SmDesignedTheme; index: number; like: string | null }[] = [];
  themes.forEach((theme, index) => {
    const like = existing.find((option) => themesLookAlike(theme.colors, option.colors));
    const twin = kept.some((item) => themesLookAlike(theme.colors, item.theme.colors));
    if (like || twin) rejected.push({ theme, index, like: like?.code ?? null });
    else kept.push({ theme, index });
  });
  return { kept, rejected };
}

// ---- Parsing -----------------------------------------------------------------------------

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function parseSmDesigner(
  raw: string,
  existing: SmDesignerOption[],
): { themes: SmDesignedTheme[]; pick: SmDesignerPick | null } {
  const value = extractJson(raw) as { themes?: unknown; pick?: unknown };
  if (!Array.isArray(value.themes)) throw new OutputError('themes tidak ada.');
  const themes: SmDesignedTheme[] = [];
  /** BARU-n of the AI → index in `themes` (unusable themes are skipped). */
  const newIndex = new Map<number, number>();
  (value.themes as Record<string, unknown>[]).forEach((item, position) => {
    const name = text(item?.name, 60);
    if (!name || themes.length >= 3) return;
    const colors = fixPalette(name, {
      from: item.from,
      to: item.to,
      accent: item.accent,
      accent2: item.accent2,
      light: item.light,
      backdrop: item.backdrop,
    });
    if (!colors) return;
    newIndex.set(position + 1, themes.length);
    themes.push({ name, description: text(item.description, 300), colors });
  });
  if (themes.length === 0) throw new OutputError('Tidak ada tema yang bisa dipakai.');

  const pickRaw = (value.pick ?? {}) as { theme?: unknown; reason?: unknown };
  const code = text(pickRaw.theme, 20).toUpperCase();
  const reason = text(pickRaw.reason, 300);
  let pick: SmDesignerPick | null = null;
  const fresh = /^BARU-?(\d)$/.exec(code);
  if (fresh && newIndex.has(Number(fresh[1])))
    pick = { kind: 'new', index: newIndex.get(Number(fresh[1]))!, reason };
  else if (existing.some((option) => option.code === code))
    pick = { kind: 'existing', code, reason };
  // No usable pick: the first new theme.
  return { themes, pick: pick ?? { kind: 'new', index: 0, reason } };
}
