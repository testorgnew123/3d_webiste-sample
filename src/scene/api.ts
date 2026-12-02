// Imperative bridge between DOM UI and the 3D camera rig.

export interface CameraPose {
  target: [number, number]; // layout metres
  azimuthDeg?: number;
  polarDeg?: number;
  distance?: number;
}

export interface SceneApi {
  flyToPlot(no: string): void;
  clearFocus(): void;
  home(animate?: boolean): void;
  setMode(mode: "3d" | "2d"): Promise<void>;
  flyTo(pose: CameraPose): Promise<void>;
  zoom(factor: number): void;
  northUp(): void;
  /** Current camera as a pose (used by the admin "capture camera" button). */
  capture(): CameraPose | null;
}

export const sceneApi: { current: SceneApi | null } = { current: null };

/** Compass listeners get the on-screen bearing of north in degrees. */
export const compassListeners = new Set<(deg: number) => void>();
