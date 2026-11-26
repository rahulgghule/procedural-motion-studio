import type { ProjectState } from "@pms/shared";

/** Undo history as a pure reducer (safe under React StrictMode). */
export interface History {
  present: ProjectState | null;
  past: ProjectState[];
  future: ProjectState[];
  /** Consecutive edits with the same key within COALESCE_MS become one undo step (e.g. a drag). */
  lastKey?: string;
  lastAt: number;
  version: number;
  savedVersion: number;
}

export type HistoryAction =
  | { type: "load"; state: ProjectState }
  | { type: "apply"; fn: (s: ProjectState) => ProjectState; key?: string; now: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "saved"; version: number };

export const MAX_UNDO = 100;
export const COALESCE_MS = 800;

export const initialHistory: History = { present: null, past: [], future: [], lastAt: 0, version: 0, savedVersion: 0 };

export function historyReducer(h: History, a: HistoryAction): History {
  switch (a.type) {
    case "load":
      return { ...initialHistory, present: a.state, version: h.version + 1, savedVersion: h.version + 1 };
    case "apply": {
      if (!h.present) return h;
      const next = a.fn(h.present);
      if (next === h.present) return h;
      const coalesce = !!a.key && a.key === h.lastKey && a.now - h.lastAt < COALESCE_MS;
      return {
        ...h,
        present: next,
        past: coalesce ? h.past : [...h.past, h.present].slice(-MAX_UNDO),
        future: [],
        lastKey: a.key,
        lastAt: a.now,
        version: h.version + 1,
      };
    }
    case "undo": {
      const prev = h.past[h.past.length - 1];
      if (!prev || !h.present) return h;
      return { ...h, present: prev, past: h.past.slice(0, -1), future: [h.present, ...h.future], lastKey: undefined, version: h.version + 1 };
    }
    case "redo": {
      const next = h.future[0];
      if (!next || !h.present) return h;
      return { ...h, present: next, past: [...h.past, h.present], future: h.future.slice(1), lastKey: undefined, version: h.version + 1 };
    }
    case "saved":
      return { ...h, savedVersion: Math.max(h.savedVersion, a.version) };
  }
}
