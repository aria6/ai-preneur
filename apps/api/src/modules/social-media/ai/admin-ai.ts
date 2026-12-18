import {
  ADMIN_LABELS,
  ADMIN_NOTES_MAX,
  ADMIN_REPLY_MAX,
  type AdminLabel,
} from '@ai-preneur/shared';

import { extractJson, OutputError } from '../../../core/ai/json-output.js';
import { AiError, type LlmRunner, type LlmRunOptions } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';

/**
 * Admin Sosmed AIgent's AI: sorts comments/DMs, decides which deserve a reply and drafts
 * replies that read like a real person running the account; and writes the first draft
 * of an account's Catatan Akun. No tools (no web): it answers only from what it is given.
 */

const REPLY_TIMEOUT_MS = 5 * 60_000;
const NOTES_TIMEOUT_MS = 4 * 60_000;
const REPAIR_TIMEOUT_MS = 2 * 60_000;
const REPAIR_INPUT_MAX = 30_000;

type Meta = Record<string, unknown>;

export interface AdminLine {
  who: string;
  text: string;
  at: string;
}

export interface AdminReplyRequest {
  /** R1, R2 … */
  ref: string;
  kind: 'comment' | 'dm';
  username: string | null;
  /** The comment / latest DM message to answer. */
  text: string;
  /** Comments: caption of the post it was written on. */
  postCaption: string | null;
  /** Earlier lines of the thread / conversation, oldest first (target excluded). */
  history: AdminLine[];
  /** Comments answering a reply in a thread start with @username. */
  mention: boolean;
  /** The owner's wish for this draft, or the answer to the AI's question. */
  ownerNote: string | null;
}

export interface AdminReplyInput {
  accountUsername: string | null;
  notes: string;
  /** Campaign / project context of the account, if any. */
  context: string | null;
  /** The account's latest sent replies: their openings must not be repeated. */
  recentReplies: string[];
  items: AdminReplyRequest[];
}

export interface AdminReplyResult {
  label: AdminLabel;
  decision: 'reply' | 'not_needed' | 'needs_owner';
  /** The AI's judgement of its own draft; `low` is never sent without review. */
  confidence: 'high' | 'low';
  /** Why not needed / what the owner must answer. */
  note: string | null;
  draft: string | null;
}

export interface AdminNotesInput {
  accountUsername: string | null;
  context: string | null;
  /** What the owner already wrote (kept and completed). */
  current: string;
  /** A sample of audience questions/comments, to cover what people actually ask. */
  samples: string[];
}

export interface AdminAi {
  replies(
    input: AdminReplyInput,
    signal: AbortSignal,
  ): Promise<{ results: Map<string, AdminReplyResult>; meta: Meta }>;
  notes(input: AdminNotesInput, signal: AbortSignal): Promise<{ notes: string; meta: Meta }>;
}

const REPLY_SHAPE =
  '{ "items": [{ "ref": "R1", "label": "question", "decision": "reply", "confidence": "high", "note": "", "draft": "" }] }';
const NOTES_SHAPE = '{ "notes": "" }';

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

function todayInJakarta(): string {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );
}

