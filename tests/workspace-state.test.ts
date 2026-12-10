import test from "node:test";
import assert from "node:assert/strict";
import {
  clampSplitRatio,
  closeImageWorkspace,
  defaultSplitRatio,
  formatTextureLabel,
  getShadingGroup,
  hasContextualShadingControls,
  openImageWorkspace,
  resolveImageTexture,
  resolveObjectSelection,
  selectShadingGroup,
  setWorkspaceLayout,
  shouldShowAnimationBar,
  shouldShowUvLayerSelect,
  textureBasename,
  toggleSplitMaximize,
  uvAttributeModes,
  uvCheckerTextureId,
  type ImagePanelState,
} from "../src/workspaceState.ts";

test("split workspace opens in side-by-side split mode, toggles 2D maximize, and closes to 3D", () => {
  const initial: ImagePanelState = { layout: "3d", view: "both", requestId: 0 };
  const split = openImageWorkspace(initial, "both");
  assert.equal(split.layout, "split");
  assert.equal(split.view, "both");
  assert.equal(split.requestId, 1);

  const maximized = toggleSplitMaximize(split);
  assert.equal(maximized.layout, "2d");

  // Opening a specific texture while maximized keeps 2D layout and increments requestId.
  const focusedTexture = openImageWorkspace(maximized, "texture", "tex-body");
  assert.equal(focusedTexture.layout, "2d");
  assert.equal(focusedTexture.view, "texture");
  assert.equal(focusedTexture.texture, "tex-body");
  assert.equal(focusedTexture.requestId, 2);

  const restored = toggleSplitMaximize(focusedTexture);
  assert.equal(restored.layout, "split");

  const closed = closeImageWorkspace(restored);
  assert.equal(closed.layout, "3d");
  assert.equal(closed.texture, undefined);

  // Switching directly from 3D to split resets view to combined UV + texture.
  const reopened = setWorkspaceLayout(closed, "split");
  assert.equal(reopened.layout, "split");
  assert.equal(reopened.view, "both");
});

test("split ratio clamps within safe bounds and handles non-finite inputs", () => {
  assert.equal(clampSplitRatio(Number.NaN), defaultSplitRatio);
  assert.equal(clampSplitRatio(0.05), 0.25);
  assert.equal(clampSplitRatio(0.95), 0.75);
  assert.equal(clampSplitRatio(0.42), 0.42);
});

test("animation bar hides for zero-clip models and shows when clips exist", () => {
  assert.equal(shouldShowAnimationBar(0), false);
  assert.equal(shouldShowAnimationBar(1), true);
  assert.equal(shouldShowAnimationBar(3), true);
});

test("UV layer selector only renders when multiple UV channels exist", () => {
  assert.equal(shouldShowUvLayerSelect([]), false);
  assert.equal(shouldShowUvLayerSelect(["uv"]), false);
  assert.equal(shouldShowUvLayerSelect(["uv", "uv1"]), true);
});

test("smart texture label strips path prefixes and preserves distinguishing suffixes", () => {
  const body = formatTextureLabel(
    "Textures\\Avatar_Girl_Sword_Nilou_Tex_Body_Diffuse.png",
  );
  const face = formatTextureLabel(
    "Textures\\Avatar_Girl_Sword_Nilou_Tex_Face_Diffuse.png",
  );
  const hair = formatTextureLabel(
    "Textures\\Avatar_Girl_Sword_Nilou_Tex_Hair_Diffuse.png",
  );
  const height = formatTextureLabel(
    "Textures/Avatar_Girl_Sword_Nilou_Heightmap.png",
  );

  assert.equal(
    textureBasename("Textures\\Avatar_Girl_Sword_Nilou_Tex_Body_Diffuse.png"),
    "Avatar_Girl_Sword_Nilou_Tex_Body_Diffuse.png",
  );
  assert.ok(body.includes("Body_Diffuse.png"), body);
  assert.ok(face.includes("Face_Diffuse.png"), face);
  assert.ok(hair.includes("Hair_Diffuse.png"), hair);
  assert.ok(height.includes("Heightmap.png"), height);
  assert.equal(new Set([body, face, hair, height]).size, 4);
  assert.ok(body.length <= 26, body);

  // Short texture names remain untouched.
  assert.equal(
    formatTextureLabel("BaseColor compass wide"),
    "BaseColor compass wide",
  );
  assert.equal(formatTextureLabel("Secondary portrait"), "Secondary portrait");
});

test("deduplicated shading group and contextual parameter visibility stay consistent", () => {
  assert.equal(getShadingGroup("material"), "material");
  assert.equal(getShadingGroup("solid"), "solid");
  assert.equal(getShadingGroup("flat"), "solid");
  assert.equal(getShadingGroup("random"), "solid");
  assert.equal(getShadingGroup("clay"), "matcap");
  assert.equal(getShadingGroup("pearl"), "matcap");
  assert.equal(getShadingGroup("metal"), "matcap");

  // Material mode without wireframe hides contextual shading parameters.
  assert.equal(hasContextualShadingControls("material", false), false);
  assert.equal(hasContextualShadingControls("material", true), true);
  assert.equal(hasContextualShadingControls("solid", false), true);
  assert.equal(hasContextualShadingControls("clay", false), true);

  // Selecting an already-active group keeps the chosen variant.
  assert.equal(selectShadingGroup("pearl", "matcap"), "pearl");
  assert.equal(selectShadingGroup("material", "matcap"), "clay");
  assert.equal(selectShadingGroup("random", "solid"), "random");
  assert.equal(selectShadingGroup("material", "solid"), "solid");
});

test("UV checker has its own shading group and the UV attribute shows coordinates only", () => {
  assert.equal(getShadingGroup("uv-checker"), "uv-checker");
  assert.equal(selectShadingGroup("attribute", "uv-checker"), "uv-checker");
  assert.equal(selectShadingGroup("uv-checker", "attribute"), "attribute");
  assert.equal(hasContextualShadingControls("uv-checker", false), true);
  assert.deepEqual(uvAttributeModes.map(({ value }) => value), ["rg", "u", "v"]);
});

test("image workspace defaults to the checker and preserves an explicit texture selection", () => {
  const textures = ["body", "face"].map((uuid) => ({ texture: { uuid } }));
  assert.equal(resolveImageTexture(textures, true), uvCheckerTextureId);
  assert.equal(resolveImageTexture([], false), uvCheckerTextureId);
  assert.equal(resolveImageTexture(textures, false), textures[0]);
  assert.equal(resolveImageTexture(textures, true, "face"), textures[1]);
  assert.equal(resolveImageTexture(textures, false, uvCheckerTextureId), uvCheckerTextureId);
  assert.equal(resolveImageTexture(textures, true, "missing"), uvCheckerTextureId);
});

test("object selection toggles between single object and all objects", () => {
  assert.equal(resolveObjectSelection("", "body-2"), "body-2");
  assert.equal(resolveObjectSelection("body-2", "body-2"), "");
  assert.equal(resolveObjectSelection("body-2", "face"), "face");
  assert.equal(resolveObjectSelection("face", ""), "");
});
