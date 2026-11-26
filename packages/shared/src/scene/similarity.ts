import type { SimilarRef } from "./types";

/**
 * Similarity check (SPEC §7.4, basic version): text, code, parameters and visual hash.
 * Each part is 0..1; the total re-weights over the parts that are available for both assets.
 */
export interface SimilarityInput {
  id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  paramKeys: string[];
  code: string | null;
  phash: string | null;
}

const WEIGHTS = { text: 0.35, visual: 0.3, params: 0.2, code: 0.15 };
const STOP = new Set(["a", "an", "the", "and", "or", "of", "with", "for", "in", "on", "to", "is", "it", "that", "this", "its"]);

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)));
function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Overlap coefficient: shared words / words in the shorter text (a short description inside a long one still matches). */
function overlap<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / Math.min(a.size, b.size);
}

/** Code fingerprint: identifiers and keywords only (comments, strings and numbers removed), as 4-token shingles. */
export function codeShingles(code: string): Set<string> {
  const toks = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, " ").replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, " S ").replace(/\b\d+(\.\d+)?\b/g, " N ")
    .match(/[A-Za-z_$][\w$]*/g) ?? [];
  const out = new Set<string>();
  for (let i = 0; i + 4 <= toks.length; i++) out.add(toks.slice(i, i + 4).join(" "));
  return out;
}

/** Bits set in a 64-bit dHash. A near-flat image (all dark, one colour) gives ~0 or ~64 bits: it can't be compared by look. */
export function phashBits(h: string): number {
  let n = 0;
  for (let i = 0; i < 16; i += 4) { let x = parseInt(h.slice(i, i + 4), 16); while (x) { n += x & 1; x >>= 1; } }
  return n;
}
export const phashInformative = (h: string | null | undefined): h is string => !!h && /^[0-9a-f]{16}$/.test(h) && phashBits(h) >= 6 && phashBits(h) <= 58;

/** 1 = identical thumbnails, 0 = unrelated (Hamming distance of two 64-bit dHashes). */
export function phashSimilarity(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i += 4) {
    let x = parseInt(a.slice(i, i + 4), 16) ^ parseInt(b.slice(i, i + 4), 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return 1 - d / 64;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function compareAssets(a: SimilarityInput, b: SimilarityInput, cache = new Map<string, Set<string>>()): SimilarRef {
  const shingles = (x: SimilarityInput) => { if (!x.code) return null; let s = cache.get(x.id); if (!s) { s = codeShingles(x.code); cache.set(x.id, s); } return s; };
  const wa = words(`${a.name} ${a.description} ${a.tags.join(" ")} ${a.category}`), wb = words(`${b.name} ${b.description} ${b.tags.join(" ")} ${b.category}`);
  const text = (jaccard(wa, wb) + overlap(wa, wb)) / 2;
  const params = Math.min(1, jaccard(new Set(a.paramKeys), new Set(b.paramKeys)) * 0.7 + (a.category === b.category ? 0.3 : 0));
  const sa = shingles(a), sb = shingles(b);
  const code = sa && sb ? jaccard(sa, sb) : null;
  const visual = phashInformative(a.phash) && phashInformative(b.phash) ? phashSimilarity(a.phash, b.phash) : null;
  let total = WEIGHTS.text * text + WEIGHTS.params * params, wsum = WEIGHTS.text + WEIGHTS.params;
  if (code !== null) { total += WEIGHTS.code * code; wsum += WEIGHTS.code; }
  if (visual !== null) { total += WEIGHTS.visual * visual; wsum += WEIGHTS.visual; }
  return { id: b.id, score: r2(total / wsum), text: r2(text), code: code === null ? 0 : r2(code), params: r2(params), visual: visual === null ? null : r2(visual) };
}

/** The closest library assets to a new one (score ≥ minScore, best first). */
export function findSimilar(candidate: SimilarityInput, library: SimilarityInput[], limit = 5, minScore = 0.3): SimilarRef[] {
  const cache = new Map<string, Set<string>>();
  return library.filter((x) => x.id !== candidate.id).map((x) => compareAssets(candidate, x, cache))
    .filter((r) => r.score >= minScore).sort((p, q) => q.score - p.score).slice(0, limit);
}
