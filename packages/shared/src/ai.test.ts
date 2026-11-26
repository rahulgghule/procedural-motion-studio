import { describe, expect, it } from "vitest";
import { AI_TASKS, AiModelInputSchema, AiRunSchema, AiSettingsSchema, DEFAULT_AI_SETTINGS, PROVIDERS, PROVIDER_INFO } from "./ai";

describe("AI router settings", () => {
  it("defaults are valid and route every task (asset creation to Creative, the rest to Master)", () => {
    expect(AiSettingsSchema.safeParse(DEFAULT_AI_SETTINGS).success).toBe(true);
    for (const t of AI_TASKS) expect(DEFAULT_AI_SETTINGS.routing[t.id].primary).toBe(t.id === "asset_creation" ? "creative" : "master");
  });
  it("every provider has UI info; model input fills defaults", () => {
    for (const p of PROVIDERS) expect(PROVIDER_INFO[p].label).toBeTruthy();
    const m = AiModelInputSchema.parse({ name: "Q", provider: "ollama", modelId: "qwen3:8b" });
    expect(m.priceIn).toBe(0);
    expect(m.rpd).toBeNull();
  });
  it("rejects bad run requests", () => {
    expect(AiRunSchema.safeParse({ task: "chat", messages: [] }).success).toBe(false);
    expect(AiRunSchema.safeParse({ task: "nope", messages: [{ role: "user", content: "hi" }] }).success).toBe(false);
    expect(AiRunSchema.safeParse({ task: "chat", messages: [{ role: "user", content: "hi" }] }).success).toBe(true);
  });
});
