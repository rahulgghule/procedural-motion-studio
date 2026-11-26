import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Check, Copy, FileCode2 } from "lucide-react";
import {
  backgroundCode, cameraCode, changedParams, componentName, getAssetDef, lightingCode, literal, objectCode, particlesCode,
  projectModule, sceneFilePath, sceneModule, type ProjectState,
} from "@pms/shared";
import { useEditor, type Selection } from "../../editor/EditorContext";
import { useLibrary } from "../../library/LibraryContext";
import { implementationSource } from "./implSource";

interface Doc { key: string; label: string; path: string; code: string; note?: string }

/** Code files for the current selection (see codegen.ts for the module tree). */
function docsFor(sel: Selection, state: ProjectState, lib: ReturnType<typeof useLibrary>, draft?: Record<string, unknown>): { title: string; docs: Doc[] } {
  const impl = (asset: string, category: string): Doc[] => {
    const src = implementationSource(asset, category);
    return src ? [{ key: "impl", label: `${componentName(asset)} (code asset)`, path: src.path, code: src.code, note: "Engine implementation: the code that draws this asset. Read-only." }] : [];
  };
  const head = (sceneId: string) => {
    const s = state.scenes[sceneId]!;
    const imports = (assets: string[]) => [...new Set(assets)].map((a) => `import { ${componentName(a)} } from "@extral/assets/${a}";`).join("\n");
    return { s, path: sceneFilePath(state, sceneId), imports };
  };

  if (sel.kind === "asset") {
    const a = lib.get(sel.assetId);
    const base = a?.base ?? sel.assetId;
    const def = getAssetDef(base);
    const params = changedParams(base, { ...(a?.params ?? {}), ...(draft ?? {}) });
    const code = [
      `// Library asset "${a?.name ?? def?.name ?? base}" · v${a?.version ?? def?.version} · ${a?.status ?? "built-in"}`,
      `// A preset of the code asset ${componentName(base)}: these parameter values on top of its defaults.`,
      `import { ${componentName(base)} } from "@extral/assets/${base}";`,
      ``,
      `export default ${componentName(base)}.preset(${literal({ id: a?.id ?? base, params }, "")});`,
      ``,
    ].join("\n");
    return { title: a?.name ?? def?.name ?? base, docs: [{ key: "use", label: "Preset", path: `library/${a?.id ?? base}.ts`, code }, ...impl(base, def?.category ?? "object")] };
  }

  const sceneId = "sceneId" in sel && state.scenes[sel.sceneId] ? sel.sceneId : undefined;
  if (sceneId && sel.kind === "object") {
    const { s, path, imports } = head(sceneId);
    const o = s.objects.find((x) => x.id === sel.objectId);
    if (o) {
      const def = getAssetDef(o.asset);
      return { title: o.name, docs: [
        { key: "use", label: "In scene", path, code: `// Layer "${o.name}" in ${path} (layers[${s.objects.indexOf(o)}])\n${imports([o.asset])}\n\n${objectCode(o, "")}\n`,
          note: "How this scene uses the asset. Changes in the Inspector or viewport update it live." },
        ...impl(o.asset, def?.category ?? "object"),
      ] };
    }
  }
  if (sceneId && sel.kind === "camera") {
    const { s, path, imports } = head(sceneId);
    const m = s.camera.motion;
    return { title: `Camera · ${s.name}`, docs: [
      { key: "use", label: "Camera", path, code: `// Camera of ${path}${m ? "" : " (no camera move)"}\nimport { camera } from "@extral/studio";\n${m ? imports([m.asset]) + "\n" : ""}\n${cameraCode(s, "")}\n` },
      ...(m ? impl(m.asset, "camera") : []),
    ] };
  }
  if (sceneId && sel.kind === "layer") {
    const { s, path, imports } = head(sceneId);
    if (sel.layer === "background") {
      return { title: `Background · ${s.name}`, docs: [
        { key: "use", label: "Background", path, code: `// Background of ${path}\n${imports([s.background.asset])}\n\n${backgroundCode(s, "")}\n` },
        ...impl(s.background.asset, "background"),
      ] };
    }
    if (sel.layer === "particles") {
      return { title: `Particles · ${s.name}`, docs: [
        { key: "use", label: "Particles", path, code: `// Particles of ${path}${s.particles.enabled ? "" : " (off)"}\n${s.particles.enabled ? imports([s.particles.asset]) + "\n" : ""}\n${particlesCode(s, "")}\n` },
        ...(s.particles.enabled ? impl(s.particles.asset, "particles") : []),
      ] };
    }
    return { title: `Lighting · ${s.name}`, docs: [{ key: "use", label: "Lighting", path, code: `// Lighting of ${path}\nimport { lighting } from "@extral/studio";\n\n${lightingCode(s, "")}\n` }] };
  }
  const sid = sel.kind === "scene" || sel.kind === "key" ? sceneId : undefined;
  if (sid) {
    const f = sceneModule(state, sid);
    return { title: state.scenes[sid]!.name, docs: [{ key: "scene", label: f.label, path: f.path, code: f.code, note: "Scene module: imports the code assets it uses." }] };
  }
  const f = projectModule(state);
  return { title: state.project.name, docs: [{ key: "project", label: f.label, path: f.path, code: f.code, note: "Project entry: imports every scene module in timeline order." }] };
}

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|\b(import|from|export|default|const|let|var|function|return|if|else|for|while|switch|case|break|new|typeof|true|false|null|undefined|type|interface|as|of|in)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()/g;

