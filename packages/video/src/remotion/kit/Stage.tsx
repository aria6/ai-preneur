import { Children, createContext, useContext, type ReactNode } from 'react';

import { FONT, fitSize } from '../theme';
import { C } from './colors';

/**
 * Panggung: the scene area (x 60–1020, y 560–1400) split into fixed slots so the main
 * objects of a screen never run into each other, the title or the captions. Each child
 * goes into the next slot; inside a slot, place things relative to the slot (0,0 = its
 * top-left; `useSlot()` gives its size) and keep them within it.
 */

const STAGE = { left: 60, top: 560, width: 960, height: 840 };
const GAP = 40;

export const SUSUNAN = ['1', '2', '3', 'atas-bawah', '1+2', '2+1', '2x2'] as const;
export type Susunan = (typeof SUSUNAN)[number];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Slots of a layout, in stage pixels. */
function slotsOf(susunan: Susunan): Box[] {
  const { width: W, height: H } = STAGE;
  const half = (W - GAP) / 2;
  const third = (W - 2 * GAP) / 3;
  const row = (H - GAP) / 2;
  switch (susunan) {
    case '2':
      return [
        { x: 0, y: 0, w: half, h: H },
        { x: half + GAP, y: 0, w: half, h: H },
      ];
    case '3':
      return [0, 1, 2].map((i) => ({ x: i * (third + GAP), y: 0, w: third, h: H }));
    case 'atas-bawah':
      return [
        { x: 0, y: 0, w: W, h: row },
        { x: 0, y: row + GAP, w: W, h: row },
      ];
    case '1+2':
      return [
        { x: 0, y: 0, w: W, h: row },
        { x: 0, y: row + GAP, w: half, h: row },
        { x: half + GAP, y: row + GAP, w: half, h: row },
      ];
    case '2+1':
      return [
        { x: 0, y: 0, w: half, h: row },
        { x: half + GAP, y: 0, w: half, h: row },
        { x: 0, y: row + GAP, w: W, h: row },
      ];
    case '2x2':
      return [0, 1, 2, 3].map((i) => ({
        x: (i % 2) * (half + GAP),
        y: Math.floor(i / 2) * (row + GAP),
        w: half,
        h: row,
      }));
    default:
      return [{ x: 0, y: 0, w: W, h: H }];
  }
}

const SlotContext = createContext<{ w: number; h: number }>({
  w: STAGE.width,
  h: STAGE.height,
});

/** Size of the slot you are in (width, height in pixels). */
export function useSlot(): { w: number; h: number } {
  return useContext(SlotContext);
}

/**
 * Slot sizes (w×h): "1" 960×840 · "2" two 460×840 side by side · "3" three 293×840 ·
 * "atas-bawah" two 960×400 · "1+2" 960×400 on top, two 460×400 under · "2+1" two 460×400 on
 * top, 960×400 under · "2x2" four 460×400.
 */
export function Panggung({ susunan = '1', children }: { susunan?: Susunan; children: ReactNode }) {
  const slots = slotsOf(susunan);
  const items = Children.toArray(children).slice(0, slots.length);
  return (
    <div
      style={{
        position: 'absolute',
        left: STAGE.left,
        top: STAGE.top,
        width: STAGE.width,
        height: STAGE.height,
      }}
    >
      {items.map((child, index) => {
        const box = slots[index]!;
        return (
          <div
            key={index}
            data-slot={index + 1}
            style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h }}
          >
            <SlotContext.Provider value={{ w: box.w, h: box.h }}>{child}</SlotContext.Provider>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Speech (`bicara`) or thought (`pikir`) bubble with a short text, sized to its slot
 * width by default. The tail points down-left, down or down-right to who is talking.
 * Give it its own slot (or the top of one): it must not cover other objects.
 */
export function Gelembung({
  teks,
  jenis = 'bicara',
  ekor = 'bawah',
  lebar,
  s = 1,
}: {
  teks: string;
  jenis?: 'bicara' | 'pikir';
  ekor?: 'bawah-kiri' | 'bawah' | 'bawah-kanan';
  /** Width in px (default: 80% of the slot, max 760). */
  lebar?: number;
  /** Scale (0→1 to pop it in). */
  s?: number;
}) {
  const slot = useSlot();
  const width = lebar ?? Math.min(760, slot.w * 0.8);
  const size = fitSize(teks, 64, 34);
  const tailX = ekor === 'bawah-kiri' ? 0.22 : ekor === 'bawah-kanan' ? 0.78 : 0.5;
  return (
    <div
      data-benda={`gelembung ${jenis}`}
      style={{
        position: 'absolute',
        left: (slot.w - width) / 2,
        top: 0,
        width,
        transform: `scale(${Math.max(0.001, s)})`,
        transformOrigin: `${tailX * 100}% 100%`,
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          background: C.white,
          color: C.ink,
          borderRadius: jenis === 'pikir' ? 999 : 40,
          padding: '28px 40px',
          fontSize: size,
          fontWeight: 800,
          textAlign: 'center',
          lineHeight: 1.15,
          boxShadow: '0 14px 34px rgba(14,42,59,0.18)',
        }}
      >
        {teks}
      </div>
      {jenis === 'bicara' ? (
        <svg
          width={60}
          height={44}
          style={{ position: 'absolute', left: width * tailX - 30, top: '100%', marginTop: -2 }}
        >
          <path d="M8 0 L52 0 L18 42 Z" fill={C.white} />
        </svg>
      ) : (
        <svg
          width={70}
          height={70}
          style={{ position: 'absolute', left: width * tailX - 35, top: '100%' }}
        >
          <circle cx={30} cy={18} r={14} fill={C.white} />
          <circle cx={46} cy={50} r={9} fill={C.white} />
        </svg>
      )}
    </div>
  );
}
