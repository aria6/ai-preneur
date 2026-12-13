import { z } from 'zod';

/**
 * Video recipe ("resep video"): what the Creator writes for one content piece and the
 * motion-graphic templates render (packages/video). Every segment is one screen with its
 * on-screen text and its narration; the narration's length sets the screen's duration.
 */

// ---- Templates ------------------------------------------------------------------------

/** Video styles (motion graphic templates). The AI picks one per content piece. */
export const SM_TEMPLATES = ['poin', 'daftar', 'kutipan'] as const;
export type SmTemplate = (typeof SM_TEMPLATES)[number];
export const SM_TEMPLATE_INFO: Record<SmTemplate, { label: string; description: string }> = {
  poin: {
    label: 'Edukasi poin-poin',
    description: 'Hook, lalu 3–5 poin penjelasan bergantian di layar, ditutup ajakan (CTA).',
  },
  daftar: {
    label: 'Hook + daftar',
    description: 'Hook kuat, lalu daftar bernomor (mis. "5 kesalahan …"), ditutup CTA.',
  },
  kutipan: {
    label: 'Kutipan',
    description: 'Satu kalimat/kutipan kuat dengan teks besar, cocok untuk konten pendek.',
  },
};

export const SM_VIDEO = { width: 1080, height: 1920, fps: 30 } as const;

// ---- Visual style, palette, music --------------------------------------------------------

/**
 * Visual style (independent of the template, which is the screen order): `teks` = kinetic
 * text on a gradient, `animasi-2d` = 2D motion graphics (icons/illustrations, animated
 * scenes, per-word captions). The Creator picks one per content; the owner can change it.
 */
export const SM_VISUAL_STYLES = ['teks', 'animasi-2d'] as const;
export type SmVisualStyle = (typeof SM_VISUAL_STYLES)[number];
export const SM_VISUAL_STYLE_INFO: Record<SmVisualStyle, { label: string; description: string }> = {
  teks: {
    label: 'Teks',
    description: 'Teks besar bergerak di atas latar gradasi. Cocok untuk kutipan dan motivasi.',
  },
  'animasi-2d': {
    label: 'Animasi 2D',
    description:
      'Ikon dan ilustrasi bergerak sesuai narasi, dengan teks per kata. Cocok untuk edukasi.',
  },
};

/** Scene types of `animasi-2d` (what the content area of one screen shows). */
export const SM_SCENES = [
  'ikon',
  'banding',
  'langkah',
  'angka',
  'grafik',
  'daftar-ikon',
  'sebab-akibat',
  'kutipan',
  /** Assembled by the Creator from a layout and elements (Perancang Adegan). */
  'rakit',
] as const;
export type SmScene = (typeof SM_SCENES)[number];
export const SM_SCENE_INFO: Record<SmScene, string> = {
  ikon: 'Ikon besar',
  banding: 'Perbandingan',
  langkah: 'Alur/langkah',
  angka: 'Angka',
  grafik: 'Grafik batang',
  'daftar-ikon': 'Daftar berikon',
  'sebab-akibat': 'Sebab → akibat',
  kutipan: 'Kutipan',
  rakit: 'Rakitan AI',
};

/**
 * Layouts of a `rakit` scene. The renderer places the elements (the AI never gives
 * coordinates), so they never overlap or leave the safe area.
 */
export const SM_COMPOSE_LAYOUTS = [
  'baris',
  'kolom',
  'grid',
  'siklus',
  'alur',
  'pusat',
  'rumus',
  'sebelum-sesudah',
  'timeline',
] as const;
export type SmComposeLayout = (typeof SM_COMPOSE_LAYOUTS)[number];
export const SM_COMPOSE_LAYOUT_INFO: Record<
  SmComposeLayout,
  { label: string; min: number; max: number }
> = {
  baris: { label: 'Baris', min: 2, max: 4 },
  kolom: { label: 'Kolom', min: 2, max: 5 },
  grid: { label: 'Grid', min: 3, max: 6 },
  siklus: { label: 'Siklus', min: 3, max: 6 },
  alur: { label: 'Alur', min: 2, max: 6 },
  pusat: { label: 'Pusat + cabang', min: 3, max: 7 },
  rumus: { label: 'Rumus', min: 2, max: 4 },
  'sebelum-sesudah': { label: 'Sebelum → sesudah', min: 2, max: 2 },
  timeline: { label: 'Timeline', min: 2, max: 5 },
};
export const SM_COMPOSE_CONNECTORS = ['panah', 'garis', 'tanpa'] as const;
export const SM_COMPOSE_OPERATORS = ['+', '-', '×', '=', '→'] as const;