/** Tiny syntax highlighter: comments, strings, numbers, keywords, calls. */
function highlight(line: string) {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const cls = m[1] ? "c" : m[2] ? "s" : m[3] ? "n" : m[4] ? "k" : "f";
    out.push(<span key={m.index} className={`tk-${cls}`}>{m[0]}</span>);
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export function CodeView({ code }: { code: string }) {
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  return (
    <pre className="code-view selectable"><code>
      {lines.map((l, i) => <Fragment key={i}><span className="ln">{i + 1}</span><span className="lc">{highlight(l)}{"\n"}</span></Fragment>)}
    </code></pre>
  );
}

/**
 * Source code tab: the project as code modules. Nothing selected = project entry,
 * a scene = its module, a layer / camera / library asset = how it is used + its code asset.
 */
export function CodePanel() {
  const ed = useEditor();
  const library = useLibrary();
  const [pick, setPick] = useState("use");
  const [copied, setCopied] = useState(false);
  const state = ed.project;
  if (!state) return <div className="panel-scroll"><div className="empty-hint">Loading project…</div></div>;
  const draft = ed.selection.kind === "asset" && ed.assetDraft?.assetId === ed.selection.assetId ? ed.assetDraft.params : undefined;
  const { title, docs } = docsFor(ed.selection, state, library, draft);
  const doc = docs.find((d) => d.key === pick) ?? docs[0]!;
  const copy = () => {
    void navigator.clipboard?.writeText(doc.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); }).catch(() => undefined);
  };
  return (
    <div className="code-panel">
      <div className="code-head">
        <FileCode2 size={13} className="muted" />
        <span className="code-title" title={title}>{title}</span>
        <button className="icon-btn" title="Copy code" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>
      </div>
      {docs.length > 1 && (
        <div className="code-files" role="tablist">
          {docs.map((d) => <button key={d.key} role="tab" aria-selected={d === doc} className={d === doc ? "on" : ""} onClick={() => setPick(d.key)}>{d.label}</button>)}
        </div>
      )}
      <div className="code-path mono" title={doc.path}>{doc.path}</div>
      {doc.note && <div className="code-note">{doc.note}</div>}
      <div className="code-scroll"><CodeView code={doc.code} /></div>
    </div>
  );
}
