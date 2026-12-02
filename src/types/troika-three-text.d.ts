declare module "troika-three-text" {
  import type { Color, Material, Mesh } from "three";

  export class Text extends Mesh {
    text: string;
    font: string | null;
    fontSize: number;
    color: Color | string | number;
    anchorX: number | "left" | "center" | "right";
    anchorY: number | "top" | "top-baseline" | "middle" | "bottom-baseline" | "bottom";
    outlineWidth: number | string;
    outlineColor: Color | string | number;
    fillOpacity: number;
    depthOffset: number;
    material: Material;
    sync(callback?: () => void): void;
    dispose(): void;
  }

  export class BatchedText extends Text {
    addText(text: Text): void;
    removeText(text: Text): void;
  }

  export function preloadFont(options: { font?: string; characters?: string }, callback: () => void): void;
}
