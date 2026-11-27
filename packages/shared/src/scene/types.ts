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

/**
 * Where a layer lives.
 * - "world": code-3D object in the scene; moves in perspective when the camera moves (e.g. Earth).
 * - "screen": 2D layer locked to the camera frame; never distorted by camera moves (titles, shapes,
 *   labels). Units are pixels of a 1080-px-tall frame, origin at the frame centre, +y up.
 */
export type Space = "world" | "screen";

/** Which library asset an object/background/motion came from (copy-on-use record). */
export interface LibraryRef {
  id: string;
  version: string;
}

export interface ObjectDoc {
  id: string;
  name: string;
  /** Code implementation id (packages/engine/src/assets). */
  asset: string;
  params: Params;
  space: Space;
  transform: Transform;
  tracks: Partial<Record<TransformProp, Key<Vec3>[]>>;
  /** Manual edits are locked: AI agents must not change this object (v0.5+). */
  locked: boolean;
  visible: boolean;
  library?: LibraryRef;
}

export interface BackgroundDoc {
  asset: string;
  params: Params;
  /** Locked to the camera (stays still on screen when the camera moves). Default true. */
  locked: boolean;
  library?: LibraryRef;
}

/** A camera movement: a code asset (dolly, orbit, …) with parameters, applied on top of the camera pose. */
export interface MotionDoc {
  asset: string;
  params: Params;
  library?: LibraryRef;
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
  /** Field of view in degrees (smaller = zoomed in). */
  fov: number;
  /** Roll around the viewing axis, degrees. */
  roll: number;
  tracks: Partial<Record<CameraProp, Key<Vec3>[]>>;
  /** Camera movement code asset, or null. */
  motion: MotionDoc | null;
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
  /** Folder where exported videos are saved (chosen once, changeable). Empty = ask on first export. */
  exportDir?: string;
}

/** A reviewed library asset: a code implementation (`base`) + parameter preset + metadata. */
export type AssetStatus = "review" | "approved" | "rejected";
export interface LibraryAsset {
  id: string;
  name: string;
  description: string;
  category: string;
  subcategory: string;
  tags: string[];
  base: string;
  params: Params;
  version: string;
  parentId: string | null;
  source: "builtin" | "user" | "promoted" | "ai";
  status: AssetStatus;
  rating: number | null;
  reviewNotes: string;
  rejectionReason: string;
  thumbnail: boolean;
  createdAt: string;
  updatedAt: string;
  /** v0.5: the asset is its own code (made by AI), not a preset of a built-in. */
  hasCode?: boolean;
  /** v0.5 similarity check: closest library assets (best first). */
  similar?: SimilarRef[];
  /** Perceptual hash of the thumbnail (16 hex chars), for the visual part of the similarity check. */
  phash?: string | null;
}

export interface SimilarRef { id: string; score: number; text: number; code: number; params: number; visual: number | null }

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
  /** v0.6: the look of the whole video (Plan tab → Theme). */
  theme?: import("./theme").Theme;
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
