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

const onScreen = (max: number, label: string) =>
  z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`);

export const smVideoSegmentSchema = z.object({
  /** Short label above the text (a point's title); optional. */
  heading: z.string().trim().max(60, 'Judul poin maksimal 60 karakter').default(''),
  /** On-screen text. */
  text: onScreen(160, 'Teks layar'),
  /** What the voice says on this screen (may be longer than the text). */
  narration: onScreen(600, 'Narasi'),
});
export type SmVideoSegment = z.infer<typeof smVideoSegmentSchema>;

export const smVideoRecipeSchema = z.object({
  template: z.enum(SM_TEMPLATES),
  /** First screen: stops the scroll. */
  hook: smVideoSegmentSchema,
  /** The body: points / list items / the quote's explanation. */
  points: z.array(smVideoSegmentSchema).min(1, 'Minimal 1 poin').max(6, 'Maksimal 6 poin'),
  /** Last screen: the call to action. */
  cta: smVideoSegmentSchema,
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
