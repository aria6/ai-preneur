import type { SmPaletteColors, SmSceneVisual } from '@ai-preneur/shared';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

import type { ReelSegment, ReelWord } from '../types';
import { ComposeScene } from './Compose';
import { Camera, FocusProvider, KeywordStamp, useFocus, useKeyword } from './Motion';
import { Picture } from './Picture';
import { fitSize, usePalette } from './theme';

/**
 * The `animasi-2d` style: one animated scene per screen (pictures appear on the word that
 * names them), the screen's text as a title, and per-word captions at the bottom.
 * Layout (1080×1920): label/progress ≤ 200, title 230–540, scene 560–1390, captions 1440+.
 * Every symbol is SVG (the server has no emoji/symbol fonts).
 */

const AREA = { top: 560, bottom: 1390 };
/** Seconds the number of an `angka` scene counts up (keep in sync with render.ts). */
const COUNT_SEC = 1.2;

function usePop(at: number, bouncy = true): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({
    frame: frame - at,
    fps,
    config: bouncy ? { damping: 11, stiffness: 150, mass: 0.8 } : { damping: 200 },
  });
}

/** Idle motion, so nothing on screen looks frozen. */
function useFloat(speed = 1, amount = 10): number {
  const frame = useCurrentFrame();
  return Math.sin((frame / 30) * speed * Math.PI) * amount;
}

function Pop({
  at,
  children,
  style,
  item = 0,
}: {
  at: number;
  children: ReactNode;
  style?: CSSProperties;
  /** 1-based scene item (dims/lifts with the beat's highlight); 0 = not an item. */
  item?: number;
}) {
  const progress = usePop(at);
  const focus = useFocus(item);
  const lit = item > 0 ? focus : { opacity: 1, scale: 1 };
  return (
    <div
      style={{
        ...style,
        opacity: Math.min(1, progress * 1.5) * lit.opacity,
        transform: `${style?.transform ?? ''} scale(${progress * lit.scale})`,
      }}
    >
      {children}
    </div>
  );
}

function Label({
  children,
  size = 48,
  color,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
}) {
  const palette = usePalette();
  return (
    <div
      style={{
        color: color ?? palette.text,
        fontSize: size,
        fontWeight: 700,
        lineHeight: 1.2,
        textAlign: 'center',
      }}
    >
      {children}
    </div>
  );
}

/** Arrow drawn from a to b (SVG, draws itself in). */
function Arrow({
  at,
  length,
  vertical = true,
}: {
  at: number;
  length: number;
  vertical?: boolean;
}) {
  const palette = usePalette();
  const progress = usePop(at, false);
  const line = length - 34;
  const width = vertical ? 60 : length;
  const height = vertical ? length : 60;
  const path = vertical ? `M30 4 V${line}` : `M4 30 H${line}`;
  const head = vertical
    ? `M10 ${line - 8} L30 ${length - 4} L50 ${line - 8}`
    : `M${line - 8} 10 L${length - 4} 30 L${line - 8} 50`;
  return (
    <svg width={width} height={height}>
      <path
        d={path}
        stroke={palette.accent}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={line}
        strokeDashoffset={line * (1 - progress)}
        fill="none"
      />
      <path
        d={head}
        stroke={palette.accent}
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity={progress > 0.85 ? 1 : 0}
      />
    </svg>
  );
}

// ---- Scenes ------------------------------------------------------------------------------

type SceneProps = {
  visual: SmSceneVisual;
  cues: number[];
  height: number;
  /** The screen's key word (shown when there is no picture). */
  word: string;
};

