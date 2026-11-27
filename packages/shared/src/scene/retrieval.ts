import type { LibraryAsset } from "./types";

/**
 * Contextual asset retrieval (SPEC §7.6, v0.6): understand the need → find candidates →
 * filter for compatibility → rank → explain. Deterministic (no AI needed), so it is fast and free;
 * agents call it as a tool.
 */
export interface RetrievalQuery {
  /** What the scene needs, in words ("Earth in space, slow and cinematic"). */
  text: string;
  /** Only this library category (object, 2d, background, particles, camera). */
  category?: string;
  /** Theme words (from the project theme) that should fit. */
  themeTags?: string[];
  /** Include assets still in review (default: approved only). */
  includeReview?: boolean;
  /** Asset ids not to return (already used for something else). */
  exclude?: string[];
}
export interface RankedAsset { id: string; name: string; category: string; score: number; relevance: number; why: string[] }

const STOP = new Set(["a", "an", "the", "and", "or", "of", "with", "for", "in", "on", "to", "is", "it", "that", "this", "very", "some", "make", "add", "show", "scene", "please"]);
const SYN: Record<string, string[]> = {
  space: ["stars", "starfield", "galaxy", "cosmos", "nebula", "universe"], planet: ["earth", "moon", "globe", "world", "mars"],
  title: ["text", "heading", "caption", "label"], arrow: ["line", "pointer"], box: ["cube", "rect", "panel"], dust: ["particles", "sparkle", "snow"],
  camera: ["move", "zoom", "orbit", "dolly", "pan", "shake"], background: ["sky", "backdrop"], circle: ["dot", "ring"],
};
const base = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
/** Words plus related words (synonyms are only a weak signal; see rankAssets). */
function tokens(s: string): Set<string> {
  const words = base(s);
  const out = new Set(words);
  for (const w of words) for (const [k, list] of Object.entries(SYN)) if (w === k || list.includes(w)) { out.add(k); list.forEach((x) => out.add(x)); }
  return out;
}

/** Category the request most likely needs, from its words (used when none is given). */
export function guessCategory(text: string): string | undefined {
  const t = tokens(text);
  if (["background", "sky", "nebula", "starfield", "galaxy"].some((w) => t.has(w))) return "background";
  if (["dust", "particles", "snow", "sparkle"].some((w) => t.has(w))) return "particles";
  if (["camera", "zoom", "orbit", "dolly", "pan", "shake"].some((w) => t.has(w))) return "camera";
  if (["title", "text", "caption", "label", "arrow", "line"].some((w) => t.has(w))) return "2d";
  return undefined;
}

export function rankAssets(q: RetrievalQuery, library: LibraryAsset[], limit = 8): RankedAsset[] {
  const exact = new Set(base(q.text));
  const want = tokens(q.text);
  const theme = new Set((q.themeTags ?? []).flatMap((t) => [...tokens(t)]));
  const out: RankedAsset[] = [];
  const excluded = new Set(q.exclude ?? []);
  for (const a of library) {
    // Compatibility filter: status, category.
    if (excluded.has(a.id)) continue;
    if (a.status === "rejected" || (a.status === "review" && !q.includeReview)) continue;
    if (q.category && a.category !== q.category) continue;
    const nameWords = new Set(base(a.name));
    const ownWords = new Set(base(`${a.name} ${a.tags.join(" ")} ${a.subcategory}`));
    const descWords = new Set(base(a.description));
    const have = tokens(`${a.name} ${a.description} ${a.tags.join(" ")} ${a.subcategory} ${a.category}`);
    // Exact words count most (in the name > tags > description); related words (synonyms) only a little.
    let pts = 0, hits = 0;
    for (const w of exact) {
      if (nameWords.has(w)) { pts += 3; hits++; } else if (ownWords.has(w)) { pts += 2; hits++; } else if (descWords.has(w)) { pts += 1; hits++; }
    }
    let syn = 0;
    for (const w of want) if (!exact.has(w) && have.has(w)) syn++;
    pts += Math.min(1, syn * 0.25);
    const relevance = exact.size ? Math.min(1, pts / (3 * Math.min(exact.size, 3))) : 0;
    let themeFit = 0;
    if (theme.size) { let t = 0; for (const w of theme) if (have.has(w)) t++; themeFit = Math.min(1, t / Math.max(2, theme.size)); }
    const rating = a.rating ? a.rating / 10 : 0.5;
    const builtinBonus = a.source === "builtin" ? 0.05 : 0;
    const score = 0.6 * relevance + 0.15 * themeFit + 0.2 * rating + builtinBonus - (a.status === "review" ? 0.1 : 0);
    if (relevance <= 0.05 && !q.category) continue;
    const why: string[] = [];
    if (hits) why.push(`matches "${[...exact].filter((w) => have.has(w)).slice(0, 4).join(", ")}"`);
    else if (syn) why.push("related words only");
    if (q.category) why.push(`is a ${a.category === "2d" ? "2D layer" : a.category}`);
    if (themeFit > 0) why.push("fits the theme");
    if (a.rating) why.push(`rated ${a.rating}/10`);
    if (a.status === "review") why.push("still in review");
    out.push({ id: a.id, name: a.name, category: a.category, score: Math.round(score * 100) / 100, relevance: Math.round(relevance * 100) / 100, why });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit);
}
