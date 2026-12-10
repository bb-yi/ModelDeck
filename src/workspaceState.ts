import type { Appearance } from "./matcap";

export type WorkspaceLayout = "3d" | "split" | "2d";
export type ImageView = "both" | "uv" | "texture";
export type ShadingGroup = "material" | "solid" | "matcap";

export interface ImagePanelState {
  layout: WorkspaceLayout;
  view: ImageView;
  texture?: string;
  requestId: number;
}

export const defaultSplitRatio = 0.5;
export const minSplitRatio = 0.25;
export const maxSplitRatio = 0.75;

export function clampSplitRatio(ratio: number) {
  if (!Number.isFinite(ratio)) return defaultSplitRatio;
  return Math.min(maxSplitRatio, Math.max(minSplitRatio, ratio));
}

export function openImageWorkspace(
  current: ImagePanelState,
  view: ImageView,
  texture?: string,
): ImagePanelState {
  return {
    layout: current.layout === "3d" ? "split" : current.layout,
    view,
    texture,
    requestId: current.requestId + 1,
  };
}

export function setWorkspaceLayout(
  current: ImagePanelState,
  layout: WorkspaceLayout,
): ImagePanelState {
  if (layout === "3d") {
    return {
      ...current,
      layout: "3d",
      texture: undefined,
    };
  }
  return {
    ...current,
    layout,
    view: current.layout === "3d" ? "both" : current.view,
  };
}

export function toggleSplitMaximize(current: ImagePanelState): ImagePanelState {
  if (current.layout === "3d") return current;
  return {
    ...current,
    layout: current.layout === "2d" ? "split" : "2d",
  };
}

export function closeImageWorkspace(current: ImagePanelState): ImagePanelState {
  return {
    ...current,
    layout: "3d",
    texture: undefined,
  };
}

export function shouldShowAnimationBar(clipCount: number) {
  return clipCount > 0;
}

export function shouldShowUvLayerSelect(layers: readonly string[]) {
  return layers.length > 1;
}

export function getShadingGroup(mode: Appearance): ShadingGroup {
  if (mode === "material") return "material";
  if (mode === "clay" || mode === "pearl" || mode === "metal") return "matcap";
  return "solid";
}

export function selectShadingGroup(
  current: Appearance,
  group: ShadingGroup,
): Appearance {
  if (group === "material") return "material";
  if (group === "matcap") {
    return getShadingGroup(current) === "matcap" ? current : "clay";
  }
  return getShadingGroup(current) === "solid" ? current : "solid";
}

export function hasContextualShadingControls(mode: Appearance, wire: boolean) {
  return mode !== "material" || wire;
}

export function resolveObjectSelection(
  currentSelected: string,
  clickedUuid: string,
) {
  if (!clickedUuid) return "";
  return currentSelected === clickedUuid ? "" : clickedUuid;
}

export function textureBasename(rawName: string) {
  const normalized = rawName.trim().replaceAll("\\", "/");
  const segments = normalized.split("/").filter(Boolean);
  return segments.at(-1) ?? rawName.trim();
}

export function formatTextureLabel(rawName: string, maxLength = 26) {
  const base = textureBasename(rawName);
  if (base.length <= maxLength || maxLength < 10) return base;

  const leadLength = Math.min(6, Math.max(3, Math.floor(maxLength * 0.24)));
  const tailBudget = maxLength - leadLength - 1;
  let tail = base.slice(-tailBudget);

  // Snap the tail start to a nearby delimiter so distinguishing suffixes stay intact.
  const delimiterOffset = tail.slice(0, 4).search(/[_\-. ]/);
  if (delimiterOffset > 0 && tail.length - delimiterOffset >= 12) {
    tail = tail.slice(delimiterOffset);
  }

  let lead = base.slice(0, leadLength);
  if (lead.endsWith("_") || lead.endsWith("-")) {
    lead = lead.slice(0, -1);
  }
  return `${lead}…${tail}`;
}