function IconScene({ visual, cues, height, word }: SceneProps) {
  const palette = usePalette();
  const float = useFloat(0.6, 14);
  const frame = useCurrentFrame();
  const size = Math.min(560, height - 60);
  const glow = 1 + Math.sin(frame / 14) * 0.05;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div
        style={{
          position: 'absolute',
          width: size * 1.05,
          height: size * 1.05,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${palette.accent}44, transparent 68%)`,
          transform: `scale(${glow})`,
        }}
      />
      <svg width="1080" height={height} style={{ position: 'absolute' }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const angle = (frame / 60 + i / 5) * Math.PI * 2;
          const radius = size * 0.58;
          return (
            <circle
              key={i}
              cx={540 + Math.cos(angle) * radius}
              cy={height / 2 + Math.sin(angle) * radius * 0.8}
              r={i % 2 ? 10 : 16}
              fill={i % 2 ? palette.accent2 : palette.accent}
              opacity={interpolate(frame - (cues[0] ?? 0), [0, 15], [0, 0.85], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              })}
            />
          );
        })}
      </svg>
      <Pop at={cues[0] ?? 0} style={{ transform: `translateY(${float}px)` }}>
        <Picture name={visual.icon} size={size} fallback={word} />
      </Pop>
    </AbsoluteFill>
  );
}

function CompareScene({ visual, cues, height }: SceneProps) {
  const palette = usePalette();
  const sides = visual.items.slice(0, 2);
  const vs = usePop(cues[2] ?? cues[1] ?? 0);
  return (
    <AbsoluteFill
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 70 }}
    >
      {sides.map((item, index) => (
        <Pop key={index} at={cues[index + 1] ?? 0} item={index + 1}>
          <div
            style={{
              width: 420,
              height: Math.min(680, height - 60),
              borderRadius: 48,
              background: palette.card,
              border: `5px solid ${index === 0 ? palette.accent2 : palette.accent}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 36,
              padding: 30,
            }}
          >
            <Picture name={item.icon} size={260} fallback={item.label} />
            <Label size={fitSize(item.label, 54, 38)}>{item.label}</Label>
          </div>
        </Pop>
      ))}
      <svg
        width="150"
        height="150"
        viewBox="0 0 150 150"
        style={{ position: 'absolute', left: 465, top: height / 2 - 75, transform: `scale(${vs})` }}
      >
        <circle cx="75" cy="75" r="68" fill={palette.accent} />
        <text
          x="75"
          y="94"
          textAnchor="middle"
          fontSize="54"
          fontWeight="800"
          fill={palette.from}
          fontFamily="Poppins, sans-serif"
        >
          VS
        </text>
      </svg>
    </AbsoluteFill>
  );
}

function StepsScene({ visual, cues, height }: SceneProps) {
  const palette = usePalette();
  const steps = visual.items;
  const row = Math.min(230, (height - (steps.length - 1) * 50) / steps.length);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      {steps.map((item, index) => (
        <div key={index} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {index > 0 && <Arrow at={cues[index + 1] ?? 0} length={50} />}
          <Pop at={cues[index + 1] ?? 0} item={index + 1}>
            <div
              style={{
                width: 860,
                height: row,
                display: 'flex',
                alignItems: 'center',
                gap: 34,
                padding: '0 40px',
                borderRadius: 36,
                background: palette.card,
              }}
            >
              <svg width="84" height="84" viewBox="0 0 84 84">
                <circle cx="42" cy="42" r="40" fill={palette.accent} />
                <text
                  x="42"
                  y="58"
                  textAnchor="middle"
                  fontSize="44"
                  fontWeight="800"
                  fill={palette.from}
                  fontFamily="Poppins, sans-serif"
                >
                  {index + 1}
                </text>
              </svg>
              {item.icon && <Picture name={item.icon} size={Math.min(150, row - 30)} />}
              <div style={{ flex: 1 }}>
                <Label size={fitSize(item.label, 52, 38)}>
                  <span style={{ display: 'block', textAlign: 'left' }}>{item.label}</span>
                </Label>
              </div>
            </div>
          </Pop>
        </div>
      ))}
    </AbsoluteFill>
  );
}

/** "70%" → { prefix: '', value: 70, decimals: 0, suffix: '%' }. */
function parseFigure(raw: string) {
  const match = /^(.*?)(\d+(?:[.,]\d+)?)(.*)$/.exec(raw.trim());
  if (!match) return null;
  const [, prefix = '', digits = '0', suffix = ''] = match;
  const comma = digits.includes(',');
  const value = Number(digits.replace(',', '.'));
  const decimals = digits.split(/[.,]/)[1]?.length ?? 0;
  return { prefix, value, decimals, suffix, comma };
}

