import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as Remotion from 'remotion';
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame } from 'remotion';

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
      <AbsoluteFill>
        {React.createElement(Scene)}
        {strict && <Inspector />}
      </AbsoluteFill>
    </SceneContext.Provider>
  );
  return strict ? body : <Boundary fallback={fallback}>{body}</Boundary>;
}

/** Caption zone starts here; the account label and progress bar sit above LABEL_BOTTOM. */
const CAPTION_TOP = 1440;
const LABEL_BOTTOM = 200;
/** Two objects collide when they share more than this part of the smaller one. */
const MAX_OVERLAP = 0.15;

function visibleOpacity(element: Element, root: Element): number {
  let opacity = 1;
  for (let node: Element | null = element; node && node !== root; node = node.parentElement)
    opacity *= Number.parseFloat(getComputedStyle(node).opacity || '1');
  return opacity;
}

/** What is wrong with the layout of the frame (empty = fine). */
function layoutProblems(root: Element, origin: DOMRect): string[] {
  // Page pixels → video pixels (the page may draw the frame scaled).
  const k = 1080 / origin.width;
  const items = Array.from(root.querySelectorAll('[data-benda], [data-tempel]'))
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        element,
        name: element.getAttribute('data-benda') ?? element.getAttribute('data-tempel') ?? 'benda',
        // A sticker (and everything on it) may sit on other objects.
        sticker: element.closest('[data-tempel]') !== null,
        left: (rect.left - origin.left) * k,
        top: (rect.top - origin.top) * k,
        right: (rect.right - origin.left) * k,
        bottom: (rect.bottom - origin.top) * k,
        area: rect.width * rect.height * k * k,
        visible: rect.width > 8 && rect.height > 8 && visibleOpacity(element, root) > 0.15,
      };
    })
    .filter((item) => item.visible);
  const problems: string[] = [];
  for (const item of items) {
    if (item.name === 'judul') continue;
    if (item.bottom > CAPTION_TOP + 8)
      problems.push(
        `"${item.name}" masuk area caption (bawahnya y ${Math.round(item.bottom)}, maks ${CAPTION_TOP})`,
      );
    if (item.top < LABEL_BOTTOM - 8)
      problems.push(
        `"${item.name}" naik ke area label atas (atasnya y ${Math.round(item.top)}, min ${LABEL_BOTTOM})`,
      );
    if (item.left < -20 || item.right > 1100)
      problems.push(
        `"${item.name}" keluar layar (x ${Math.round(item.left)}–${Math.round(item.right)})`,
      );
  }
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!;
      const b = items[j]!;
      if (a.sticker || b.sticker) continue;
      // One inside the other (a fish in its pond, an icon on its card) is by design.
      if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w <= 0 || h <= 0) continue;
      const share = (w * h) / Math.max(1, Math.min(a.area, b.area));
      if (share > MAX_OVERLAP)
        problems.push(`"${a.name}" menimpa "${b.name}" (${Math.round(share * 100)}% tertutup)`);
    }
  return problems;
}

/**
 * The check's eyes: measures the marked objects (`data-benda`, `data-tempel`) of the frame
 * and fails the render when main objects run into each other, into the captions, above
 * the title area or off the screen — so the Sutradara fixes the layout.
 */
function Inspector() {
  const frame = useCurrentFrame();
  const anchor = React.useRef<HTMLDivElement>(null);
  const [handle] = React.useState(() => delayRender('Cek tata letak adegan'));
  React.useEffect(() => {
    let tries = 0;
    let raf = 0;
    // Measured once the page has laid the frame out (the stage can still be 0 wide at
    // first), a few animation frames later.
    const run = () => {
      const root = anchor.current?.parentElement;
      const origin = root?.getBoundingClientRect();
      if (!root || !origin || origin.width < 100) {
        if (tries++ < 30) raf = requestAnimationFrame(run);
        else continueRender(handle);
        return;
      }
      const problems = layoutProblems(root, origin);
      if (problems.length > 0)
        cancelRender(
          new Error(
            `Tata letak bertabrakan di frame ${frame}: ${[...new Set(problems)].slice(0, 5).join('; ')}.`,
          ),
        );
      else continueRender(handle);
    };
    raf = requestAnimationFrame(() => (raf = requestAnimationFrame(run)));
    return () => cancelAnimationFrame(raf);
  }, [frame, handle]);
  return <div ref={anchor} style={{ display: 'none' }} />;
}
