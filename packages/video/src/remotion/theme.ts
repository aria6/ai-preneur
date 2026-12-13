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

/** Light (pastel) theme: dark text, light shapes. */
export function isLight(palette: SmPaletteColors): boolean {
  if (palette.light !== undefined) return palette.light;
  const hex = /^#([0-9a-f]{6})$/i.exec(palette.from)?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.6;
}

/** The scene check is running: layout problems and unknown pictures fail the render. */
export const CheckContext = createContext(false);