/**
 * Moving motif behind a video (drawn under every screen): bubbles for water topics, falling
 * leaves for farming, light specks for mindset, dots & lines for business/tech, soft clouds
 * for anything else; `polos` = the gradient alone.
 */
export const SM_BACKDROPS = ['gelembung', 'daun', 'cahaya', 'titik', 'awan', 'polos'] as const;
export type SmBackdrop = (typeof SM_BACKDROPS)[number];
export const SM_BACKDROP_INFO: Record<SmBackdrop, { label: string; hint: string }> = {
  gelembung: { label: 'Gelembung', hint: 'Air, perikanan, akuaponik' },
  daun: { label: 'Daun melayang', hint: 'Pertanian, tanaman, alami' },
  cahaya: { label: 'Partikel cahaya', hint: 'Motivasi, mindset' },
  titik: { label: 'Titik & garis', hint: 'Bisnis, teknologi, keuangan' },
  awan: { label: 'Awan lembut', hint: 'Umum, edukasi' },
  polos: { label: 'Polos', hint: 'Gradasi saja' },
};

/** Color palettes of a campaign's videos (the last three are light). */
export const SM_PALETTES = ['ungu', 'laut', 'hutan', 'pagi', 'kebun', 'krem'] as const;
export type SmPalette = (typeof SM_PALETTES)[number];
export interface SmPaletteColors {
  label: string;
  /** Background gradient. */
  from: string;
  to: string;
  /** Highlights (numbers, active caption word, arrows). */
  accent: string;
  /** Second accent (charts, comparison side B). */
  accent2: string;
  text: string;
  soft: string;
  card: string;
  /** Light background with dark text (pastel themes). */
  light?: boolean;
  /** The motif this theme suggests (the campaign may choose another). */
  backdrop?: SmBackdrop;
}

const LIGHT_TEXT = {
  text: '#0e2a3b',
  soft: 'rgba(14,42,59,0.75)',
  card: 'rgba(255,255,255,0.7)',
  light: true,
} as const;

export const SM_PALETTE_COLORS: Record<SmPalette, SmPaletteColors> = {
  ungu: {
    label: 'Ungu malam',
    from: '#1e1b4b',
    to: '#4c1d95',
    accent: '#facc15',
    accent2: '#38bdf8',
    text: '#ffffff',
    soft: 'rgba(255,255,255,0.78)',
    card: 'rgba(255,255,255,0.10)',
    backdrop: 'cahaya',
  },
  laut: {
    label: 'Biru laut',
    from: '#082f49',
    to: '#0e7490',
    accent: '#fde047',
    accent2: '#fb923c',
    text: '#ffffff',
    soft: 'rgba(255,255,255,0.8)',
    card: 'rgba(255,255,255,0.11)',
    backdrop: 'gelembung',
  },
  hutan: {
    label: 'Hijau hutan',
    from: '#052e16',
    to: '#166534',
    accent: '#fcd34d',
    accent2: '#7dd3fc',
    text: '#ffffff',
    soft: 'rgba(255,255,255,0.8)',
    card: 'rgba(255,255,255,0.11)',
    backdrop: 'daun',
  },
  pagi: {
    label: 'Pagi cerah (terang)',
    from: '#e6fbff',
    to: '#b9f0e6',
    accent: '#0e7490',
    accent2: '#e0631a',
    ...LIGHT_TEXT,
    backdrop: 'gelembung',
  },
  kebun: {
    label: 'Kebun segar (terang)',
    from: '#f3fbe9',
    to: '#c9ecc0',
    accent: '#15803d',
    accent2: '#c2410c',
    ...LIGHT_TEXT,
    backdrop: 'daun',
  },
  krem: {
    label: 'Krem hangat (terang)',
    from: '#fff8ec',
    to: '#fde1c3',
    accent: '#b45309',
    accent2: '#1d4ed8',
    ...LIGHT_TEXT,
    backdrop: 'awan',
  },
};

/** Backsound mood (generated music). The Creator picks one per content. */
export const SM_MUSIC_MOODS = ['santai', 'semangat', 'serius'] as const;
export type SmMusicMood = (typeof SM_MUSIC_MOODS)[number];
export const SM_MUSIC_MOOD_LABELS: Record<SmMusicMood, string> = {
  santai: 'Santai',
  semangat: 'Semangat',
  serius: 'Serius',
};

