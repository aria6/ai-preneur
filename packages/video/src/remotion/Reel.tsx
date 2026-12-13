import { useEffect, useState } from 'react';
import {
  AbsoluteFill,
  Html5Audio,
  Series,
  continueRender,
  delayRender,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

import type { ReelProps, ReelSegment } from '../types';
import { Captions, Scene2D } from './Animated';
import { Backdrop } from './Backdrop';
import { DirectedScene } from './Directed';
import {
  CheckContext,
  FONT,
  fitSize,
  isLight,
  PaletteContext,
  PictureNamesContext,
  PicturesContext,
  usePalette,
} from './theme';
import { ScreenTransition, TRANSITIONS } from './Transition';

function useEnter(delay = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({ frame: frame - delay, fps, config: { damping: 200 } });
  return {
    opacity: progress,
    transform: `translateY(${interpolate(progress, [0, 1], [60, 0])}px)`,
  };
}

function Progress() {
  const PALETTE = usePalette();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div
      style={{
        position: 'absolute',
        top: 70,
        left: 80,
        right: 80,
        height: 10,
        borderRadius: 5,
        background: isLight(PALETTE) ? 'rgba(14,42,59,0.12)' : 'rgba(255,255,255,0.2)',
      }}
    >
      <div
        style={{
          width: `${(frame / Math.max(1, durationInFrames - 1)) * 100}%`,
          height: '100%',
          borderRadius: 5,
          background: PALETTE.accent,
        }}
      />
    </div>
  );
}

function Hook({ segment, template }: { segment: ReelSegment; template: ReelProps['template'] }) {
  const PALETTE = usePalette();
  const enter = useEnter();
  const quote = template === 'kutipan';
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: '0 90px' }}>
      <div style={enter}>
        {quote && (
          <div style={{ fontSize: 260, lineHeight: 0.8, color: PALETTE.accent, fontWeight: 800 }}>
            “
          </div>
        )}
        <div
          style={{
            fontSize: fitSize(segment.text, quote ? 92 : 110, 60),
            fontWeight: 800,
            lineHeight: 1.12,
            color: PALETTE.text,
          }}
        >
          {segment.text}
        </div>
        {segment.heading && (
          <div style={{ marginTop: 36, fontSize: 44, color: PALETTE.soft, fontWeight: 600 }}>
            {segment.heading}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
}

function Point({ segment, template }: { segment: ReelSegment; template: ReelProps['template'] }) {
  const PALETTE = usePalette();
  const head = useEnter();
  const body = useEnter(8);
  if (template === 'daftar') {
    return (
      <AbsoluteFill style={{ justifyContent: 'center', padding: '0 90px' }}>
        <div
          style={{ ...head, fontSize: 300, fontWeight: 800, color: PALETTE.accent, lineHeight: 1 }}
        >
          {segment.number}
        </div>
        {segment.heading && (
          <div
            style={{
              ...head,
              fontSize: 76,
              fontWeight: 800,
              color: PALETTE.text,
              lineHeight: 1.15,
            }}
          >
            {segment.heading}
          </div>
        )}
        <div
          style={{
            ...body,
            marginTop: 30,
            fontSize: fitSize(segment.text, 58, 40),
            color: PALETTE.soft,
            lineHeight: 1.35,
          }}
        >
          {segment.text}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: '0 80px' }}>
      <div
        style={{
          ...body,
          background: PALETTE.card,
          border: '2px solid rgba(255,255,255,0.18)',
          borderRadius: 48,
          padding: '64px 60px',
        }}
      >
        {(segment.heading || template === 'poin') && (
          <div
            style={{
              display: 'inline-block',
              marginBottom: 32,
              padding: '12px 30px',
              borderRadius: 999,
              background: PALETTE.accent,
              color: PALETTE.from,
              fontSize: 40,
              fontWeight: 800,
            }}
          >
            {segment.heading || `Poin ${segment.number}`}
          </div>
        )}
        <div
          style={{
            fontSize: fitSize(segment.text, 70, 44),
            fontWeight: 600,
            lineHeight: 1.3,
            color: PALETTE.text,
          }}
        >
          {segment.text}
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Cta({ segment }: { segment: ReelSegment }) {
  const PALETTE = usePalette();
  const enter = useEnter();
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 6) * 0.04;
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: '0 90px' }}>
      <div style={{ ...enter, textAlign: 'center' }}>
        <div
          style={{
            fontSize: fitSize(segment.text, 92, 56),
            fontWeight: 800,
            color: PALETTE.text,
            lineHeight: 1.15,
          }}
        >
          {segment.text}
        </div>
        <div
          style={{
            marginTop: 60,
            display: 'inline-block',
            transform: `scale(${pulse})`,
            padding: '26px 64px',
            borderRadius: 999,
            background: PALETTE.accent,
            color: PALETTE.from,
            fontSize: 48,
            fontWeight: 800,
          }}
        >
          {segment.heading || 'Ikuti untuk konten berikutnya'}
        </div>
      </div>
    </AbsoluteFill>
  );
}

