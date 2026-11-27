import { z } from "zod";

/** Owner feedback (Help → Report a problem / idea): stored in studio-data/feedback.json. */
export const FEEDBACK_TYPES = ["bug", "not-working", "feature", "other"] as const;
export const FeedbackInputSchema = z.object({
  type: z.enum(FEEDBACK_TYPES),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10_000).default(""),
  context: z.record(z.string().max(2000)).default({}),
  errors: z.array(z.object({ t: z.number(), source: z.string().max(20), message: z.string().max(2000) })).max(60).default([]),
});
export type FeedbackInput = z.infer<typeof FeedbackInputSchema>;
export type FeedbackItem = FeedbackInput & { id: string; createdAt: string; status: "open" | "fixed" };
export const FEEDBACK_LABEL: Record<(typeof FEEDBACK_TYPES)[number], string> = { bug: "Bug / error", "not-working": "Not working", feature: "Feature idea", other: "Other" };

/** Plain-text report of feedback items (to paste into a chat with the developer / AI). */
export function feedbackToText(items: FeedbackItem[]): string {
  return items.map((f, i) => [
    `## ${i + 1}. [${FEEDBACK_LABEL[f.type]}] ${f.title}${f.status === "fixed" ? " (fixed)" : ""}`,
    `Date: ${new Date(f.createdAt).toLocaleString()}`,
    f.description.trim() ? `\n${f.description.trim()}` : "",
    Object.keys(f.context).length ? `\nContext:\n${Object.entries(f.context).map(([k, v]) => `- ${k}: ${v}`).join("\n")}` : "",
    f.errors.length ? `\nRecent errors:\n${f.errors.map((e) => `- [${new Date(e.t).toLocaleTimeString()} · ${e.source}] ${e.message.split("\n")[0]}`).join("\n")}` : "",
  ].filter(Boolean).join("\n")).join("\n\n---\n\n");
}
