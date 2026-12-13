import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as Remotion from 'remotion';
import { AbsoluteFill } from 'remotion';

import * as Kit from './kit';
import { SceneContext, type SceneInfo } from './kit/anim';

/**
 * Runs the Sutradara Adegan's scene code (already compiled to CommonJS on the server) inside
 * the page: it may only use React, Remotion and the kit. A scene that throws shows the
 * template scene instead of breaking the video.
 */

const MODULES: Record<string, unknown> = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  remotion: Remotion,
  '@aip/kit': Kit,
};

type SceneComponent = React.ComponentType<Record<string, never>>;

const loaded = new Map<string, SceneComponent | Error>();

export function loadScene(js: string): SceneComponent | Error {
  const cached = loaded.get(js);
  if (cached) return cached;
  let result: SceneComponent | Error;
  try {
    const module = { exports: {} as Record<string, unknown> };
    const require = (name: string) => {
      if (name in MODULES) return MODULES[name];
      throw new Error(`Import tidak diizinkan: ${name}`);
    };
    new Function('require', 'module', 'exports', js)(require, module, module.exports);
    const component = module.exports.default;
    result =
      typeof component === 'function'
        ? (component as SceneComponent)
        : new Error('Adegan tidak punya export default.');
  } catch (error) {
    result = error instanceof Error ? error : new Error(String(error));
  }
  loaded.set(js, result);
  return result;
}

class Boundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    // Seen in the check's stills/console; the video shows the template scene.
    console.error(`Adegan error: ${error.message}`);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function DirectedScene({
  js,
  info,
  fallback,
  strict = false,
}: {
  js: string;
  info: SceneInfo;
  /** Shown when the scene code fails (the template scene). */
  fallback: React.ReactNode;
  /** The check: let errors through so they are reported. */
  strict?: boolean;
}) {
  const Scene = loadScene(js);
  if (Scene instanceof Error) {
    if (strict) throw Scene;
    return <>{fallback}</>;
  }
  const body = (
    <SceneContext.Provider value={info}>
      <AbsoluteFill>{React.createElement(Scene)}</AbsoluteFill>
    </SceneContext.Provider>
  );
  return strict ? body : <Boundary fallback={fallback}>{body}</Boundary>;
}