/** Waits until Poppins is loaded so the first frames are not drawn with a fallback font. */
function useFonts() {
  const [handle] = useState(() => delayRender('Memuat font'));
  useEffect(() => {
    void document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);
}

export function Reel({
  template,
  visualStyle,
  palette,
  segments,
  label,
  soundSrc,
  pictures,
  pictureNames = {},
  strict = false,
  backdrop = 'polos',
}: ReelProps) {
  useFonts();
  const starts: number[] = [];
  segments.forEach((segment, index) =>
    starts.push(index === 0 ? 0 : starts[index - 1]! + segments[index - 1]!.durationInFrames),
  );
  const animated = visualStyle === 'animasi-2d';
  return (
    <PaletteContext.Provider value={palette}>
      <PicturesContext.Provider value={pictures}>
        <PictureNamesContext.Provider value={pictureNames}>
          <CheckContext.Provider value={strict}>
            <AbsoluteFill style={{ fontFamily: FONT }}>
              <Backdrop kind={backdrop} starts={starts} />
              {soundSrc && <Html5Audio src={soundSrc} />}
              <Series>
                {segments.map((segment, index) => (
                  <Series.Sequence key={index} durationInFrames={segment.durationInFrames}>
                    {segment.audioSrc && <Html5Audio src={segment.audioSrc} />}
                    {animated && segment.visual ? (
                      <>
                        <ScreenTransition
                          kind={TRANSITIONS[index % TRANSITIONS.length]!}
                          nextKind={TRANSITIONS[(index + 1) % TRANSITIONS.length]!}
                          first={index === 0}
                          last={index === segments.length - 1}
                          duration={segment.durationInFrames}
                        >
                          {segment.sceneJs ? (
                            <DirectedScene
                              js={segment.sceneJs}
                              strict={strict}
                              info={{
                                kind: segment.kind,
                                number: segment.number,
                                heading: segment.heading,
                                text: segment.text,
                                words: segment.words,
                                duration: segment.durationInFrames,
                              }}
                              fallback={<Scene2D segment={segment} visual={segment.visual} />}
                            />
                          ) : (
                            <Scene2D segment={segment} visual={segment.visual} />
                          )}
                        </ScreenTransition>
                        <Captions words={segment.words} />
                      </>
                    ) : (
                      <>
                        {segment.kind === 'hook' && <Hook segment={segment} template={template} />}
                        {segment.kind === 'point' && (
                          <Point segment={segment} template={template} />
                        )}
                        {segment.kind === 'cta' && <Cta segment={segment} />}
                      </>
                    )}
                  </Series.Sequence>
                ))}
              </Series>
              <Progress />
              <div
                style={{
                  position: 'absolute',
                  top: 110,
                  left: 80,
                  fontSize: 34,
                  fontWeight: 600,
                  color: palette.soft,
                }}
              >
                {label}
              </div>
            </AbsoluteFill>
          </CheckContext.Provider>
        </PictureNamesContext.Provider>
      </PicturesContext.Provider>
    </PaletteContext.Provider>
  );
}
