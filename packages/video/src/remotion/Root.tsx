import '@fontsource/poppins/400.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/800.css';

import { Composition } from 'remotion';

import type { CoverProps, ReelProps } from '../types';
import { Cover } from './Cover';
import { Reel } from './Reel';

const FPS = 30;

const extra = { words: [], visual: null, cues: [], sceneJs: null };

const defaultProps: ReelProps = {
  template: 'poin',
  visualStyle: 'teks',
  palette: {
    label: 'Ungu malam',
    from: '#1e1b4b',
    to: '#4c1d95',
    accent: '#facc15',
    accent2: '#38bdf8',
    text: '#ffffff',
    soft: 'rgba(255,255,255,0.78)',
    card: 'rgba(255,255,255,0.10)',
  },
  soundSrc: null,
  pictures: {},
  label: '@akun',
  segments: [
    {
      kind: 'hook',
      number: 0,
      heading: '',
      text: 'Contoh hook',
      audioSrc: null,
      durationInFrames: 60,
      ...extra,
    },
    {
      kind: 'point',
      number: 1,
      heading: 'Poin',
      text: 'Contoh isi',
      audioSrc: null,
      durationInFrames: 60,
      ...extra,
    },
    {
      kind: 'cta',
      number: 0,
      heading: '',
      text: 'Ikuti akun ini',
      audioSrc: null,
      durationInFrames: 60,
      ...extra,
    },
  ],
};

const coverProps: CoverProps = {
  title: 'Contoh judul cover',
  picture: 'gambar-ide',
  palette: defaultProps.palette,
  label: '@akun',
  pictures: {},
};

export function RemotionRoot() {
  return (
    <>
      <Composition
        id="Cover"
        component={Cover}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={1}
        defaultProps={coverProps}
        // A cover with the hook scene is the still at that scene's frame.
        calculateMetadata={({ props }) => ({ durationInFrames: (props.scene?.frame ?? 0) + 1 })}
      />
      <Composition
        id="Reel"
        component={Reel}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={180}
        defaultProps={defaultProps}
        calculateMetadata={({ props }) => ({
          durationInFrames: Math.max(
            1,
            props.segments.reduce((total, segment) => total + segment.durationInFrames, 0),
          ),
        })}
      />
    </>
  );
}
