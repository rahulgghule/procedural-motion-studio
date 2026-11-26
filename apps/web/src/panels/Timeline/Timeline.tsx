import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Clapperboard, Diamond, Mic, Music, Plus, Upload, Video } from "lucide-react";
import { EASES, SCENE_TEMPLATES, getAssetDef, type Params, type AudioClip, type AudioTrack, type Key, type Vec3 } from "@pms/shared";
import { useEditor } from "../../editor/EditorContext";
import { timecode } from "../../lib/timecode";
import {
  deleteClip, moveKey, moveScene, setCameraMotion, setKeyEase, setMotionParams, setSceneDuration, trimClipEnd, trimClipStart, updateClip, type KeyOwner,
} from "../../project/ops";
import { useProject } from "../../project/ProjectContext";
import { useContextMenu } from "../../ui/ContextMenu";
import { MenuList } from "../../ui/MenuList";
import { Popover } from "../../ui/Popover";

/** Window-level drag helper: calls onMove with the x offset (px) after a 3 px threshold. */
function startDrag(e: React.PointerEvent, onMove: (dx: number) => void, onEnd?: (moved: boolean, dx: number) => void) {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  const x0 = e.clientX;
  let moved = false;
  let last = 0;
  const move = (ev: PointerEvent) => {
    last = ev.clientX - x0;
    if (!moved && Math.abs(last) < 3) return;
    moved = true;
    onMove(last);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.classList.remove("resizing-x");
    onEnd?.(moved, last);
  };
  document.body.classList.add("resizing-x");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

const EASE_LABEL: Record<string, string> = { linear: "Linear", easeIn: "Ease in", easeOut: "Ease out", easeInOut: "Ease in-out", step: "Hold (step)" };

interface KeyRow { id: string; label: string; sceneId: string; sceneStart: number; owner: KeyOwner; keys: Key<Vec3>[] }

/** Multi-scene timeline: scene clips, keyframe rows for the selection, voice and music tracks. */
export function Timeline() {
  const ed = useEditor();
  const store = useProject();
  const openMenu = useContextMenu();
  const s = ed.project;
  const areaRef = useRef<HTMLDivElement>(null);
  const [areaW, setAreaW] = useState(800);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [fileDrop, setFileDrop] = useState<AudioTrack | null>(null);

  // Measure once the area exists (it isn't rendered while the project is loading).
  const loaded = !!s;
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAreaW(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [loaded]);

  if (!s) return <div className="tl"><div className="empty-hint" style={{ padding: 12 }}>Loading…</div></div>;

  const span = Math.max(ed.total, 1);
  const pps = (areaW - 8) / span;
  const x = (t: number) => t * pps;
  const snap = (t: number) => Math.round(t * ed.fps) / ed.fps;
  const timeAt = (clientX: number) => {
    const r = areaRef.current!.getBoundingClientRect();
    return Math.min(Math.max(0, (clientX - r.left) / pps), ed.total);
  };

  const major = [1, 2, 5, 10, 15, 30, 60, 120].find((v) => v * pps >= 56) ?? 300;
  const sub = major * pps >= 120 ? 4 : major * pps >= 60 ? 2 : 1;
  const ticks: { t: number; major: boolean }[] = [];
  for (let i = 0; i * (major / sub) <= span + 1e-6; i++) ticks.push({ t: i * (major / sub), major: i % sub === 0 });

  // Keyframe rows for the current selection.
  const sel = ed.selection;
  const rows: KeyRow[] = [];
  if (sel.kind === "object" || (sel.kind === "key" && sel.owner.kind === "object")) {
    const sceneId = sel.sceneId;
    const objectId = sel.kind === "object" ? sel.objectId : (sel.owner as { objectId: string }).objectId;
    const o = s.scenes[sceneId]?.objects.find((x) => x.id === objectId);
    const slot = ed.layout.find((l) => l.id === sceneId);
    if (o && slot) for (const prop of ["position", "rotation", "scale"] as const) {
      rows.push({ id: prop, label: `${o.name} · ${prop}`, sceneId, sceneStart: slot.start, owner: { kind: "object", objectId, prop }, keys: o.tracks[prop] ?? [] });
    }
  } else if (sel.kind === "scene" || sel.kind === "camera" || (sel.kind === "key" && sel.owner.kind === "camera")) {
    const sceneId = sel.sceneId;
    const sc = s.scenes[sceneId];
    const slot = ed.layout.find((l) => l.id === sceneId);
    if (sc && slot) for (const prop of ["position", "target"] as const) {
      rows.push({ id: `cam-${prop}`, label: `Camera · ${prop === "target" ? "look at" : prop}`, sceneId, sceneStart: slot.start, owner: { kind: "camera", prop }, keys: sc.camera.tracks[prop] ?? [] });
    }
  }

  const clipsOn = (track: AudioTrack) => s.project.audio.filter((c) => c.track === track);
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    ed.seek(snap(timeAt(e.clientX)));
    const move = (ev: PointerEvent) => ed.seek(snap(timeAt(ev.clientX)));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const sceneHead = (label: string, icon: ReactNode, extra?: ReactNode, cls = "", key = label) => (
    <div key={key} className={`tl-head ${cls}`} title={label}>{icon}<span className="tl-head-label">{label}</span>{extra}</div>
  );

  return (
    <div className="tl">
      <div className="tl-toolbar">
        <span className="timecode mono">{timecode(ed.time, ed.fps)}</span>
        <span className="muted mono tl-total">/ {timecode(ed.total, ed.fps)}</span>
        <div className="spacer" />
        <Popover buttonClassName="btn tl-btn" width={250} button={<><Plus size={13} /> Scene</>} title="Add scene after the current one">
          {(close) => <MenuList close={close} items={Object.entries(SCENE_TEMPLATES).map(([k, t]) => ({ label: t.label, hint: t.hint, onClick: () => ed.actions.addScene(k) }))} />}
        </Popover>
        <Popover buttonClassName="btn tl-btn" width={200} button={<><Upload size={13} /> Audio</>} title="Import audio at the playhead">
          {(close) => <MenuList close={close} items={[
            { label: "Voiceover…", icon: Mic, onClick: () => ed.actions.importAudio("voice") },
            { label: "Music…", icon: Music, onClick: () => ed.actions.importAudio("music") },
          ]} />}
        </Popover>
        <span className="muted tl-fps">{ed.fps} fps</span>
      </div>
      <div className="tl-grid">
        <div className="tl-heads">
          <div className="tl-head ruler" />
          {sceneHead("Scenes", <Clapperboard size={13} strokeWidth={1.75} />, undefined, "scenes")}
          {sceneHead("Camera move", <Video size={13} strokeWidth={1.75} />, undefined, "camera", "cam-row")}
          {rows.map((r) => sceneHead(r.label, r.owner.kind === "camera" ? <Camera size={12} /> : <Diamond size={11} />, undefined, "keys", r.id))}
          {sceneHead("Voice", <Mic size={13} strokeWidth={1.75} />, undefined, "audio voice")}
          {sceneHead("Music", <Music size={13} strokeWidth={1.75} />, undefined, "audio music")}
        </div>

        <div className="tl-area" ref={areaRef}>
          <div className="tl-ruler mono" onPointerDown={scrub}>
            {ticks.map((k) => (
              <div key={k.t} className={`tl-tick ${k.major ? "major" : ""}`} style={{ left: x(k.t) }}>{k.major ? `${Math.round(k.t)}s` : ""}</div>
            ))}
          </div>

          {/* Scenes */}
          <div className="tl-track scenes" onPointerDown={scrub}>
            {ed.layout.map((slot) => {
              const sc = s.scenes[slot.id]!;
              const selected = (sel.kind === "scene" || sel.kind === "camera") && sel.sceneId === slot.id;
              return (
                <div key={slot.id} className={`tl-clip scene ${selected ? "selected" : ""}`}
                  style={{ left: x(slot.start), width: Math.max(4, x(slot.duration) - 2), background: slot.index % 2 ? "var(--clip-scene-b)" : "var(--clip-scene-a)" }}
                  onPointerDown={(e) => {
                    const frozen = pps;
                    startDrag(e, (dx) => {
                      const tNow = slot.start + slot.duration / 2 + dx / frozen;
                      setDropIndex(ed.layout.filter((l) => l.id !== slot.id && (l.start + l.end) / 2 < tNow).length);
                    }, (moved, dx) => {
                      setDropIndex(null);
                      if (moved) {
                        const tNow = slot.start + slot.duration / 2 + dx / frozen;
                        const to = ed.layout.filter((l) => l.id !== slot.id && (l.start + l.end) / 2 < tNow).length;
                        store.apply((st) => moveScene(st, slot.id, to));
                      } else {
                        ed.select({ kind: "scene", sceneId: slot.id });
                        if (ed.time < slot.start || ed.time >= slot.end) ed.seek(slot.start);
                      }
                    });
                  }}
                  onDoubleClick={() => void ed.actions.renameScene(slot.id)}
                  onContextMenu={(e) => {
                    ed.select({ kind: "scene", sceneId: slot.id });
                    openMenu(e, [
                      { label: "Rename…", onClick: () => void ed.actions.renameScene(slot.id) },
                      { label: "Duplicate", onClick: () => ed.actions.duplicateScene(slot.id) },
                      { label: "Move left", disabled: slot.index === 0, onClick: () => store.apply((st) => moveScene(st, slot.id, slot.index - 1)) },
                      { label: "Move right", disabled: slot.index === ed.layout.length - 1, onClick: () => store.apply((st) => moveScene(st, slot.id, slot.index + 1)) },
                      "sep",
                      { label: "Delete scene", danger: true, disabled: ed.layout.length <= 1, onClick: () => void ed.actions.deleteScene(slot.id) },
                    ]);
                  }}
                  title={`${sc.name} · ${slot.duration.toFixed(2)} s · drag to reorder, drag the right edge to change length`}
                >
                  <span className="tl-clip-name">{slot.index + 1}. {sc.name}</span>
                  <span className="tl-clip-meta mono">{slot.duration.toFixed(1)}s</span>
                  <span className="tl-handle right" title="Drag to change scene length"
                    onPointerDown={(e) => {
                      const frozen = pps;
                      const d0 = slot.duration;
                      startDrag(e, (dx) => store.apply((st) => setSceneDuration(st, slot.id, snap(d0 + dx / frozen)), `trim:${slot.id}`));
                    }} />
                </div>
              );
            })}
            {dropIndex !== null && (
              <div className="tl-drop" style={{ left: x(ed.layout[dropIndex]?.start ?? ed.total) }} />
            )}
          </div>

          {/* Camera movement clips (code asset params start/duration) */}
          <div className="tl-track camera" onPointerDown={scrub}>
            {ed.layout.map((slot) => {
              const sc = s.scenes[slot.id]!;
              const m = sc.camera.motion;
              const camSel = sel.kind === "camera" && sel.sceneId === slot.id;
              const selectCam = () => { ed.select({ kind: "camera", sceneId: slot.id }); if (ed.time < slot.start || ed.time >= slot.end) ed.seek(slot.start); };
              const lane = (
                <div key={`lane-${slot.id}`} className={`tl-cam-lane ${camSel ? "selected" : ""}`} style={{ left: x(slot.start), width: Math.max(4, x(slot.duration) - 2) }}
                  title={`${sc.name}: click to select the camera`} onPointerDown={(e) => { e.stopPropagation(); selectCam(); }}
                  onContextMenu={(e) => { selectCam(); openMenu(e, [{ label: m ? "Remove camera move" : "No camera move (add one in the Inspector)", disabled: !m, danger: !!m, onClick: () => store.apply((st) => setCameraMotion(st, slot.id, null)) }]); }} />
              );
              if (!m) return lane;
              const start = Number(m.params.start ?? 0);
              const dur = Number(m.params.duration ?? sc.duration);
              const visible = Math.max(0.05, Math.min(dur, sc.duration - start));
              const name = getAssetDef(m.asset)?.name ?? m.asset;
              const drag = (e: React.PointerEvent, mode: "move" | "left" | "right") => {
                e.stopPropagation();
                const frozen = pps;
                const s0 = start, d0 = dur;
                startDrag(e, (dx) => {
                  const dt = snap(dx / frozen);
                  const patch: Params = mode === "move" ? { start: Math.max(0, Math.min(sc.duration - 0.1, s0 + dt)) }
                    : mode === "left" ? (() => { const ns = Math.max(0, Math.min(s0 + d0 - 0.1, s0 + dt)); return { start: ns, duration: d0 - (ns - s0) }; })()
                    : { duration: Math.max(0.1, d0 + dt) };
                  store.apply((st) => setMotionParams(st, slot.id, patch), `mclip:${slot.id}:${mode}`);
                }, (moved) => { if (!moved) selectCam(); });
              };
              return [lane, (
                <div key={`mo-${slot.id}`} className={`tl-clip motion ${camSel ? "selected" : ""}`} style={{ left: x(slot.start + start), width: Math.max(6, x(visible) - 2) }}
                  title={`${name} · starts ${start.toFixed(2)} s · ${dur.toFixed(2)} s · drag to move, drag edges to trim`}
                  onPointerDown={(e) => drag(e, "move")}>
                  <span className="tl-handle left" onPointerDown={(e) => drag(e, "left")} />
                  <span className="tl-clip-name">{name}</span>
                  <span className="tl-handle right" onPointerDown={(e) => drag(e, "right")} />
                </div>
              )];
            })}
          </div>

          {/* Keyframe rows */}
          {rows.map((r) => {
            const slot = ed.layout.find((l) => l.id === r.sceneId)!;
            return (
              <div key={r.id} className="tl-track keys" onPointerDown={scrub}>
                <div className="tl-key-range" style={{ left: x(slot.start), width: x(slot.duration) }} />
                {r.keys.map((k, i) => {
                  const selected = sel.kind === "key" && sel.sceneId === r.sceneId && sel.index === i && sel.owner.prop === r.owner.prop &&
                    sel.owner.kind === r.owner.kind;
                  return (
                    <button key={`${i}-${k.t}`} className={`tl-key ${selected ? "selected" : ""} ${k.ease === "step" ? "step" : ""}`}
                      style={{ left: x(r.sceneStart + k.t) }} title={`${k.t.toFixed(2)} s · ${EASE_LABEL[k.ease]}`}
                      onPointerDown={(e) => {
                        const frozen = pps;
                        let idx = i;
                        const t0 = k.t;
                        startDrag(e, (dx) => {
                          let next = idx;
                          store.apply((st) => { const m = moveKey(st, r.sceneId, r.owner, idx, snap(t0 + dx / frozen)); next = m.index; return m.state; }, `key:${r.id}`);
                          idx = next;
                          ed.select({ kind: "key", sceneId: r.sceneId, owner: r.owner, index: idx });
                        }, (moved) => {
                          if (!moved) { ed.select({ kind: "key", sceneId: r.sceneId, owner: r.owner, index: i }); ed.seek(r.sceneStart + k.t); }
                        });
                      }}
                      onContextMenu={(e) => {
                        ed.select({ kind: "key", sceneId: r.sceneId, owner: r.owner, index: i });
                        openMenu(e, [
                          { section: "Easing to next key" },
                          ...EASES.map((ea) => ({ label: EASE_LABEL[ea]!, checked: k.ease === ea, onClick: () => store.apply((st) => setKeyEase(st, r.sceneId, r.owner, i, ea)) })),
                          "sep",
                          { label: "Delete keyframe", shortcut: "Del", danger: true, onClick: () => ed.actions.deleteSelection() },
                        ]);
                      }}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Audio tracks */}
          {(["voice", "music"] as const).map((track) => (
            <div key={track} className={`tl-track audio ${fileDrop === track ? "drop" : ""}`} onPointerDown={scrub}
              onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setFileDrop(track); } }}
              onDragLeave={() => setFileDrop(null)}
              onDrop={(e) => {
                setFileDrop(null);
                const f = e.dataTransfer.files[0];
                if (!f) return;
                e.preventDefault();
                const start = snap(timeAt(e.clientX));
                void store.importAudio(f, track, start).then((id) => id && ed.select({ kind: "audio", clipId: id }));
              }}>
              {clipsOn(track).length === 0 && (
                <button className="tl-empty-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => ed.actions.importAudio(track)}>
                  <Upload size={12} /> Import {track === "voice" ? "voiceover" : "music"} or drop a file here
                </button>
              )}
              {clipsOn(track).map((c) => (
                <AudioClipView key={c.id} c={c} left={x(c.start)} width={Math.max(6, x(c.duration))} pps={pps} snap={snap}
                  selected={sel.kind === "audio" && sel.clipId === c.id}
                  onSelect={() => ed.select({ kind: "audio", clipId: c.id })}
                  onContext={(e) => {
                    ed.select({ kind: "audio", clipId: c.id });
                    openMenu(e, [
                      { label: track === "voice" ? "Move to music track" : "Move to voice track", onClick: () => store.apply((st) => updateClip(st, c.id, { track: track === "voice" ? "music" : "voice" })) },
                      { label: "Snap start to playhead", onClick: () => store.apply((st) => updateClip(st, c.id, { start: snap(ed.time) })) },
                      "sep",
                      { label: "Delete clip", danger: true, shortcut: "Del", onClick: () => { store.apply((st) => deleteClip(st, c.id)); ed.select({ kind: "none" }); } },
                    ]);
                  }}
                />
              ))}
            </div>
          ))}

          <div className="tl-playhead" style={{ left: x(ed.time) }} />
        </div>
      </div>
    </div>
  );
}

function AudioClipView(props: {
  c: AudioClip; left: number; width: number; pps: number; snap: (t: number) => number; selected: boolean;
  onSelect: () => void; onContext: (e: React.MouseEvent) => void;
}) {
  const store = useProject();
  const { c, pps, snap } = props;
  const n = c.peaks.length;
  const i0 = n ? Math.floor((c.offset / c.sourceDuration) * n) : 0;
  const i1 = n ? Math.max(i0 + 1, Math.ceil(((c.offset + c.duration) / c.sourceDuration) * n)) : 0;
  const slice = c.peaks.slice(i0, i1);
  const path = slice.map((p, i) => `M${i + 0.5} ${50 - p * 46}V${50 + p * 46}`).join("");
  const fi = (c.fadeIn / c.duration) * slice.length;
  const fo = (c.fadeOut / c.duration) * slice.length;
  return (
    <div className={`tl-clip audio ${c.track} ${props.selected ? "selected" : ""}`} style={{ left: props.left, width: props.width }}
      title={`${c.name} · ${c.duration.toFixed(2)} s · drag to move, drag edges to trim`}
      onPointerDown={(e) => {
        const s0 = c.start;
        startDrag(e, (dx) => store.apply((st) => updateClip(st, c.id, { start: snap(s0 + dx / pps) }), `amove:${c.id}`), () => props.onSelect());
      }}
      onContextMenu={props.onContext}>
      <svg className="wave" viewBox={`0 0 ${Math.max(1, slice.length)} 100`} preserveAspectRatio="none" aria-hidden="true">
        <path d={path} />
        {fi > 0 && <polygon points={`0,0 ${fi},0 0,100`} className="fade" />}
        {fo > 0 && <polygon points={`${slice.length},0 ${slice.length - fo},0 ${slice.length},100`} className="fade" />}
      </svg>
      <span className="tl-clip-name">{c.name}</span>
      <span className="tl-handle left" onPointerDown={(e) => { const s0 = c.start; startDrag(e, (dx) => store.apply((st) => trimClipStart(st, c.id, snap(s0 + dx / pps)), `atrimL:${c.id}`)); }} />
      <span className="tl-handle right" onPointerDown={(e) => { const d0 = c.duration; startDrag(e, (dx) => store.apply((st) => trimClipEnd(st, c.id, snap(d0 + dx / pps)), `atrimR:${c.id}`)); }} />
    </div>
  );
}
