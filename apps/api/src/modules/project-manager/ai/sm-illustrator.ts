import { extractJson, OutputError } from '../../../core/ai/json-output.js';

/**
 * Ilustrator: draws the pictures a video script asks for that the library lacks, in the
 * same flat style as the built-in illustrations (packages/video Illustration.tsx). The SVG
 * the AI writes is rebuilt from a whitelist of shapes and attributes — never used as is.
 */

export interface SmIllustratorRequest {
  /** What to draw ("aerator", "kolam terpal"). */
  name: string;
  /** Where it is used (the screen's text), so the drawing fits. */
  context: string;
  /** "Gambar ulang" note from the owner. */
  note: string | null;
  /** The previous drawing, when redrawing. */
  previous: string | null;
}

export interface SmIllustration {
  name: string;
  keywords: string[];
  svg: string;
}

export const SM_ILLUSTRATOR_SHAPE =
  '{ "items": [{ "name": "", "keywords": ["", ""], "svg": "<svg viewBox=\\"0 0 200 200\\">…</svg>" }] }';

/** Built-in drawings (static frame) shown to the AI as the style to follow. */
const EXAMPLES = `<!-- ikan -->
<svg viewBox="0 0 200 200"><ellipse cx="100" cy="168" rx="70" ry="10" fill="rgba(0,0,0,0.18)"/><path d="M150 100 L185 75 L182 125 Z" fill="#f97316"/><ellipse cx="95" cy="100" rx="65" ry="42" fill="#fb923c"/><path d="M60 70 Q95 40 125 68 Z" fill="#f97316"/><path d="M70 120 Q95 140 115 124" stroke="#fdba74" stroke-width="6" fill="none"/><circle cx="58" cy="92" r="10" fill="#fff"/><circle cx="56" cy="92" r="5" fill="#1f2937"/><path d="M38 108 Q46 114 54 108" stroke="#1f2937" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M95 75 Q108 100 95 125" stroke="#ea580c" stroke-width="5" fill="none"/><circle cx="28" cy="70" r="6" fill="#bae6fd"/></svg>
<!-- tanaman -->
<svg viewBox="0 0 200 200"><path d="M62 120 H138 L128 180 H72 Z" fill="#c2410c"/><rect x="56" y="110" width="88" height="18" rx="6" fill="#ea580c"/><path d="M100 112 V60" stroke="#15803d" stroke-width="7" stroke-linecap="round"/><path d="M100 82 Q58 78 50 44 Q90 42 100 82 Z" fill="#22c55e"/><path d="M100 70 Q140 64 150 30 Q108 30 100 70 Z" fill="#16a34a"/><path d="M100 60 Q92 30 104 14 Q118 34 100 60 Z" fill="#4ade80"/></svg>
<!-- paket -->
<svg viewBox="0 0 200 200"><path d="M100 30 L168 62 L100 94 L32 62 Z" fill="#fcd34d"/><path d="M32 62 L100 94 V176 L32 144 Z" fill="#d97706"/><path d="M168 62 L100 94 V176 L168 144 Z" fill="#f59e0b"/><path d="M66 46 L134 78 V104" stroke="#fef3c7" stroke-width="10" fill="none"/></svg>`;