function NumberScene({ visual, cues, height }: SceneProps) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const raw = visual.number ?? '';
  const figure = parseFigure(raw);
  const start = (cues[0] ?? 0) + 6;
  const progress = interpolate(frame, [start, start + COUNT_SEC * fps], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: (x) => 1 - (1 - x) ** 3,
  });
  let shown = raw;
  if (figure) {
    const current = (figure.value * progress).toFixed(figure.decimals);
    shown = `${figure.prefix}${figure.comma ? current.replace('.', ',') : current}${figure.suffix}`;
  }
  const percent = figure && raw.includes('%') ? Math.min(100, figure.value) / 100 : null;
  const ring = 300;
  const circumference = 2 * Math.PI * (ring / 2 - 18);
  const done = usePop(start + COUNT_SEC * fps);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 30 }}>
      {visual.icon && (
        <Pop at={cues[0] ?? 0}>
          <Picture name={visual.icon} size={Math.min(300, height * 0.34)} />
        </Pop>
      )}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {percent !== null && (
          <svg
            width={ring * 1.6}
            height={ring * 1.6}
            viewBox={`0 0 ${ring} ${ring}`}
            style={{ position: 'absolute' }}
          >
            <circle
              cx={ring / 2}
              cy={ring / 2}
              r={ring / 2 - 18}
              stroke={palette.card}
              strokeWidth="22"
              fill="none"
            />
            <circle
              cx={ring / 2}
              cy={ring / 2}
              r={ring / 2 - 18}
              stroke={palette.accent2}
              strokeWidth="22"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - percent * progress)}
              transform={`rotate(-90 ${ring / 2} ${ring / 2})`}
            />
          </svg>
        )}
        <div
          style={{
            fontSize: fitSize(raw, percent !== null ? 170 : 230, 110),
            fontWeight: 800,
            color: palette.accent,
            transform: `scale(${1 + done * 0.06 - Math.max(0, done - 1) * 0.06})`,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {shown}
        </div>
      </div>
    </AbsoluteFill>
  );
}

/** Short figure; while counting up it keeps the final value's precision. */
function compact(value: number, final: number): string {
  if (final >= 1_000_000_000) return `${+(value / 1_000_000_000).toFixed(1)} M`;
  if (final >= 1_000_000) return `${+(value / 1_000_000).toFixed(1)} jt`;
  if (final >= 1_000) return `${+(value / 1_000).toFixed(1)} rb`;
  return Number.isInteger(final) ? String(Math.round(value)) : value.toFixed(1);
}

function ChartScene({ visual, cues, height }: SceneProps) {
  const palette = usePalette();
  const bars = visual.items;
  const max = Math.max(1, ...bars.map((bar) => bar.value ?? 0));
  const chart = height - 260;
  const width = Math.min(180, 760 / bars.length - 40);
  return (
    <AbsoluteFill
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 50,
        paddingBottom: 40,
      }}
    >
      {bars.map((bar, index) => (
        <ChartBar
          key={index}
          item={index + 1}
          at={cues[index + 1] ?? 0}
          label={bar.label}
          value={bar.value ?? 0}
          height={Math.max(0.04, (bar.value ?? 0) / max) * chart}
          width={width}
          color={(bar.value ?? 0) === max ? palette.accent : palette.accent2}
          icon={bar.icon}
        />
      ))}
    </AbsoluteFill>
  );
}

function ChartBar(props: {
  item: number;
  at: number;
  label: string;
  value: number;
  height: number;
  width: number;
  color: string;
  icon?: string;
}) {
  const palette = usePalette();
  const grow = usePop(props.at, false);
  const focus = useFocus(props.item);
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
        width: props.width + 40,
        opacity: focus.opacity,
        transform: `scale(${focus.scale})`,
        transformOrigin: '50% 100%',
      }}
    >
      <div style={{ opacity: grow, fontSize: 44, fontWeight: 800, color: palette.text }}>
        {compact(props.value * Math.min(1, grow), props.value)}
      </div>
      <div
        style={{
          width: props.width,
          height: props.height * grow,
          borderRadius: '24px 24px 8px 8px',
          background: props.color,
        }}
      />
      {props.icon && <Picture name={props.icon} size={90} />}
      <Label size={fitSize(props.label, 36, 26)}>{props.label}</Label>
    </div>
  );
}

