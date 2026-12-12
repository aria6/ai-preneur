import '@fontsource/poppins/400.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/800.css';

import { Composition } from 'remotion';

import type { ReelProps } from '../types';
import { Reel } from './Reel';

const FPS = 30;

const defaultProps: ReelProps = {
  template: 'poin',
  label: '@akun',
  segments: [
    {
      kind: 'hook',
      number: 0,
      heading: '',
      text: 'Contoh hook',
      audioSrc: null,
      durationInFrames: 60,
    },
    {
      kind: 'point',
      number: 1,
      heading: 'Poin',
      text: 'Contoh isi',
      audioSrc: null,
      durationInFrames: 60,
    },
    {
      kind: 'cta',
      number: 0,
      heading: '',
      text: 'Ikuti akun ini',
      audioSrc: null,
      durationInFrames: 60,
    },
  ],
};

export function RemotionRoot() {
  return (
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
  );
}