export function repliesPrompt(input: AdminReplyInput): string {
  const items = input.items
    .map((item) => {
      const history = item.history
        .map((line) => `    - ${line.who} (${line.at}): ${clip(line.text, 400)}`)
        .join('\n');
      return [
        `<item ref="${item.ref}" jenis="${item.kind === 'dm' ? 'DM' : 'komentar'}">`,
        item.postCaption ? `  Postingan: ${clip(item.postCaption, 500)}` : null,
        history ? `  Sebelumnya:\n${history}` : null,
        `  Dari @${item.username ?? 'tidak diketahui'}: ${clip(item.text, 1500)}`,
        item.mention ? `  (Balasan dalam utas: awali dengan @${item.username ?? ''})` : null,
        item.ownerNote ? `  Arahan owner untuk draf ini: ${clip(item.ownerNote, 1000)}` : null,
        '</item>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  return `Kamu adalah admin media sosial yang menjalankan akun Instagram @${input.accountUsername ?? 'akun'}. Hari ini ${todayInJakarta()}.
Tugasmu: memilah komentar dan DM di bawah, memutuskan mana yang perlu dibalas, lalu menulis draf balasan. Semua draf akan dibaca dan disetujui owner sebelum dikirim.

<catatan_akun>
${input.notes.trim() || '(kosong — owner belum mengisi catatan akun)'}
</catatan_akun>
${input.context ? `\n<konteks_campaign>\n${clip(input.context, 4000)}\n</konteks_campaign>\n` : ''}
${
  input.recentReplies.length > 0
    ? `<balasan_terakhir_akun>\n${input.recentReplies.map((reply) => `- ${clip(reply, 200)}`).join('\n')}\n</balasan_terakhir_akun>\n`
    : ''
}
<kotak_masuk>
${items}
</kotak_masuk>

ATURAN MEMILAH
- label: "lead" (minat beli/tanya harga/cara order), "complaint" (keluhan), "question" (pertanyaan lain), "praise" (pujian/dukungan), "spam" (promosi akun lain, link, bot), "other".
- decision "not_needed": balasan tidak perlu — komentar yang hanya emoji, "mantap", "keren", "🔥", tag teman, spam, atau DM yang sudah selesai (mis. hanya "ok makasih"). Akun manusia tidak membalas semuanya: jangan membalas hal semacam ini. Isi "note" dengan alasan singkat, "draft" kosong.
- decision "needs_owner": balasan butuh informasi yang TIDAK ada di catatan akun atau konteks (harga, stok, jadwal, kebijakan, data pribadi pelanggan, keluhan serius). Jangan pernah mengarang fakta. Isi "note" dengan pertanyaan singkat untuk owner (apa yang perlu ia jawab). Boleh isi "draft" dengan kerangka balasan yang menandai bagian kosong dengan [...], atau kosongkan.
- decision "reply": selain itu. Kalau ada "Arahan owner", ikuti arahan itu dan jangan pilih "needs_owner" untuk hal yang sudah dijawab owner.

KEYAKINAN (untuk decision "reply")
- "confidence": "high" hanya bila maksud pengirim jelas, jawabannya sepenuhnya didukung catatan akun/konteks, dan balasan aman dikirim tanpa dicek manusia.
- "low" bila ada keraguan: maksud ambigu, sarkasme/candaan yang bisa salah tangkap, topik sensitif, bahasa yang tidak kamu pahami, atau jawaban sebagian menebak. Saat "low", isi "note" dengan alasan singkat.

ATURAN MENULIS DRAF (harus terasa ditulis manusia, bukan bot/AI)
- Ikuti gaya bahasa di catatan akun; kalau tidak ada, santai-sopan bahasa Indonesia sehari-hari. Pakai bahasa yang dipakai si pengirim (Inggris dibalas Inggris).
- Pendek dan langsung ke inti. Komentar umumnya 1 kalimat, maksimal 2. DM boleh sedikit lebih panjang bila memang menjawab pertanyaan.
- Variasikan: panjang, pembuka, dan penutup harus berbeda antar draf dan berbeda dari <balasan_terakhir_akun>. Jangan membuka semua balasan dengan "Halo kak", "Terima kasih", atau nama.
- Emoji hanya kadang-kadang dan seperlunya — banyak balasan tanpa emoji sama sekali.
- DILARANG: kalimat template customer-service ("Terima kasih atas pertanyaannya", "Senang bisa membantu", "Jangan ragu untuk menghubungi kami"), tanda seru berlebihan, tanda pisah panjang (—), bullet/daftar, hashtag, menyebut diri AI/admin otomatis, mengulang pertanyaan si pengirim.
- Sesuaikan dengan isi: jawab pertanyaannya, tanggapi pujian secara spesifik pada isi komentar, keluhan dengan empati singkat dan langkah jelas. Lead diarahkan ke cara order yang tertulis di catatan akun.
- Jangan merujuk konten lain (Reels, postingan, video, highlight, link, katalog, website) kecuali disebut di catatan akun atau konteks campaign. Kalau tidak ada, jawab langsung tanpa menyuruh melihat konten lain.
- Maksimal ${ADMIN_REPLY_MAX} karakter. Hormati semua larangan di catatan akun.

Jawab HANYA dengan JSON (tanpa teks lain), satu entri untuk setiap item, dengan bentuk:
${REPLY_SHAPE}`;
}

export function notesPrompt(input: AdminNotesInput): string {
  return `Kamu membantu owner akun Instagram @${input.accountUsername ?? 'akun'} menyiapkan "Catatan Akun": buku contekan yang dipakai admin (AI) untuk membalas komentar dan DM tanpa mengarang.

${input.context ? `<konteks>\n${clip(input.context, 6000)}\n</konteks>\n` : '<konteks>(tidak ada konteks campaign/project)</konteks>\n'}
${input.current.trim() ? `<catatan_saat_ini>\n${clip(input.current, 6000)}\n</catatan_saat_ini>\n` : ''}
${
  input.samples.length > 0
    ? `<contoh_komentar_dan_dm_masuk>\n${input.samples.map((sample) => `- ${clip(sample, 200)}`).join('\n')}\n</contoh_komentar_dan_dm_masuk>\n`
    : ''
}
Tulis draf Catatan Akun dalam bahasa Indonesia, teks biasa (tanpa markdown tebal/tabel), dengan bagian berikut, masing-masing diawali judul pada barisnya sendiri dan diikuti baris "- ":
Produk/layanan
Harga dan cara order
FAQ (pertanyaan yang kemungkinan besar ditanyakan, beserta jawabannya)
Gaya bahasa (cara menyapa, santai/formal, pemakaian emoji)
Larangan (hal yang tidak boleh dijanjikan/dibahas)

Aturan:
- Pakai hanya fakta dari konteks dan catatan saat ini. Pertahankan semua isi catatan saat ini.
- Fakta yang tidak diketahui (harga, kontak, alamat, jadwal) JANGAN dikarang: tulis "[isi: ...]" agar owner melengkapinya.
- Ringkas dan praktis, maksimal sekitar ${Math.floor(ADMIN_NOTES_MAX * 0.6).toLocaleString('id-ID')} karakter.

Jawab HANYA dengan JSON: ${NOTES_SHAPE}`;
}

function repairPrompt(text: string, problem: string, shape: string): string {
  return `Jawaban berikut seharusnya JSON dengan bentuk ${shape}, tetapi tidak bisa dibaca (${problem}). Perbaiki menjadi JSON yang valid dengan isi yang sama. Jawab HANYA dengan JSON.\n\n<jawaban>\n${text}\n</jawaban>`;
}

const asText = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text ? text.slice(0, max) : null;
};

export function parseReplies(text: string, refs: readonly string[]): Map<string, AdminReplyResult> {
  const data = extractJson(text);
  const items =
    data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)
      ? ((data as { items: unknown[] }).items as Array<Record<string, unknown>>)
      : null;
  if (!items) throw new OutputError('tidak ada "items"');
  const results = new Map<string, AdminReplyResult>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const ref = typeof raw.ref === 'string' ? raw.ref.trim() : '';
    if (!refs.includes(ref)) continue;
    const label = ADMIN_LABELS.includes(raw.label as AdminLabel)
      ? (raw.label as AdminLabel)
      : 'other';
    let decision: AdminReplyResult['decision'] =
      raw.decision === 'not_needed' || raw.decision === 'needs_owner' ? raw.decision : 'reply';
    // Strip the "AI look": long dashes become commas.
    const draft = asText(raw.draft, ADMIN_REPLY_MAX)?.replace(/\s*[—–]\s*/g, ', ') ?? null;
    if (decision === 'reply' && !draft) decision = 'needs_owner';
    const confidence = raw.confidence === 'high' && decision === 'reply' ? 'high' : 'low';
    results.set(ref, {
      label,
      decision,
      confidence,
      note: asText(raw.note, 1000),
      draft: decision === 'not_needed' ? null : draft,
    });
  }
  const missing = refs.filter((ref) => !results.has(ref));
  if (missing.length > 0) throw new OutputError(`item tidak lengkap: ${missing.join(', ')}`);
  return results;
}

export function parseNotes(text: string): string {
  const data = extractJson(text);
  const notes = asText((data as { notes?: unknown } | null)?.notes, ADMIN_NOTES_MAX);
  if (!notes) throw new OutputError('"notes" kosong');
  return notes;
}

export function createAdminAi(deps: { runner: LlmRunner; logger: Logger }): AdminAi {
  const { runner, logger } = deps;

  async function runParsed<T>(
    prompt: string,
    shape: string,
    options: LlmRunOptions,
    parse: (text: string) => T,
  ): Promise<{ value: T; meta: Meta }> {
    const first = await runner.run(prompt, options);
    try {
      return { value: parse(first.text), meta: first.meta };
    } catch (error) {
      if (!(error instanceof OutputError)) throw error;
      logger.warn('Admin Sosmed AI output invalid, asking for a repair', {
        problem: error.message,
      });
      const fixed = await runner.run(
        repairPrompt(first.text.slice(0, REPAIR_INPUT_MAX), error.message, shape),
        {
          tools: 'none',
          timeoutMs: REPAIR_TIMEOUT_MS,
          maxTurns: 3,
          ...(options.signal ? { signal: options.signal } : {}),
        },
      );
      try {
        return { value: parse(fixed.text), meta: { ...first.meta, repaired: true } };
      } catch (again) {
        if (again instanceof OutputError)
          throw new AiError(`Jawaban AI tidak bisa dibaca (${again.message}). Coba lagi.`);
        throw again;
      }
    }
  }

  return {
    async replies(input, signal) {
      const refs = input.items.map((item) => item.ref);
      const { value, meta } = await runParsed(
        repliesPrompt(input),
        REPLY_SHAPE,
        { tools: 'none', timeoutMs: REPLY_TIMEOUT_MS, maxTurns: 3, signal },
        (text) => parseReplies(text, refs),
      );
      return { results: value, meta };
    },

    async notes(input, signal) {
      const { value, meta } = await runParsed(
        notesPrompt(input),
        NOTES_SHAPE,
        { tools: 'none', timeoutMs: NOTES_TIMEOUT_MS, maxTurns: 3, signal },
        parseNotes,
      );
      return { notes: value, meta };
    },
  };
}
