import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

/**
 * The Sutradara Adegan's scene code, server side: the static guard (what the code may use),
 * the type check against the kit, and the compile to CommonJS that the page runs
 * (`remotion/Directed.tsx`). The code itself only ever runs inside the headless browser.
 */

/** Modules a scene may import. */
export const SCENE_IMPORTS = ['react', 'react/jsx-runtime', 'remotion', '@aip/kit'] as const;

/** Package root (src/.. or dist/..): the kit sources and node_modules live there. */
const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));
const KIT_DIR = join(PACKAGE_ROOT, 'src', 'remotion', 'kit');

const MAX_CODE = 40_000;

/** Names a scene must not touch: network, storage, the page, timers, randomness, state. */
const FORBIDDEN = new Map<string, string>([
  ['fetch', 'akses jaringan'],
  ['XMLHttpRequest', 'akses jaringan'],
  ['WebSocket', 'akses jaringan'],
  ['EventSource', 'akses jaringan'],
  ['importScripts', 'memuat kode lain'],
  ['eval', 'menjalankan kode dari teks'],
  ['Function', 'menjalankan kode dari teks'],
  ['require', 'import selain kit'],
  ['process', 'akses server'],
  ['globalThis', 'akses halaman'],
  ['window', 'akses halaman'],
  ['document', 'akses halaman'],
  ['self', 'akses halaman'],
  ['localStorage', 'penyimpanan browser'],
  ['sessionStorage', 'penyimpanan browser'],
  ['indexedDB', 'penyimpanan browser'],
  ['navigator', 'akses browser'],
  ['location', 'akses halaman'],
  ['setTimeout', 'timer (animasi harus dari frame)'],
  ['setInterval', 'timer (animasi harus dari frame)'],
  ['requestAnimationFrame', 'timer (animasi harus dari frame)'],
  ['useState', 'state (adegan harus murni dari frame)'],
  ['useEffect', 'efek (adegan harus murni dari frame)'],
  ['useLayoutEffect', 'efek (adegan harus murni dari frame)'],
  ['useReducer', 'state (adegan harus murni dari frame)'],
  ['dangerouslySetInnerHTML', 'HTML mentah'],
]);

/**
 * Problems that keep the code from running at all (imports, forbidden names, no default
 * export). Empty = may go on to the type check.
 */
export function staticCheck(code: string): string[] {
  const errors: string[] = [];
  if (!code.trim()) return ['Kode adegan kosong.'];
  if (code.length > MAX_CODE) errors.push(`Kode terlalu panjang (maks ${MAX_CODE} karakter).`);
  const source = ts.createSourceFile(
    'adegan.tsx',
    code,
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.TSX,
  );
  let hasDefault = false;
  const line = (node: ts.Node) =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const name = node.moduleSpecifier.text;
      if (!(SCENE_IMPORTS as readonly string[]).includes(name))
        errors.push(
          `Baris ${line(node)}: import "${name}" tidak diizinkan (hanya ${SCENE_IMPORTS.join(', ')}).`,
        );
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      errors.push(`Baris ${line(node)}: re-export dari modul lain tidak diizinkan.`);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      errors.push(`Baris ${line(node)}: import() dinamis tidak diizinkan.`);
    } else if (ts.isExportAssignment(node)) {
      hasDefault = true;
    } else if (
      (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    ) {
      hasDefault = true;
    } else if (ts.isIdentifier(node) || ts.isJsxAttribute(node)) {
      const name = ts.isIdentifier(node) ? node.text : node.name.getText(source);
      const reason = FORBIDDEN.get(name);
      // A property name (`x.fetch`, `{ location: … }`) is not the global.
      const parent = node.parent;
      const isProperty =
        ts.isIdentifier(node) &&
        ((ts.isPropertyAccessExpression(parent) && parent.name === node) ||
          (ts.isPropertyAssignment(parent) && parent.name === node) ||
          ts.isPropertySignature(parent) ||
          (ts.isBindingElement(parent) && parent.propertyName === node));
      if (reason && !isProperty)
        errors.push(`Baris ${line(node)}: "${name}" tidak diizinkan (${reason}).`);
    } else if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.getText(source) === 'Math' &&
      node.name.text === 'random'
    ) {
      errors.push(
        `Baris ${line(node)}: Math.random tidak diizinkan (gambar berkedip antar frame) — pakai random('seed') dari remotion.`,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (!hasDefault) errors.push('Adegan harus punya `export default function Adegan()`.');
  return [...new Set(errors)].slice(0, 12);
}

const COMPILE_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  isolatedModules: true,
};

