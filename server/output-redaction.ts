export const OUTPUT_REDACTION_UNAVAILABLE = "Credential output protection is unavailable. Reduce credential/output volume and restart the server before continuing.";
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
const SCAN_WORK_LIMIT = 1024 * 1024;
const REGISTRATION_WORK_LIMIT = 16 * 1024 * 1024;

class WorkBudget {
  constructor(private remaining: number) {}
  spend(units = 1): void {
    this.remaining -= units;
    if (this.remaining < 0) throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
  }
}

function prefixTable(literal: string, budget: WorkBudget): Uint32Array {
  budget.spend(literal.length);
  const prefix = new Uint32Array(literal.length);
  for (let index = 1, matched = 0; index < literal.length; index++) {
    budget.spend(2);
    while (matched && literal[index] !== literal[matched]) {
      budget.spend(2);
      matched = prefix[matched - 1]!;
    }
    if (literal[index] === literal[matched]) matched++;
    prefix[index] = matched;
  }
  return prefix;
}

function trailingPrefixLength(text: string, literal: string, prefix: Uint32Array, budget: WorkBudget): number {
  let matched = 0;
  for (let index = Math.max(0, text.length - literal.length + 1); index < text.length; index++) {
    budget.spend(2);
    while (matched && text[index] !== literal[matched]) {
      budget.spend(2);
      matched = prefix[matched - 1]!;
    }
    if (text[index] === literal[matched]) matched++;
  }
  return matched;
}

function replaceLiterals(text: string, literals: ReadonlySet<string>, budget: WorkBudget, incomplete: boolean): string {
  type Match = { literal: string; prefix: Uint32Array; index: number };
  const nextIndex = ({ literal, prefix }: Match, from = 0) => {
    let matched = 0;
    for (let index = from; index < text.length; index++) {
      budget.spend(2);
      while (matched && text[index] !== literal[matched]) {
        budget.spend(2);
        matched = prefix[matched - 1]!;
      }
      if (text[index] === literal[matched]) matched++;
      if (matched === literal.length) return index - literal.length + 1;
    }
    return -1;
  };
  const heap: Match[] = [];
  const earlier = (a: Match, b: Match) => a.index < b.index ||
    a.index === b.index && a.literal.length > b.literal.length;
  const push = (match: Match) => {
    if (match.index < 0) return;
    let index = heap.length;
    heap.push(match);
    while (index > 0) {
      budget.spend(3);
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
        budget.spend(6);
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
  let withheld = 0;
  for (const literal of literals) {
    budget.spend();
    const prefix = prefixTable(literal, budget);
    if (incomplete) withheld = Math.max(withheld, trailingPrefixLength(text, literal, prefix, budget));
    const match = { literal, prefix, index: -1 };
    match.index = nextIndex(match);
    push(match);
  }
  const suffixStart = text.length - withheld;
  const parts: string[] = [];
  let cursor = 0;
  let outputLength = 0;
  let beforeSuffix: number | undefined;
  let suffixCovered = false;
  while (heap.length) {
    budget.spend();
    const first = pop();
    if (first.index >= cursor) {
      budget.spend(3 * "[redacted]".length);
      const end = first.index + first.literal.length;
      if (first.index <= suffixStart && end === text.length) suffixCovered = true;
      if (beforeSuffix === undefined && end > suffixStart) {
        beforeSuffix = outputLength + Math.max(0, Math.min(first.index, suffixStart) - cursor);
      }
      const gap = text.slice(cursor, first.index);
      parts.push(gap, "[redacted]");
      outputLength += gap.length + "[redacted]".length;
      cursor = end;
    }
    first.index = nextIndex(first, cursor);
    push(first);
  }
  parts.push(text.slice(cursor));
  const output = parts.join("");
  return withheld && !suffixCovered
    ? output.slice(0, beforeSuffix ?? outputLength + Math.max(0, suffixStart - cursor)) + INCOMPLETE_CREDENTIAL : output;
}

/** Process-only exact literals; never serialize credentials or evict retired ones. */
export class CredentialOutputRedactor implements OutputRedactor {
  #literals = new Set<string>();
  #totalLength = 0;
  #unavailable = false;

  get unavailable(): boolean { return this.#unavailable; }

  register(values: readonly unknown[]): void {
    if (this.#unavailable) throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
    try {
      const budget = new WorkBudget(REGISTRATION_WORK_LIMIT);
      // Check lengths before hashing/copying arbitrary caller strings. The
      // larger registration budget still admits the complete memory limits.
      for (const value of values) {
        budget.spend(1024);
        if (typeof value !== "string") continue;
        if (value.length > LIMITS.literalLength) throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
        budget.spend(3 * value.length);
      }
      const additions = new Set(values.filter((value): value is string =>
        typeof value === "string" && value.length > 0 && !this.#literals.has(value)));
      const length = [...additions].reduce((sum, value) => sum + value.length, 0);
      if (this.#literals.size + additions.size > LIMITS.count ||
        this.#totalLength + length > LIMITS.totalLength) throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
      for (const value of additions) this.#literals.add(value);
      this.#totalLength += length;
    } catch {
      this.#unavailable = true;
      throw new Error(OUTPUT_REDACTION_UNAVAILABLE);
    }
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
      const budget = new WorkBudget(SCAN_WORK_LIMIT);
      // Reserve copies for source slices, assembly, and possible suffix removal
      // before any source-sized operation. Marker expansion is charged below.
      budget.spend(3 * text.length + (incomplete ? INCOMPLETE_CREDENTIAL.length : 0));
      if (!text.length || !this.#literals.size) return text;
      return replaceLiterals(text, this.#literals, budget, incomplete);
    } catch {
      // Registration/matching failures must never return the original text.
      this.#unavailable = true;
      return OUTPUT_REDACTION_UNAVAILABLE;
    }
  }
}