const onScreen = (max: number, label: string) =>
  z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`);

/**
 * A picture: what it shows in a few words ("kambing", "water pump") or an exact name from
 * the video asset catalog (packages/video). The renderer picks the closest picture.
 */
export const smAssetKeySchema = z.string().trim().min(1).max(40, 'Gambar maksimal 40 karakter');

/** What one `animasi-2d` screen shows besides its text (ignored by the `teks` style). */
export const smSceneVisualSchema = z.object({
  scene: z.enum(SM_SCENES),
  /** Main picture (ikon, angka, kutipan); optional elsewhere. */
  icon: smAssetKeySchema.optional(),
  /** The figure of an `angka` scene, e.g. "70%", "3x", "Rp50 rb". */
  number: z.string().trim().max(16, 'Angka maksimal 16 karakter').optional(),
  /**
   * Sides / steps / list rows / bars (2 for banding and sebab-akibat, up to 4 otherwise;
   * a `rakit` scene takes up to 7, as its layout allows).
   */
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40, 'Label maksimal 40 karakter'),
        icon: smAssetKeySchema.optional(),
        /** Bar height of a `grafik` scene; a big number on a `rakit` element. */
        value: z.number().min(0).max(1_000_000_000).optional(),
        /** Small note on a `rakit` element ("Minggu 1", "Sebelum"). */
        note: z.string().trim().max(30, 'Catatan maksimal 30 karakter').optional(),
      }),
    )
    .max(7, 'Maksimal 7 item')
    .default([]),
  /** `rakit`: how the elements are placed. */
  layout: z.enum(SM_COMPOSE_LAYOUTS).optional(),
  /** `rakit`: how elements are joined (default from the layout). */
  connector: z.enum(SM_COMPOSE_CONNECTORS).optional(),
  /** `rakit` + `rumus`: the signs between the elements (default "+" … "="). */
  operators: z.array(z.enum(SM_COMPOSE_OPERATORS)).max(6).optional(),
});
export type SmSceneVisual = z.infer<typeof smSceneVisualSchema>;

/** Sound effects a directed scene can trigger (mixed into the sound bed). */
export const SM_SCENE_SOUNDS = ['pop', 'whoosh', 'ding', 'bubble'] as const;
export type SmSceneSound = (typeof SM_SCENE_SOUNDS)[number];

/**
 * An `animasi-2d` screen drawn by the Sutradara Adegan: React/Remotion code written for this
 * screen (from its scene plan), checked before it is rendered. `pending` = (re)write asked
 * (owner's note in `note`); `fallback` = the code failed its checks, the template scene is
 * shown instead (`error` says why).
 */
export const smDirectedSceneSchema = z.object({
  status: z.enum(['pending', 'ok', 'fallback']),
  code: z.string().max(40_000).default(''),
  /** Sounds tied to spoken words: `word` (start of the word), its `occurrence` (0 = first). */
  sounds: z
    .array(
      z.object({
        word: z.string().trim().max(40),
        sound: z.enum(SM_SCENE_SOUNDS),
        occurrence: z.number().int().min(0).max(9).default(0),
        /** Seconds after the word starts (may be negative). */
        offset: z.number().min(-2).max(10).default(0),
      }),
    )
    .max(12)
    .default([]),
  /** Extra seconds the screen stays after the narration (room for the scene's payoff). */
  hold: z.number().min(0).max(3).default(0),
  /** Counts the writes of this screen (1 = first). */
  version: z.number().int().min(0).default(0),
  note: z.string().trim().max(600).optional(),
  error: z.string().max(2000).optional(),
});
export type SmDirectedScene = z.infer<typeof smDirectedSceneSchema>;

export const smVideoSegmentSchema = z.object({
  /** Short label above the text (a point's title); optional. */
  heading: z.string().trim().max(60, 'Judul poin maksimal 60 karakter').default(''),
  /** On-screen text. */
  text: onScreen(160, 'Teks layar'),
  /** What the voice says on this screen (may be longer than the text). */
  narration: onScreen(600, 'Narasi'),
  /** `animasi-2d` only; missing → a picture is chosen from the text. */
  visual: smSceneVisualSchema.optional(),
  /**
   * `animasi-2d`: what happens on screen, in plain language, tied to the spoken words —
   * the brief the Sutradara Adegan draws from (the owner reviews and edits this, not code).
   */
  plan: z.string().trim().max(700, 'Rencana adegan maksimal 700 karakter').optional(),
  scene: smDirectedSceneSchema.optional(),
});
export type SmVideoSegment = z.infer<typeof smVideoSegmentSchema>;

export const smVideoRecipeSchema = z.object({
  template: z.enum(SM_TEMPLATES),
  /** Older recipes have none: `teks`. */
  visualStyle: z.enum(SM_VISUAL_STYLES).default('teks'),
  /** Backsound mood; null = no backsound for this content. */
  musicMood: z.enum(SM_MUSIC_MOODS).nullable().default(null),
  /** First screen: stops the scroll. */
  hook: smVideoSegmentSchema,
  /** The body: points / list items / the quote's explanation. */
  points: z.array(smVideoSegmentSchema).min(1, 'Minimal 1 poin').max(6, 'Maksimal 6 poin'),
  /** Last screen: the call to action. */
  cta: smVideoSegmentSchema,
  /** Big title of the cover (thumbnail); empty = the hook's text. */
  coverTitle: z.string().trim().max(60, 'Judul cover maksimal 60 karakter').default(''),
  caption: z.string().trim().max(2_200, 'Caption maksimal 2.200 karakter'),
  hashtags: z
    .array(
      z
        .string()
        .trim()
        .regex(/^#?[\p{L}\p{N}_]{1,60}$/u, 'Hashtag tidak valid'),
    )
    .max(15, 'Maksimal 15 hashtag'),
});
export type SmVideoRecipe = z.infer<typeof smVideoRecipeSchema>;

// ---- Narration voice (Edge TTS) --------------------------------------------------------

export const SM_DEFAULT_VOICES: Record<string, string> = {
  id: 'id-ID-ArdiNeural',
  en: 'en-US-AndrewNeural',
};

export const smVoiceSettingsSchema = z.object({
  /** Edge TTS voice short name, e.g. id-ID-GadisNeural. */
  voice: z
    .string()
    .trim()
    .regex(
      /^[a-z]{2,3}-[A-Za-z0-9]{2,8}(-[A-Za-z0-9]+)?-[A-Za-z0-9]+Neural$/,
      'Kode suara tidak valid',
    ),
  /** Speaking rate change in percent. */
  rate: z.number().int().min(-50).max(50),
  /** Pitch change in Hz. */
  pitch: z.number().int().min(-20).max(20),
});
export type SmVoiceSettings = z.infer<typeof smVoiceSettingsSchema>;

export const smVoiceSchema = z.object({
  shortName: z.string(),
  locale: z.string(),
  gender: z.string(),
  /** Speaks several languages (with an accent outside its own locale). */
  multilingual: z.boolean(),
});
export type SmVoiceDto = z.infer<typeof smVoiceSchema>;

export const smVoiceListResponseSchema = z.object({ items: z.array(smVoiceSchema) });
export type SmVoiceListResponse = z.infer<typeof smVoiceListResponseSchema>;

// ---- Campaign video look (palette, backsound) ------------------------------------------

/** A built-in palette key or an AI theme (`tema:<id>`). */
export const SM_THEME_PREFIX = 'tema:';
export const smThemeRefSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      (SM_PALETTES as readonly string[]).includes(value) ||
      /^tema:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
    'Tema tidak dikenal',
  );

/**
 * A campaign theme made by the AI Designer: a color palette fitting the campaign.
 * Built-in themes are SM_PALETTE_COLORS.
 */
export const smThemeSchema = z.object({
  id: z.string(),
  /** `tema:<id>` — the value of a campaign's `theme`. */
  ref: z.string(),
  name: z.string(),
  description: z.string(),
  colors: z.object({
    label: z.string(),
    from: z.string(),
    to: z.string(),
    accent: z.string(),
    accent2: z.string(),
    text: z.string(),
    soft: z.string(),
    card: z.string(),
    light: z.boolean().optional(),
    backdrop: z.enum(SM_BACKDROPS).optional(),
  }),
  /** Made for this campaign (listed first). */
  forThisCampaign: z.boolean(),
  createdAt: z.string(),
});
export type SmThemeDto = z.infer<typeof smThemeSchema>;

export const smThemeRequestSchema = z.object({
  /** The owner's direction ("segar, alami"); empty = from the campaign alone. */
  direction: z.string().trim().max(300, 'Arahan maksimal 300 karakter').optional(),
});
export type SmThemeRequest = z.input<typeof smThemeRequestSchema>;

export const smVideoSettingsSchema = z.object({
  theme: smThemeRefSchema,
  /** Background motif; null = the one the theme suggests. */
  backdrop: z.enum(SM_BACKDROPS).nullable().optional(),
  /** Backsound + sound effects on the campaign's videos. */
  music: z.boolean(),
});
export type SmVideoSettings = z.infer<typeof smVideoSettingsSchema>;

/** A screen whose scene still has to be written by the Sutradara Adegan. */
export function needsDirection(segment: SmVideoSegment): boolean {
  return Boolean(segment.plan?.trim()) && (!segment.scene || segment.scene.status === 'pending');
}

/** The screens of a recipe in video order (hook, points, CTA). */
export function recipeScreens(recipe: SmVideoRecipe): SmVideoSegment[] {
  return [recipe.hook, ...recipe.points, recipe.cta];
}
