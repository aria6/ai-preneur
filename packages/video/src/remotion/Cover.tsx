import { useEffect, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender } from 'remotion';

import type { CoverProps } from '../types';
import { Backdrop } from './Backdrop';
import { DirectedScene } from './Directed';
import { Picture } from './Picture';
import { FONT, fitSize, PaletteContext, PicturesContext } from './theme';

/**
 * The Reels cover: big title + main picture on the campaign palette. Everything sits in
 * y 300–1600 so Instagram's 4:5 profile grid (center 1080×1350) never cuts it.
 * With the hook's directed scene (animasi-2d), its stage (the still is taken near the scene's
 * end, see Root's calculateMetadata) takes the
 * picture's place under the title, so the cover looks like the video itself.
 */
export function Cover({
  title,
  picture,
  palette,
  backdrop = 'polos',
  label,
  pictures,
  scene = null,
}: CoverProps) {
  const [handle] = useState(() => delayRender('Memuat font'));
  useEffect(() => {
    void document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);
  const words = title.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  return (
    <PaletteContext.Provider value={palette}>
      <PicturesContext.Provider value={pictures}>
        <AbsoluteFill style={{ fontFamily: FONT }}>
          <Backdrop kind={backdrop} starts={[0]} />
          {!scene && (
            <svg width="1080" height="1920" style={{ position: 'absolute' }}>
              <circle cx="140" cy="420" r="26" fill={palette.accent} opacity="0.8" />
              <circle cx="950" cy="560" r="18" fill={palette.accent2} opacity="0.8" />
              <circle cx="900" cy="330" r="10" fill={palette.text} opacity="0.5" />
              <circle cx="190" cy="980" r="12" fill={palette.accent2} opacity="0.6" />
              <circle
                cx="540"
                cy="700"
                r="330"
                fill="none"
                stroke={palette.text}
                strokeOpacity="0.08"
                strokeWidth="18"
              />
            </svg>
          )}
          {label && (
            <div
              style={{
                position: 'absolute',
                top: 320,
                left: 0,
                right: 0,
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  padding: '10px 28px',
                  borderRadius: 999,
                  background: palette.card,
                  color: palette.soft,
                  fontSize: 36,
                  fontWeight: 600,
                }}
              >
                {label}
              </div>
            </div>
          )}
          {scene && <SceneWindow scene={scene} picture={picture} />}
          {picture && !scene && (
            <div
              style={{
                position: 'absolute',
                top: 420,
                left: 0,
                right: 0,
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <Picture name={picture} size={560} />
            </div>
          )}
          <div
            style={{
              position: 'absolute',
              top: scene ? 390 : picture ? 1030 : 420,
              bottom: scene ? 1230 : 320,
              left: 70,
              right: 70,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              fontSize: fitSize(title, scene ? 104 : picture ? 118 : 150, 64),
              fontWeight: 800,
              lineHeight: 1.1,
              color: palette.text,
              textShadow: '0 6px 24px rgba(0,0,0,0.35)',
            }}
          >
            <span>
              {words.join(' ')}
              {last && (
                <>
                  {' '}
                  <span style={{ color: palette.accent }}>{last}</span>
                </>
              )}
            </span>
          </div>
        </AbsoluteFill>
      </PicturesContext.Provider>
    </PaletteContext.Provider>
  );
}

/** Scene area shown on the cover: scene y 540–1420 (its stage), placed at cover y 720–1600. */
const SCENE_FROM = 540;
const SCENE_TO = 1420;
const WINDOW_TOP = 720;

function SceneWindow({
  scene,
  picture,
}: {
  scene: NonNullable<CoverProps['scene']>;
  picture: string | null;
}) {
  const fallback = picture ? (
    <div
      style={{
        position: 'absolute',
        top: SCENE_FROM + 120,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <Picture name={picture} size={560} />
    </div>
  ) : null;
  return (
    <div
      style={{
        position: 'absolute',
        top: WINDOW_TOP,
        left: 0,
        width: 1080,
        height: SCENE_TO - SCENE_FROM,
        overflow: 'hidden',
        // Soft top edge instead of a hard cut.
        maskImage: 'linear-gradient(to bottom, transparent 0, black 60px)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, black 60px)',
      }}
    >
      <div style={{ position: 'absolute', top: -SCENE_FROM, left: 0, width: 1080, height: 1920 }}>
        <DirectedScene
          js={scene.js}
          info={{ kind: 'hook', number: 0, ...scene.info }}
          fallback={fallback}
        />
      </div>
    </div>
  );
}
