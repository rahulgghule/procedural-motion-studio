import { describe, expect, it } from "vitest";
import { CodeAssetDraftSchema, validateAssetCode } from "./codeAssets";
import { codeShingles, compareAssets, findSimilar, phashSimilarity, type SimilarityInput } from "./similarity";

const base = (p: Partial<SimilarityInput>): SimilarityInput => ({ id: "x", name: "", description: "", category: "background", tags: [], paramKeys: [], code: null, phash: null, ...p });

describe("similarity check", () => {
  it("visual hash: identical = 1, inverted = 0", () => {
    expect(phashSimilarity("f8f0d80828c0c482", "f8f0d80828c0c482")).toBe(1);
    expect(phashSimilarity("0000000000000000", "ffffffffffffffff")).toBe(0);
  });
  it("code fingerprint ignores comments, strings and numbers", () => {
    expect([...codeShingles("a(b, 1); // hi\nc(d, 'x');")]).toEqual([...codeShingles("a(b, 2); c(d, \"y\"); /* c */")]);
  });
  it("finds the nebula for a purple nebula, not a text layer", () => {
    const cand = base({ id: "new", name: "Purple nebula", description: "Glowing purple nebula clouds with stars", tags: ["space", "nebula"], paramKeys: ["colorA", "colorB", "intensity"] });
    const lib = [
      base({ id: "nebula", name: "Nebula", description: "Procedural nebula clouds with stars.", tags: ["space", "nebula"], paramKeys: ["colorA", "colorB", "intensity", "stars"] }),
      base({ id: "text", name: "Text", description: "Title or label text with fade in/out.", category: "object", tags: ["text"], paramKeys: ["text", "size"] }),
    ];
    const out = findSimilar(cand, lib);
    expect(out[0]?.id).toBe("nebula");
    expect(out.some((r) => r.id === "text")).toBe(false);
    expect(compareAssets(cand, lib[0]!).visual).toBeNull();
  });
});

describe("code asset drafts", () => {
  it("accepts a well-formed draft and rejects bad params", () => {
    const code = "function create(ctx, params) { const root = new ctx.THREE.Group(); return { root, update() {}, dispose() { disposeTree(root); } }; }";
    const ok = CodeAssetDraftSchema.safeParse({ name: "Dot", description: "A small dot.", category: "object", params: [{ key: "size", label: "Size", type: "number", min: 0, max: 2, step: 0.1, default: 1 }], code });
    expect(ok.success).toBe(true);
    expect(validateAssetCode(code)).toEqual([]);
    expect(CodeAssetDraftSchema.safeParse({ name: "Dot", description: "A small dot.", category: "camera", params: [], code }).success).toBe(false);
  });
});
