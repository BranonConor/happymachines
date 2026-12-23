export const OUTPUT_REDACTION_UNAVAILABLE = "Credential output protection is unavailable. Restart the server before continuing.";
export const INCOMPLETE_CREDENTIAL = "[incomplete credential withheld]";
export const INTERRUPTED_OUTPUT = "[Unfinished assistant output withheld because the turn was interrupted.]";
export const ASSISTANT_BUFFER_LIMIT = 1024 * 1024;
export const ASSISTANT_BUFFER_EXCEEDED = "Assistant output exceeded the protected buffer limit; the turn was stopped.";

export interface OutputRedactor {
  redact(text: string, extraLiterals?: readonly string[]): string;
  finish(text: string, extraLiterals?: readonly string[]): string;
  readonly unavailable: boolean;
}

const LIMITS = { count: 4096, literalLength: 64 * 1024, totalLength: 4 * 1024 * 1024 };

function trailingPrefixLength(text: string, literal: string): number {
  const prefix = new Uint32Array(literal.length);
  for (let index = 1, matched = 0; index < literal.length; index++) {
    while (matched && literal[index] !== literal[matched]) matched = prefix[matched - 1]!;
    if (literal[index] === literal[matched]) matched++;
    prefix[index] = matched;
  }
  let matched = 0;
  for (let index = Math.max(0, text.length - literal.length + 1); index < text.length; index++) {
    while (matched && text[index] !== literal[matched]) matched = prefix[matched - 1]!;
    if (text[index] === literal[matched]) matched++;
  }
  return matched;
}

function replaceLiterals(text: string, literals: ReadonlySet<string>, suffixStart = text.length):
  { text: string; beforeSuffix: number; lastMatchEnd: number } {
  const indexOf = (literal: string, from = 0) => {
    // Avoid a large-needle scan when even its bounded prefix is absent.
    if (literal.length > 256 && text.indexOf(literal.slice(0, 32), from) < 0) return -1;
    return text.indexOf(literal, from);
  };
  type Match = { literal: string; index: number };
  const heap: Match[] = [];
  const earlier = (a: Match, b: Match) => a.index < b.index ||
    a.index === b.index && a.literal.length > b.literal.length;
  const push = (match: Match) => {
    if (match.index < 0) return;
    let index = heap.length;
    heap.push(match);
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!earlier(match, heap[parent]!)) break;
      heap[index] = heap[parent]!;
      index = parent;
    }
    heap[index] = match;
  };
  const pop = (): Match => {
    const first = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      let index = 0;
      while (index * 2 + 1 < heap.length) {
        let child = index * 2 + 1;
        if (child + 1 < heap.length && earlier(heap[child + 1]!, heap[child]!)) child++;
        if (!earlier(heap[child]!, last)) break;
        heap[index] = heap[child]!;
        index = child;
      }
      heap[index] = last;
    }
    return first;
  };
  for (const literal of literals) push({ literal, index: indexOf(literal) });
  const parts: string[] = [];
  let cursor = 0;
  let outputLength = 0;
  let beforeSuffix: number | undefined;
  while (heap.length) {
    const first = pop();
    if (first.index >= cursor) {
      const end = first.index + first.literal.length;
      if (beforeSuffix === undefined && end > suffixStart) {
        beforeSuffix = outputLength + Math.max(0, Math.min(first.index, suffixStart) - cursor);
      }
      const gap = text.slice(cursor, first.index);
      parts.push(gap, "[redacted]");
      outputLength += gap.length + "[redacted]".length;
      cursor = end;
    }
    first.index = indexOf(first.literal, cursor);
    push(first);
  }
  parts.push(text.slice(cursor));
  return { text: parts.join(""), beforeSuffix: beforeSuffix ?? outputLength + Math.max(0, suffixStart - cursor),
    lastMatchEnd: cursor };
}

/** Process-only exact literals; never serialize credentials or evict retired ones. */
export class CredentialOutputRedactor implements OutputRedactor {
  #literals = new Set<string>();
  #totalLength = 0;
  #unavailable = false;

  get unavailable(): boolean { return this.#unavailable; }

  register(values: readonly unknown[]): void {
    if (this.#unavailable) throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
    const additions = new Set(values.filter((value): value is string =>
      typeof value === "string" && value.length > 0 && !this.#literals.has(value)));
    const length = [...additions].reduce((sum, value) => sum + value.length, 0);
    if (this.#literals.size + additions.size > LIMITS.count ||
      [...additions].some(value => value.length > LIMITS.literalLength) ||
      this.#totalLength + length > LIMITS.totalLength) {
      this.#unavailable = true;
      throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
    }
    if (!additions.size) return;
    for (const value of additions) this.#literals.add(value);
    this.#totalLength += length;
  }

  redact(text: string, extraLiterals: readonly string[] = []): string {
    return this.#replace(text, extraLiterals, false);
  }

  finish(text: string, extraLiterals: readonly string[] = []): string {
    return this.#replace(text, extraLiterals, true);
  }

  #replace(text: string, extraLiterals: readonly string[], incomplete: boolean): string {
    if (this.#unavailable) return OUTPUT_REDACTION_UNAVAILABLE;
    try {
      this.register(extraLiterals);
      if (!this.#literals.size) return text;
      // Delta-only completion may end inside a credential, including when a
      // coincidental prefix ends an otherwise innocuous answer.
      let withheld = 0;
      if (incomplete) {
        for (const literal of this.#literals) withheld = Math.max(withheld, trailingPrefixLength(text, literal));
      }
      const matches = replaceLiterals(text, this.#literals, text.length - withheld);
      return withheld && matches.lastMatchEnd !== text.length
        ? matches.text.slice(0, matches.beforeSuffix) + INCOMPLETE_CREDENTIAL : matches.text;
    } catch {
      // Registration/matching failures must never return the original text.
      this.#unavailable = true;
      return OUTPUT_REDACTION_UNAVAILABLE;
    }
  }
}
