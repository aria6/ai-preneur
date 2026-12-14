import { useContext, type CSSProperties, type ReactNode } from 'react';
import { cancelRender, useCurrentFrame, useVideoConfig } from 'remotion';

import { Picture } from '../Picture';
import {
  CheckContext,
  FONT,
  fitSize,
  pictureName,
  PictureNamesContext,
  usePalette,
} from '../theme';
import { pop } from './anim';
import { C } from './colors';

/**
 * Screen title in the title area (y 240–540): an optional step chip ("1 · BIOFLOK") and
 * the title, dropping in at frame `at`.
 */
export function Heading({ step, title, at = 4 }: { step?: string; title: string; at?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = usePalette();
  const s = pop(frame, at, fps);
  return (
    <div
      data-benda="judul"
      style={{
        position: 'absolute',
        top: 250,
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
        transform: `translateY(${(1 - s) * -60}px)`,
        opacity: Math.min(1, s),
        fontFamily: FONT,
      }}
    >
      {step && (
        <div
          style={{
            background: palette.accent,
            color: palette.from,
            fontWeight: 800,
            fontSize: 34,
            padding: '8px 28px',
            borderRadius: 999,
            letterSpacing: 2,
          }}
        >
          {step}
        </div>
      )}
      <div
        style={{
          fontSize: fitSize(title, 66, 46),
          fontWeight: 800,
          color: palette.text,
          textAlign: 'center',
          lineHeight: 1.15,
          padding: '0 70px',
        }}
      >
        {title}
      </div>
    </div>
  );
}

/**
 * Rounded white card (HTML), dark text. `tempel`: a sticker meant to sit on another object
 * (e.g. a warning on a pond) — the overlap check lets it.
 */
export function Card({
  style,
  children,
  tempel = false,
}: {
  style?: CSSProperties;
  children: ReactNode;
  tempel?: boolean;
}) {
  return (
    <div
      {...(tempel ? { 'data-tempel': 'kartu' } : { 'data-benda': 'kartu' })}
      style={{
        background: C.white,
        color: C.ink,
        borderRadius: 40,
        boxShadow: '0 18px 40px rgba(14,42,59,0.18)',
        fontFamily: FONT,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** Pill label inside an SVG, centered on (x, y), scaled by `s` (0→1 to pop it in). */
export function Tag({
  x,
  y,
  text,
  color,
  s = 1,
  size = 32,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
  s?: number;
  size?: number;
}) {
  const w = text.length * size * 0.62 + size * 1.3;
  return (
    <g transform={`translate(${x} ${y}) scale(${Math.max(0.001, s)})`}>
      <rect
        x={-w / 2}
        y={-size * 0.95}
        width={w}
        height={size * 1.75}
        rx={size * 0.88}
        fill={color}
      />
      <text
        textAnchor="middle"
        y={size * 0.28}
        fontSize={size}
        fontWeight={800}
        fill={C.white}
        fontFamily={FONT}
      >
        {text}
      </text>
    </g>
  );
}

/** Green round check mark (SVG drawn, no font glyph). */
export function CheckBadge({ size = 70, color = C.nitrate }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <circle cx={50} cy={50} r={48} fill={color} />
      <path
        d="M28 52 L44 67 L73 35"
        stroke={C.white}
        strokeWidth={11}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Red round cross (SVG drawn). */
export function CrossBadge({ size = 70, color = C.ammonia }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <circle cx={50} cy={50} r={48} fill={color} />
      <path
        d="M33 33 L67 67 M67 33 L33 67"
        stroke={C.white}
        strokeWidth={11}
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface ListItem {
  /** Frame the card flies in (usually `at('word', …)`). */
  at: number;
  icon: ReactNode;
  title: string;
  sub?: string;
  color?: string;
}

/** Cards flying in one by one from the right, each ticked a moment later. */
export function ItemList({
  items,
  top = 560,
  gap = 230,
}: {
  items: ListItem[];
  top?: number;
  gap?: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <>
      {items.map((item, index) => {
        const s = pop(frame, item.at - 4, fps, 13);
        return (
          <div
            key={index}
            style={{
              position: 'absolute',
              top: top + index * gap,
              left: 80,
              width: 920,
              transform: `translateX(${(1 - s) * 1000}px) rotate(${(1 - s) * 8}deg)`,
            }}
          >
            <Card style={{ display: 'flex', alignItems: 'center', gap: 30, padding: '24px 36px' }}>
              {item.icon}
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    fontSize: 50,
                    fontWeight: 800,
                    color: item.color ?? C.waterDeep,
                    lineHeight: 1.1,
                  }}
                >
                  {item.title}
                </div>
                {item.sub && (
                  <div style={{ fontSize: 34, fontWeight: 600, color: C.ink, marginTop: 6 }}>
                    {item.sub}
                  </div>
                )}
              </div>
              <div style={{ transform: `scale(${pop(frame, item.at + 8, fps, 8)})` }}>
                <CheckBadge />
              </div>
            </Card>
          </div>
        );
      })}
    </>
  );
}

/**
 * A picture from the Pustaka Ilustrasi by name (e.g. "ikan nila", "selada"), as HTML
 * centered on (x, y), on a soft round plate so pictures from different sets look like one
 * family (`alas={false}` when it sits inside your own drawing). Use it for things the kit
 * has no component for; keep it ≥ 220 px.
 */
export function Gambar({
  nama,
  x,
  y,
  size = 300,
  s = 1,
  alas = true,
}: {
  nama: string;
  x: number;
  y: number;
  size?: number;
  alas?: boolean;
  /** Scale (0→1 to pop it in). */
  s?: number;
}) {
  const names = useContext(PictureNamesContext);
  const checking = useContext(CheckContext);
  const key = names[pictureName(nama)];
  if (checking && !key)
    cancelRender(
      new Error(
        `Gambar "${nama}" tidak ada di Pustaka Ilustrasi — pakai nama dari daftar pustaka, atau gambar sendiri dengan SVG.`,
      ),
    );
  return (
    <div
      data-benda={`gambar ${nama}`}
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        transform: `scale(${Math.max(0.001, s)})`,
      }}
    >
      {alas && (
        <div
          style={{
            position: 'absolute',
            inset: -size * 0.06,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.55)',
            boxShadow: '0 14px 30px rgba(14,42,59,0.12)',
          }}
        />
      )}
      <div style={{ position: 'absolute', inset: alas ? size * 0.08 : 0 }}>
        <Picture name={key ?? nama} size={alas ? size * 0.84 : size} fallback={nama} />
      </div>
    </div>
  );
}
