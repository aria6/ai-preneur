import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

import { FONT } from '../theme';
import { clamp, pop } from './anim';
import { C } from './colors';

/**
 * Social-media call-to-action pieces in the kit's style (no pasted icons): save, share,
 * like, comment, follow — each with its own little animation, and <Ajakan> to line them up
 * at the end of a video.
 */

const SAVE = '#F2A33A';
const SHARE = '#3B82F6';
const LIKE = '#F2545B';
const COMMENT = '#22B07D';

/** Bookmark that fills with color (`isi` 0→1) when "saved". */
export function SimpanIcon({ size = 120, isi = 1 }: { size?: number; isi?: number }) {
  const fill = Math.min(1, Math.max(0, isi));
  return (
    <svg data-benda="ikon simpan" width={size} height={size} viewBox="0 0 100 100">
      <defs>
        <clipPath id="simpan-clip">
          <path d="M28 14 h44 a6 6 0 0 1 6 6 v66 l-28 -16 l-28 16 v-66 a6 6 0 0 1 6 -6 z" />
        </clipPath>
      </defs>
      <path
        d="M28 14 h44 a6 6 0 0 1 6 6 v66 l-28 -16 l-28 16 v-66 a6 6 0 0 1 6 -6 z"
        fill="#FDEBD0"
      />
      <rect
        x={20}
        y={88 - 76 * fill}
        width={60}
        height={80}
        fill={SAVE}
        clipPath="url(#simpan-clip)"
      />
      <path
        d="M28 14 h44 a6 6 0 0 1 6 6 v66 l-28 -16 l-28 16 v-66 a6 6 0 0 1 6 -6 z"
        fill="none"
        stroke={SAVE}
        strokeWidth={5}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Paper plane; `terbang` 0→1 flies it up and away with a dotted trail. */
export function BagikanIcon({ size = 120, terbang = 0 }: { size?: number; terbang?: number }) {
  const t = Math.min(1, Math.max(0, terbang));
  const x = 60 * t;
  const y = -50 * t;
  return (
    <svg
      data-benda="ikon bagikan"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      overflow="visible"
    >
      {t > 0 && (
        <path
          d={`M22 74 Q ${30 + x * 0.4} ${70 + y * 0.2} ${40 + x} ${52 + y}`}
          fill="none"
          stroke={SHARE}
          strokeWidth={3}
          strokeDasharray="2 7"
          strokeLinecap="round"
          opacity={0.6 * (1 - t * 0.5)}
        />
      )}
      <g transform={`translate(${x} ${y}) rotate(${-8 * t} 50 50)`} opacity={1 - t * 0.6}>
        <path d="M14 50 L86 18 L64 84 L48 60 Z" fill={SHARE} />
        <path d="M48 60 L86 18 L40 54 Z" fill="#93C5FD" />
        <path d="M48 60 L54 76 L64 84 Z" fill="#1D4ED8" />
      </g>
    </svg>
  );
}

/** Heart; `denyut` (0→1→0) makes it beat. */
export function SukaIcon({ size = 120, denyut = 0 }: { size?: number; denyut?: number }) {
  const s = 1 + 0.18 * denyut;
  return (
    <svg data-benda="ikon suka" width={size} height={size} viewBox="0 0 100 100">
      <path
        transform={`translate(50 54) scale(${s}) translate(-50 -54)`}
        d="M50 84 C 18 62 10 44 18 30 C 26 16 44 18 50 32 C 56 18 74 16 82 30 C 90 44 82 62 50 84 Z"
        fill={LIKE}
      />
      <ellipse cx={33} cy={36} rx={7} ry={5} fill="#ffffff" opacity={0.45} />
    </svg>
  );
}

/** Chat bubble with three dots that bounce in turn. */
export function KomentarIcon({ size = 120 }: { size?: number }) {
  const frame = useCurrentFrame();
  return (
    <svg data-benda="ikon komentar" width={size} height={size} viewBox="0 0 100 100">
      <path
        d="M16 24 a10 10 0 0 1 10 -10 h48 a10 10 0 0 1 10 10 v36 a10 10 0 0 1 -10 10 h-30 l-16 14 v-14 h-2 a10 10 0 0 1 -10 -10 z"
        fill={COMMENT}
      />
      {[34, 50, 66].map((cx, i) => (
        <circle
          key={cx}
          cx={cx}
          cy={42 - Math.max(0, Math.sin((frame - i * 5) / 5)) * 5}
          r={5}
          fill="#ffffff"
        />
      ))}
    </svg>
  );
}

/** "+ Ikuti" pill button. */
export function IkutiButton({ label = 'Ikuti', scale = 1 }: { label?: string; scale?: number }) {
  return (
    <div
      data-benda="tombol ikuti"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 12,
        padding: '18px 40px',
        borderRadius: 999,
        background: SHARE,
        color: C.white,
        fontFamily: FONT,
        fontSize: 46,
        fontWeight: 800,
        transform: `scale(${Math.max(0.001, scale)})`,
        boxShadow: '0 12px 28px rgba(29,78,216,0.3)',
      }}
    >
      <svg width={40} height={40} viewBox="0 0 40 40">
        <path d="M20 6 V34 M6 20 H34" stroke={C.white} strokeWidth={7} strokeLinecap="round" />
      </svg>
      {label}
    </div>
  );
}