function ListScene({ visual, cues, height }: SceneProps) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const rows = visual.items;
  const row = Math.min(190, (height - (rows.length - 1) * 30) / rows.length);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 30 }}>
      {rows.map((item, index) => {
        const at = cues[index + 1] ?? 0;
        const slide = interpolate(frame, [at, at + 12], [-140, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const opacity = interpolate(frame, [at, at + 8], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <Lit key={index} item={index + 1}>
            <div
              style={{
                width: 880,
                height: row,
                display: 'flex',
                alignItems: 'center',
                gap: 34,
                padding: '0 36px',
                borderRadius: 32,
                background: palette.card,
                opacity,
                transform: `translateX(${slide}px)`,
                borderLeft: `12px solid ${palette.accent}`,
              }}
            >
              {item.icon && <Picture name={item.icon} size={Math.min(130, row - 36)} />}
              <div
                style={{
                  flex: 1,
                  fontSize: fitSize(item.label, 54, 38),
                  fontWeight: 700,
                  color: palette.text,
                  lineHeight: 1.2,
                }}
              >
                {item.label}
              </div>
            </div>
          </Lit>
        );
      })}
    </AbsoluteFill>
  );
}

/** Applies the beat's highlight to one scene item. */
function Lit({ item, children }: { item: number; children: ReactNode }) {
  const focus = useFocus(item);
  return (
    <div style={{ opacity: focus.opacity, transform: `scale(${focus.scale})` }}>{children}</div>
  );
}

function CauseScene({ visual, cues, height }: SceneProps) {
  const [cause, effect] = visual.items;
  const size = Math.min(250, (height - 260) / 2);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <Pop at={cues[1] ?? 0} item={1} style={{ display: 'flex', alignItems: 'center', gap: 36 }}>
        <Picture name={cause?.icon} size={size} fallback={cause?.label} />
        <div style={{ width: 420 }}>
          <Label size={fitSize(cause?.label ?? '', 52, 38)}>{cause?.label}</Label>
        </div>
      </Pop>
      <Arrow at={(cues[2] ?? 0) - 8} length={130} />
      <Pop at={cues[2] ?? 0} item={2} style={{ display: 'flex', alignItems: 'center', gap: 36 }}>
        <Picture name={effect?.icon} size={size} fallback={effect?.label} />
        <div style={{ width: 420 }}>
          <Label size={fitSize(effect?.label ?? '', 52, 38)}>{effect?.label}</Label>
        </div>
      </Pop>
    </AbsoluteFill>
  );
}

