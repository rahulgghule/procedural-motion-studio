/**
 * Scene and project documents (v0.2). These are the data saved in
 * studio-data/projects/<id>/ — see PROJECT.md §11 for the folder layout.
 */

export type Vec3 = [number, number, number];
export type Ease = "linear" | "easeIn" | "easeOut" | "easeInOut" | "step";
export const EASES: Ease[] = ["linear", "easeIn", "easeOut", "easeInOut", "step"];

/** A keyframe. `ease` shapes the segment from this key to the next one. */
export interface Key<V> {
  t: number;
  v: V;
  ease: Ease;
}

export type TransformProp = "position" | "rotation" | "scale";
export const TRANSFORM_PROPS: TransformProp[] = ["position", "rotation", "scale"];

export interface Transform {
  position: Vec3;
  /** Euler angles in radians (XYZ). The UI shows degrees. */
  rotation: Vec3;
  scale: Vec3;
}

export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

export interface ObjectDoc {
  id: string;
  name: string;
  /** Built-in asset id (v0.2) — library assets from v0.3. */
  asset: string;
  params: Params;
  transform: Transform;
  tracks: Partial<Record<TransformProp, Key<Vec3>[]>>;
  /** Manual edits are locked: AI agents must not change this object (v0.5+). */
  locked: boolean;
  visible: boolean;
}

export interface BackgroundDoc {
  asset: string;
  params: Params;
}

export interface LightingDoc {
  sunAzimuth: number; // degrees
  sunElevation: number; // degrees
  sunIntensity: number;
  ambient: number;
  color: string;
}

export type CameraProp = "position" | "target";
export interface CameraDoc {
  position: Vec3;
  target: Vec3;
  fov: number;
  tracks: Partial<Record<CameraProp, Key<Vec3>[]>>;
}

export interface ParticlesDoc {
  enabled: boolean;
  asset: string;
  params: Params;
}

/** A whole scene in memory. On disk it is split into part files (scene.json, background.json, …). */
export interface SceneDoc {
  id: string;
  name: string;
  duration: number;
  seed: number;
  background: BackgroundDoc;
  camera: CameraDoc;
  lighting: LightingDoc;
  particles: ParticlesDoc;
  objects: ObjectDoc[];
}

export type AudioTrack = "voice" | "music";
export interface AudioClip {
  id: string;
  name: string;
  /** Path relative to the project folder, e.g. "audio/voice-01.mp3". */
  file: string;
  track: AudioTrack;
  /** Timeline position (s). */
  start: number;
  /** Trim-in: where in the source file the clip starts (s). */
  offset: number;
  /** Length on the timeline (s). */
  duration: number;
  sourceDuration: number;
  /** 0–2 (1 = original level). */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Waveform peaks 0–1 for drawing. */
  peaks: number[];
}

export interface OutputSettings {
  resolution: "720p" | "1080p" | "1440p" | "2160p";
  aspect: "16:9" | "9:16" | "1:1";
  fps: number;
}

export interface ProjectDoc {
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  output: OutputSettings;
  /** Scene ids in timeline order. */
  scenes: string[];
  audio: AudioClip[];
}

/** What the editor holds and the server saves. */
export interface ProjectState {
  project: ProjectDoc;
  scenes: Record<string, SceneDoc>;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  scenes: number;
}
