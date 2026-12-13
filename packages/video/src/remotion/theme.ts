import type { SmPaletteColors } from '@ai-preneur/shared';
import { createContext, useContext } from 'react';

export const FONT = 'Poppins, sans-serif';

/** The campaign's colors for every component of the reel. */
export const PaletteContext = createContext<SmPaletteColors>({
  label: 'Ungu malam',
  from: '#1e1b4b',
  to: '#4c1d95',
  accent: '#facc15',
  accent2: '#38bdf8',
  text: '#ffffff',
  soft: 'rgba(255,255,255,0.78)',
  card: 'rgba(255,255,255,0.10)',
});

export function usePalette(): SmPaletteColors {
  return useContext(PaletteContext);
}

/** Font size that keeps long text on screen. */
export function fitSize(text: string, base: number, min: number): number {
  const length = text.length;
  if (length <= 40) return base;
  return Math.max(min, Math.round(base * Math.sqrt(40 / length)));
}

/** SVG data URIs of the emoji pictures of this video (key → URI). */
export const PicturesContext = createContext<Record<string, string>>({});

export function usePictures(): Record<string, string> {
  return useContext(PicturesContext);
}

/** Picture names a directed scene asks for (normalized name → library key). */
export const PictureNamesContext = createContext<Record<string, string>>({});

/** Same as `normalizeName` on the server (catalog.ts). */
export const pictureName = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
