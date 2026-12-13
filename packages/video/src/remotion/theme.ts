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

/**
 * The theme's motif scattered faintly over the background, drifting slowly upward
 * (deterministic layout; 8 rows cover the screen plus a 60 s drift).
 */
export const MOTIF_TILES = Array.from({ length: 32 }, (_, index) => {
  const seed = Math.sin(index * 12.9898) * 43_758.5453;
  const rand = (n: number) => {
    const value = Math.sin(seed + n * 78.233) * 10_000;
    return value - Math.floor(value);
  };
  const col = index % 4;
  const row = Math.floor(index / 4);
  return {
    x: col * 290 - 60 + rand(1) * 120,
    y: row * 360 - 120 + rand(2) * 140,
    size: 150 + rand(3) * 110,
    rotate: (rand(4) - 0.5) * 50,
    opacity: 0.07 + rand(5) * 0.05,
  };
});