/** The code the page runs (CommonJS: `require` is the page's own module map). */
export function compileScene(code: string): string {
  return ts.transpileModule(code, { compilerOptions: COMPILE_OPTIONS, fileName: 'adegan.tsx' })
    .outputText;
}

const CHECK_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  esModuleInterop: true,
  types: [],
  baseUrl: PACKAGE_ROOT,
  paths: { '@aip/kit': ['./src/remotion/kit/index.ts'] },
};

/**
 * Type errors per scene (name → messages; only the scenes' own errors). All scenes are
 * checked in one program (the kit and React types load once).
 */
export function typecheckScenes(scenes: { name: string; code: string }[]): Map<string, string[]> {
  const dir = join(KIT_DIR, '__adegan__');
  const files = new Map(scenes.map((scene) => [join(dir, `${scene.name}.tsx`), scene]));
  const host = ts.createCompilerHost(CHECK_OPTIONS, true);
  const getSourceFile = host.getSourceFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const readFile = host.readFile.bind(host);
  host.getSourceFile = (fileName, language, onError, shouldCreate) => {
    const scene = files.get(fileName);
    if (scene) return ts.createSourceFile(fileName, scene.code, language, true, ts.ScriptKind.TSX);
    return getSourceFile(fileName, language, onError, shouldCreate);
  };
  host.fileExists = (fileName) => files.has(fileName) || fileExists(fileName);
  host.readFile = (fileName) => files.get(fileName)?.code ?? readFile(fileName);
  const program = ts.createProgram([...files.keys()], CHECK_OPTIONS, host);
  const result = new Map<string, string[]>(scenes.map((scene) => [scene.name, []]));
  for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
    const scene = diagnostic.file ? files.get(diagnostic.file.fileName) : undefined;
    if (!scene || !diagnostic.file) continue;
    const { line } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    const message = ts
      .flattenDiagnosticMessageText(diagnostic.messageText, '\n')
      .split('\n')
      .slice(0, 3)
      .map((part) => part.trim())
      .join(' — ');
    const list = result.get(scene.name)!;
    if (list.length < 12) list.push(`Baris ${line + 1}: ${message}`);
  }
  return result;
}

/** The kit's exports with their doc comments, for the Sutradara's prompt. */
export function kitReference(): string {
  const files = readdirSync(KIT_DIR).filter((name) => /\.tsx?$/.test(name) && name !== 'index.ts');
  return files
    .map((name) => {
      const source = readFileSync(join(KIT_DIR, name), 'utf8');
      // Signatures + comments only: bodies are the kit's business.
      const parsed = ts.createSourceFile(
        name,
        source,
        ts.ScriptTarget.ES2022,
        true,
        ts.ScriptKind.TSX,
      );
      const parts: string[] = [];
      for (const statement of parsed.statements) {
        const exported = ts.canHaveModifiers(statement)
          ? ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
          : false;
        // Prop types are shown even when not exported (components refer to them).
        const isType = ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement);
        if (!exported && !isType) continue;
        const comments = (ts.getLeadingCommentRanges(source, statement.getFullStart()) ?? [])
          .map((range) => source.slice(range.pos, range.end))
          .join('\n');
        let text = statement.getText(parsed);
        if (ts.isFunctionDeclaration(statement) && statement.body)
          text = text.slice(0, statement.body.getStart(parsed) - statement.getStart(parsed)).trim();
        if (ts.isVariableStatement(statement)) {
          const declaration = statement.declarationList.declarations[0];
          const init = declaration?.initializer;
          if (
            init &&
            (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) &&
            declaration.type
          ) {
            text = `export const ${declaration.name.getText(parsed)}: ${declaration.type.getText(parsed)}`;
          } else if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
            text = `export const ${declaration.name.getText(parsed)} = (${init.parameters
              .map((p) => p.getText(parsed))
              .join(', ')}) => …`;
          }
        }
        parts.push([comments, text].filter(Boolean).join('\n'));
      }
      return `// ---- ${name}\n${parts.join('\n\n')}`;
    })
    .join('\n\n');
}

/** Example scenes (checked like any scene) for the Sutradara's prompt: name → code. */
export function kitExamples(): { name: string; code: string }[] {
  const dir = join(KIT_DIR, 'examples');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.tsx'))
    .toSorted()
    .map((name) => ({
      name: name.replace(/\.tsx$/, ''),
      code: readFileSync(join(dir, name), 'utf8'),
    }));
}
