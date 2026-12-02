import * as THREE from "three";

import type { Status } from "@/lib/domain";

/** Plot top colours (sRGB). Soft tints keep labels readable on every status. */
export const STATUS_FILL: Record<Status, string> = {
  available: "#a8dbb2",
  reserved: "#f4d58e",
  booked: "#a9c7f0",
  sold: "#eea7a2",
  blocked: "#cdcac4",
};

export const BLOCK_FILL = ["#f1c9a5", "#bfd8ea", "#d8e7b8", "#e8c6da", "#cbc6ec", "#f2e2a8", "#b9e0d3", "#efbcbc", "#d2dade", "#e5cfb6", "#c8e2a9", "#b6c9e6"];

export const SCENE = {
  sky: "#eef1ee",
  ground: "#dfd6c3",
  site: "#ece3d0",
  road: "#5b6068",
  park: "#93c47d",
  wall: "#cdbd9f",
  outline: "#6f6150",
  label: "#3f3527",
  labelDim: "#b3aa9c",
  dim: "#dad5cc",
};

export const tmpColor = new THREE.Color();
export const dimColor = new THREE.Color(SCENE.dim);
export const white = new THREE.Color("#ffffff");
