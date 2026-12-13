import { z } from 'zod';

/**
 * Sistem → Pustaka Ilustrasi: pictures of the `animasi-2d` videos drawn by the AI
 * Illustrator (flat style, SVG 200×200), reused by every campaign. Built-in pictures live
 * in the code (packages/video); their first frame is shown, read-only.
 */

export const SM_ILLUSTRATION_STATUSES = ['ready', 'queued', 'drawing', 'failed'] as const;
export type SmIllustrationStatus = (typeof SM_ILLUSTRATION_STATUSES)[number];
export const SM_ILLUSTRATION_STATUS_LABELS: Record<SmIllustrationStatus, string> = {
  ready: 'Siap',
  queued: 'Antre digambar',
  drawing: 'Sedang digambar',
  failed: 'Gagal',
};

export const smIllustrationSchema = z.object({
  id: z.string(),
  /** Main name (what the scripts ask for). */
  name: z.string(),
  /** Other names it answers to (Indonesian + English). */
  keywords: z.array(z.string()),
  /** Sanitized SVG, or null while (re)drawing for the first time. */
  svg: z.string().nullable(),
  status: z.enum(SM_ILLUSTRATION_STATUSES),
  /** The owner's note for the next drawing ("Gambar ulang"). */
  note: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SmIllustrationDto = z.infer<typeof smIllustrationSchema>;

export const smIllustrationListResponseSchema = z.object({
  items: z.array(smIllustrationSchema),
  /** Built-in pictures (drawn in the video code; not editable). */
  builtIn: z.array(
    z.object({ key: z.string(), names: z.array(z.string()), svg: z.string().nullable() }),
  ),
});
export type SmIllustrationListResponse = z.infer<typeof smIllustrationListResponseSchema>;

const name = z.string().trim().min(1, 'Nama wajib diisi').max(40, 'Nama maksimal 40 karakter');

export const updateSmIllustrationRequestSchema = z.object({
  name,
  keywords: z.array(name).max(12, 'Maksimal 12 nama lain'),
});
export type UpdateSmIllustrationRequest = z.input<typeof updateSmIllustrationRequestSchema>;

export const redrawSmIllustrationRequestSchema = z.object({
  note: z.string().trim().max(500, 'Catatan maksimal 500 karakter').optional(),
});
export type RedrawSmIllustrationRequest = z.input<typeof redrawSmIllustrationRequestSchema>;