export function smIllustratorPrompt(requests: SmIllustratorRequest[]): string {
  const list = requests
    .map((request, index) => {
      const lines = [`${index + 1}. "${request.name}" — dipakai di layar: ${request.context}`];
      if (request.note) lines.push(`   Catatan owner untuk gambar ulang: ${request.note}`);
      if (request.previous)
        lines.push(`   Gambar sebelumnya (perbaiki, jangan sama persis): ${request.previous}`);
      return lines.join('\n');
    })
    .join('\n');

  return `Kamu adalah Ilustrator di platform AI Preneur. Gambar setiap benda di <daftar> sebagai ilustrasi SVG untuk video edukasi Instagram (latar video gelap berwarna).

Gaya WAJIB sama dengan contoh di <contoh>:
- Flat, warna solid cerah dan bersahabat (boleh 1–2 bayangan lebih gelap dari warna utama untuk sisi/lipatan), tanpa gradien, tanpa garis tepi hitam tebal; detail kecil gelap (#1f2937) hanya untuk mata/aksen.
- viewBox "0 0 200 200", benda di tengah dan mengisi ±70–85% kanvas, bayangan lonjong samar di bawah (fill "rgba(0,0,0,0.18)") untuk benda yang berdiri.
- Bentuk sederhana yang langsung dikenali dari jauh (8–30 elemen); proporsi dan ciri khas benda harus benar.
- HANYA elemen: svg, g, path, circle, ellipse, rect, polygon, polyline, line. Atribut: d, cx, cy, r, rx, ry, x, y, width, height, points, x1, y1, x2, y2, fill, stroke, stroke-width, stroke-linecap, stroke-linejoin, opacity, fill-opacity, stroke-opacity, transform. TANPA teks/huruf/angka, gambar luar, gradien, filter, style, atau script.
- Konsep abstrak (mis. "biaya listrik", "aerasi"): gambar benda yang paling mewakili (mis. steker + petir, aerator dengan gelembung).

<contoh>
${EXAMPLES}
</contoh>

<daftar>
${list}
</daftar>

Untuk tiap benda isi:
- name: persis seperti di daftar (huruf kecil).
- keywords: 3–8 nama lain yang artinya sama, dalam bahasa Indonesia DAN Inggris (huruf kecil, 1–3 kata; mis. untuk "aerator": "pompa udara", "air pump", "aerator kolam", "aeration"). Jangan nama yang terlalu umum (mis. "alat", "benda").
- svg: kode SVG lengkap dalam satu baris.

Balas HANYA dengan satu objek JSON (tanpa teks lain, tanpa markdown):
${SM_ILLUSTRATOR_SHAPE}`;
}

// ---- Sanitizer -------------------------------------------------------------------------

const ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'polygon',
  'polyline',
  'line',
]);
const ATTRIBUTES = new Set([
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'width',
  'height',
  'points',
  'x1',
  'y1',
  'x2',
  'y2',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'transform',
]);
const SAFE_VALUE = /^[\w\s.,#%()+-]*$/;
const MAX_SVG = 24_000;

/**
 * Rebuilds the SVG from allowed shapes and attributes only (anything else — scripts,
 * links, text, styles, url() references — is dropped); null when too little is left.
 */
export function sanitizeSvg(raw: string, minShapes = 3): string | null {
  const parts: string[] = [];
  let shapes = 0;
  let depth = 0;
  for (const match of raw.slice(0, MAX_SVG * 2).matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, tagName = '', attrs = '', selfClosing] = match;
    const tag = tagName.toLowerCase();
    if (!ELEMENTS.has(tag) || tag === 'svg') continue;
    if (closing) {
      if (tag === 'g' && depth > 0) {
        parts.push('</g>');
        depth--;
      }
      continue;
    }
    const kept: string[] = [];
    for (const attr of attrs.matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) {
      const name = attr[1]!.toLowerCase();
      const value = attr[2]!.trim();
      if (!ATTRIBUTES.has(name) || !SAFE_VALUE.test(value) || /url\s*\(/i.test(value)) continue;
      kept.push(`${name}="${value}"`);
    }
    if (tag === 'g') {
      if (selfClosing) continue;
      parts.push(`<g ${kept.join(' ')}>`);
      depth++;
    } else {
      parts.push(`<${tag} ${kept.join(' ')}/>`);
      shapes++;
    }
  }
  while (depth-- > 0) parts.push('</g>');
  if (shapes < minShapes) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${parts.join('')}</svg>`;
  return svg.length <= MAX_SVG ? svg : null;
}

// ---- Parsing -----------------------------------------------------------------------------

const keyword = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40)
    : '';

/** One drawing per requested name; names the AI skipped or drew unusably are left out. */
export function parseSmIllustrator(
  text: string,
  requests: SmIllustratorRequest[],
): Map<string, SmIllustration> {
  const value = extractJson(text) as { items?: unknown };
  if (!Array.isArray(value.items)) throw new OutputError('items tidak ada.');
  const wanted = new Map(requests.map((request) => [keyword(request.name), request.name]));
  const result = new Map<string, SmIllustration>();
  for (const item of value.items as Record<string, unknown>[]) {
    const name = wanted.get(keyword(item?.name));
    if (!name || result.has(name) || typeof item.svg !== 'string') continue;
    const svg = sanitizeSvg(item.svg);
    if (!svg) continue;
    const keywords = [...new Set((Array.isArray(item.keywords) ? item.keywords : []).map(keyword))]
      .filter((word) => word && word !== keyword(name))
      .slice(0, 12);
    result.set(name, { name, keywords, svg });
  }
  if (result.size === 0) throw new OutputError('Tidak ada SVG yang bisa dipakai.');
  return result;
}