export interface AjakanItem {
  jenis: 'simpan' | 'bagikan' | 'suka' | 'komentar' | 'ikuti';
  /** Frame the button appears (usually `at('simpan', …)`); its icon acts a moment later. */
  at: number;
  /** Text under the button (default: Simpan, Bagikan, Suka, Komentar, Ikuti). */
  label?: string;
}

const LABELS: Record<AjakanItem['jenis'], string> = {
  simpan: 'Simpan',
  bagikan: 'Bagikan',
  suka: 'Suka',
  komentar: 'Komentar',
  ikuti: 'Ikuti',
};

/**
 * Call-to-action row: round white buttons (save, share, like, comment, follow) popping in
 * one by one at their words, each icon doing its move (bookmark fills, plane flies off,
 * heart beats). Centered across the screen with its top at `top` (default 1080, so it sits
 * in the lower part of the stage); put the scene's picture above it.
 */
export function Ajakan({ items, top = 1080 }: { items: AjakanItem[]; top?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const size = items.length > 3 ? 150 : 180;
  return (
    <div
      style={{
        position: 'absolute',
        top,
        left: 0,
        width: 1080,
        display: 'flex',
        justifyContent: 'center',
        gap: items.length > 3 ? 36 : 60,
        fontFamily: FONT,
      }}
    >
      {items.map((item, index) => {
        const s = pop(frame, item.at - 4, fps, 11);
        const act = interpolate(frame, [item.at + 8, item.at + 26], [0, 1], clamp);
        const beat = interpolate(
          frame,
          [item.at + 8, item.at + 14, item.at + 22],
          [0, 1, 0],
          clamp,
        );
        const icon = size * 0.62;
        return (
          <div
            key={index}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
              transform: `scale(${s})`,
              opacity: Math.min(1, s * 1.5),
            }}
          >
            {item.jenis === 'ikuti' ? (
              <div style={{ height: size, display: 'flex', alignItems: 'center' }}>
                <IkutiButton scale={1 + 0.08 * beat} />
              </div>
            ) : (
              <div
                data-benda={`tombol ${item.jenis}`}
                style={{
                  width: size,
                  height: size,
                  borderRadius: '50%',
                  background: C.white,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 14px 30px rgba(14,42,59,0.16)',
                  transform: `scale(${1 + 0.06 * beat})`,
                }}
              >
                {item.jenis === 'simpan' && <SimpanIcon size={icon} isi={act} />}
                {item.jenis === 'bagikan' && (
                  // Flies off, then a new plane is there again.
                  <BagikanIcon size={icon} terbang={act < 1 ? act : 0} />
                )}
                {item.jenis === 'suka' && <SukaIcon size={icon} denyut={beat} />}
                {item.jenis === 'komentar' && <KomentarIcon size={icon} />}
              </div>
            )}
            {item.jenis !== 'ikuti' && (
              <div
                style={{
                  fontSize: 38,
                  fontWeight: 800,
                  color: C.ink,
                  background: 'rgba(255,255,255,0.85)',
                  padding: '4px 20px',
                  borderRadius: 999,
                }}
              >
                {item.label ?? LABELS[item.jenis]}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
