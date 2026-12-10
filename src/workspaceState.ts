import type { Appearance } from "./matcap";

export type WorkspaceLayout = "3d" | "split" | "2d";
export type ImageView = "both" | "uv" | "texture";
export type ShadingGroup = "material" | "solid" | "matcap" | "uv-checker" | "attribute";

export type AttributeMode = "color" | "normal" | "position" | "uv" | "custom";
export type ColorChannel = "rgb" | "r" | "g" | "b" | "a";
export type VectorChannel = "rgb" | "x" | "y" | "z";
export type CustomChannel = "rgb" | "x" | "y" | "z" | "w";
export type NormalSpace = "world" | "local" | "view" | "tangent";
export type PositionSpace = "bounds" | "world" | "local";
export const uvAttributeModes = [
  { value: "rg", label: "RG 坐标" },
  { value: "u", label: "U 分量" },
  { value: "v", label: "V 分量" },
] as const;

export interface AttributeConfig {
  mode: AttributeMode;
  colorChannel: ColorChannel;
  normalSpace: NormalSpace;
  normalChannel: VectorChannel;
  positionSpace: PositionSpace;
  positionChannel: VectorChannel;
  uvLayer: string;
  uvMode: (typeof uvAttributeModes)[number]["value"];
  customAttribute: string;
  customChannel: CustomChannel;
}

export const defaultAttributeConfig: AttributeConfig = {
  mode: "color",
  colorChannel: "rgb",
  normalSpace: "world",
  normalChannel: "rgb",
  positionSpace: "bounds",
  positionChannel: "rgb",
  uvLayer: "uv",
  uvMode: "rg",
  customAttribute: "",
  customChannel: "rgb",
};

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

export function resolveUvLayer(layers: readonly string[], requested: string) {
  return layers.includes(requested) ? requested : layers[0] ?? "";
}

export const uvCheckerTextureId = "uv-checker";

export function resolveImageTexture<T extends { texture: { uuid: string } }>(
  textures: readonly T[],
  preferChecker: boolean,
  requested?: string,
) {
  if (requested === uvCheckerTextureId) return uvCheckerTextureId;
  const texture = requested && textures.find((item) => item.texture.uuid === requested);
  if (texture) return texture;
  return preferChecker ? uvCheckerTextureId : textures[0] ?? uvCheckerTextureId;
}

export function getShadingGroup(mode: Appearance): ShadingGroup {
  if (mode === "material") return "material";
  if (mode === "uv-checker") return "uv-checker";
  if (mode === "attribute") return "attribute";
  if (mode === "clay" || mode === "pearl" || mode === "metal") return "matcap";
  return "solid";
}

export function selectShadingGroup(
  current: Appearance,
  group: ShadingGroup,
): Appearance {
  if (group === "material") return "material";
  if (group === "uv-checker") return "uv-checker";
  if (group === "attribute") return "attribute";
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

export function commonPrefixLength(names: readonly string[]) {
  if (names.length < 2) return 0;
  let prefix = names[0];
  for (let i = 1; i < names.length && prefix.length > 0; i++) {
    const current = names[i];
    let j = 0;
    const limit = Math.min(prefix.length, current.length);
    while (j < limit && prefix[j] === current[j]) j++;
    prefix = prefix.slice(0, j);
  }
  return prefix.length;
}

export function formatObjectLabels(
  names: readonly string[],
  maxLength = 18,
): string[] {
  const trimmed = names.map((name) => name.trim());
  const sharedLen = commonPrefixLength(trimmed);
  const needsCompact = trimmed.some((name) => name.length > maxLength);

  if (trimmed.length >= 2 && sharedLen >= 6 && needsCompact) {
    // Keep a short recognizable head of the shared prefix plus the unique tail.
    const headLen = Math.min(5, Math.max(3, Math.floor(maxLength * 0.28)));
    return trimmed.map((name) => {
      if (name.length <= maxLength) return name;
      let suffix = name.slice(sharedLen);
      // Include a small anchor before the diff point if it's after a delimiter or digits.
      let anchorStart = sharedLen;
      while (
        anchorStart > headLen + 2 &&
        sharedLen - anchorStart < 3 &&
        !/[_\-. /]/.test(name[anchorStart - 1])
      ) {
        anchorStart--;
      }
      if (
        anchorStart > headLen + 1 &&
        /[_\-. /]/.test(name[anchorStart - 1])
      ) {
        anchorStart--;
      }
      suffix = name.slice(anchorStart);
      const tailBudget = Math.max(8, maxLength - headLen - 1);
      if (suffix.length > tailBudget) {
        suffix = suffix.slice(-tailBudget);
      }
      let head = name.slice(0, headLen);
      if (head.endsWith("_") || head.endsWith("-")) head = head.slice(0, -1);
      return `${head}…${suffix}`;
    });
  }

  return trimmed.map((name) => {
    if (name.length <= maxLength || maxLength < 10) return name;
    const headLen = Math.min(5, Math.max(3, Math.floor(maxLength * 0.28)));
    const tailBudget = maxLength - headLen - 1;
    let tail = name.slice(-tailBudget);
    const delimiterOffset = tail.slice(0, 3).search(/[_\-. ]/);
    if (delimiterOffset > 0 && tail.length - delimiterOffset >= 8) {
      tail = tail.slice(delimiterOffset);
    }
    let head = name.slice(0, headLen);
    if (head.endsWith("_") || head.endsWith("-")) head = head.slice(0, -1);
    return `${head}…${tail}`;
  });
}

export function attributeConfigForGeometryAttribute(
  current: AttributeConfig,
  attributeName: string,
): AttributeConfig {
  if (attributeName === "color") {
    return { ...current, mode: "color" };
  }
  if (attributeName === "normal") {
    return { ...current, mode: "normal", normalSpace: "world" };
  }
  if (attributeName === "tangent") {
    return { ...current, mode: "normal", normalSpace: "tangent" };
  }
  if (attributeName === "position") {
    return { ...current, mode: "position", positionSpace: "bounds" };
  }
  if (/^uv\d*$/.test(attributeName)) {
    return { ...current, mode: "uv", uvLayer: attributeName };
  }
  return {
    ...current,
    mode: "custom",
    customAttribute: attributeName,
  };
}
