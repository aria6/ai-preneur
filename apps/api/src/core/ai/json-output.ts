/**
 * Turning an AI's text answer into data: shared by every module that asks the AI for JSON.
 * Anything that cannot be trusted fails with OutputError so the caller can ask for a repair.
 */
export class OutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OutputError';
  }
}

/** The first JSON object in the text: a ```json fence, else first `{` to last `}`. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new OutputError('tidak ada objek JSON');
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (error) {
    throw new OutputError(`JSON tidak valid (${(error as Error).message})`);
  }
}

/** Only absolute http(s) URLs are kept — they are rendered as links in the browser. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString().slice(0, 1_000);
  } catch {
    return null;
  }
}