function QuoteScene({ visual, cues, text }: SceneProps & { text: string }) {
  const palette = usePalette();
  const enter = usePop(cues[0] ?? 0, false);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: '0 80px' }}>
      <div
        style={{
          position: 'relative',
          padding: '110px 64px 70px',
          borderRadius: 48,
          background: palette.card,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 60}px)`,
        }}
      >
        <svg
          width="150"
          height="120"
          viewBox="0 0 150 120"
          style={{ position: 'absolute', top: -40, left: 50 }}
        >
          <path d="M10 110 V70 Q10 20 60 10 V35 Q35 45 35 65 H60 V110 Z" fill={palette.accent} />
          <path
            d="M85 110 V70 Q85 20 135 10 V35 Q110 45 110 65 H135 V110 Z"
            fill={palette.accent}
          />
        </svg>
        <div
          style={{
            fontSize: fitSize(text, 70, 46),
            fontWeight: 700,
            color: palette.text,
            lineHeight: 1.3,
          }}
        >
          {text}
        </div>
      </div>
      {visual.icon && (
        <Pop at={(cues[0] ?? 0) + 12} style={{ marginTop: 50 }}>
          <Picture name={visual.icon} size={170} />
        </Pop>
      )}
    </AbsoluteFill>
  );
}

function CtaButton({ text }: { text: string }) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const enter = usePop(18);
  const pulse = 1 + Math.sin(frame / 6) * 0.04;
  return (
    <div
      style={{
        position: 'absolute',
        top: AREA.bottom - 170,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        transform: `scale(${enter * pulse})`,
      }}
    >
      <div
        style={{
          padding: '26px 64px',
          borderRadius: 999,
          background: palette.accent,
          color: palette.from,
          fontSize: fitSize(text, 48, 34),
          fontWeight: 800,
          maxWidth: 900,
          textAlign: 'center',
        }}
      >
        {text}
      </div>
    </div>
  );
}

// ---- Screen ------------------------------------------------------------------------------

export function Scene2D({
  segment,
  visual,
  index,
}: {
  segment: ReelSegment;
  visual: SmSceneVisual;
  /** Position of the screen in the video (varies the title look). */
  index: number;
}) {
  const palette = usePalette();
  const hook = segment.kind === 'hook';
  // The hook is already moving on its first frame: the feed shows frame 0.
  const title = usePop(hook ? -9 : -4, false);
  const isCta = segment.kind === 'cta';
  const quote = visual.scene === 'kutipan';
  const height = AREA.bottom - AREA.top - (isCta ? 190 : 0);
  // "5. Waktu dan tenaga" under a "Poin 5" chip: the number once is enough.
  const titleText = (quote ? segment.heading : segment.text).replace(/^\s*\d+\s*[.)]\s*/, '');
  // A counter only on numbered lists ("2/5" keeps people waiting for the rest); elsewhere
  // a point is part of the story, not "Poin 2".
  const chip =
    segment.kind === 'point'
      ? quote
        ? ''
        : segment.heading || (segment.total > 1 ? `${segment.number}/${segment.total}` : '')
      : hook
        ? segment.heading
        : '';
  // The hook's first pictures are already there on frame 0 (what the feed shows).
  const cues = hook ? segment.cues.map((cue, i) => (cue < 24 ? -10 + i * 2 : cue)) : segment.cues;
  const props = {
    visual,
    cues,
    height,
    word: segment.heading || segment.text,
  };
  const keyword = useKeyword(segment.beats, segment.durationInFrames);
  // Title looks take turns so screens don't all look alike.
  const look = hook ? 'besar' : (['tengah', 'blok', 'garis'] as const)[index % 3]!;
  const titleSize = fitSize(titleText, hook ? 92 : 72, 44);
  return (
    <AbsoluteFill>
      <Camera beats={segment.beats} duration={segment.durationInFrames}>
        <FocusProvider beats={segment.beats}>
          <div
            style={{
              position: 'absolute',
              top: 220,
              left: 80,
              right: 80,
              height: 320,
              display: 'flex',
              flexDirection: 'column',
              alignItems: look === 'garis' ? 'flex-start' : 'center',
              justifyContent: 'center',
              gap: 22,
              opacity: title * (1 - keyword.visible),
              transform: `translateY(${(1 - title) * 40 - keyword.visible * 30}px) scale(${1 - keyword.visible * 0.1})`,
            }}
          >
            {chip && (
              <div
                style={{
                  padding: '10px 30px',
                  borderRadius: 999,
                  background: palette.accent,
                  color: palette.from,
                  fontSize: 38,
                  fontWeight: 800,
                }}
              >
                {chip}
              </div>
            )}
            {titleText && (
              <div
                style={{
                  fontSize: titleSize,
                  fontWeight: 800,
                  lineHeight: 1.15,
                  color: look === 'blok' ? palette.from : palette.text,
                  textAlign: look === 'garis' ? 'left' : 'center',
                  ...(look === 'blok'
                    ? {
                        background: palette.accent,
                        padding: '14px 34px 18px',
                        borderRadius: 24,
                        transform: 'rotate(-1.5deg)',
                      }
                    : {}),
                  ...(look === 'garis'
                    ? { borderLeft: `14px solid ${palette.accent}`, paddingLeft: 34 }
                    : {}),
                  ...(hook ? { textShadow: '0 8px 0 rgba(0,0,0,0.25)' } : {}),
                }}
              >
                {titleText}
              </div>
            )}
          </div>
          <div style={{ position: 'absolute', top: AREA.top, left: 0, width: 1080, height }}>
            {visual.scene === 'ikon' && <IconScene {...props} />}
            {visual.scene === 'banding' && <CompareScene {...props} />}
            {visual.scene === 'langkah' && <StepsScene {...props} />}
            {visual.scene === 'angka' && <NumberScene {...props} />}
            {visual.scene === 'grafik' && <ChartScene {...props} />}
            {visual.scene === 'daftar-ikon' && <ListScene {...props} />}
            {visual.scene === 'sebab-akibat' && <CauseScene {...props} />}
            {visual.scene === 'kutipan' && <QuoteScene {...props} text={segment.text} />}
            {visual.scene === 'rakit' && <ComposeScene {...props} />}
          </div>
        </FocusProvider>
      </Camera>
      {keyword.word && (
        <KeywordStamp
          word={keyword.word}
          enter={keyword.enter}
          visible={keyword.visible}
          tilt={index % 2 ? 2.5 : -2.5}
        />
      )}
      {isCta && <CtaButton text={segment.heading || 'Ikuti untuk konten berikutnya'} />}
    </AbsoluteFill>
  );
}

const simple = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Per-word captions: a few words at a time, the spoken one highlighted. */
export function Captions({ words, keywords = [] }: { words: ReelWord[]; keywords?: string[] }) {
  const palette: SmPaletteColors = usePalette();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const marked = new Set(
    keywords.flatMap((keyword) => keyword.split(/\s+/).map(simple)).filter((key) => key.length > 1),
  );
  if (words.length === 0) return null;
  let current = -1;
  for (let i = 0; i < words.length; i++) if (words[i]!.from <= frame) current = i;
  if (current < 0) return null;
  // A sentence is split into even groups of at most 4 words (9 words → 3+3+3, not
  // 4+4+1), and a group never runs into the next sentence.
  let sentenceStart = 0;
  for (let i = 0; i < current; i++) if (words[i]!.breakAfter) sentenceStart = i + 1;
  let sentenceEnd = current;
  while (sentenceEnd < words.length - 1 && !words[sentenceEnd]!.breakAfter) sentenceEnd++;
  const length = sentenceEnd - sentenceStart + 1;
  const size = Math.ceil(length / Math.ceil(length / 4));
  const start = sentenceStart + Math.floor((current - sentenceStart) / size) * size;
  const chunk = words.slice(start, Math.min(sentenceEnd + 1, start + size));
  // Each new group pops in; the spoken word bounces up.
  const groupIn = spring({
    frame: frame - words[start]!.from,
    fps,
    config: { damping: 14, stiffness: 200 },
  });
  const wordIn = spring({
    frame: frame - words[current]!.from,
    fps,
    config: { damping: 10, stiffness: 260 },
  });
  return (
    <div
      style={{
        position: 'absolute',
        top: 1450,
        left: 70,
        right: 70,
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '4px 30px',
          padding: '22px 34px',
          borderRadius: 30,
          background: 'rgba(0,0,0,0.42)',
          transform: `scale(${0.9 + 0.1 * groupIn})`,
          opacity: Math.min(1, groupIn * 2),
        }}
      >
        {chunk.map((word, index) => {
          const active = start + index === current;
          const key = marked.has(simple(word.text));
          return (
            <span
              key={start + index}
              style={{
                fontSize: 64,
                fontWeight: 800,
                color: key ? palette.from : active ? palette.accent : palette.text,
                display: 'inline-block',
                transform: active
                  ? `scale(${1 + 0.07 * wordIn}) translateY(${-6 * wordIn}px)`
                  : undefined,
                ...(key ? { background: palette.accent, borderRadius: 14, padding: '0 12px' } : {}),
              }}
            >
              {word.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}
