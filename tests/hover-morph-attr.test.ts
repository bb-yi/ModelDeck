import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { inspectModel } from "../src/inspect.ts";
import {
  attributeConfigForGeometryAttribute,
  defaultAttributeConfig,
  formatObjectLabels,
  getShadingGroup,
  hasContextualShadingControls,
  selectShadingGroup,
} from "../src/workspaceState.ts";

test("smart object label folds long shared prefixes and preserves unique part suffixes", () => {
  const names = [
    "MI_R2T1LiliMd10011_Hair",
    "MI_R2T1LiliMd10011_Face",
    "MI_R2T1LiliMd10011_Dress",
    "MI_R2T1LiliMd10011_Sleeve",
    "MI_R2T1LiliMd10011_Ribbon",
    "MI_R2T1LiliMd10011_Eye",
    "MI_R2T1LiliMd10011_Bangs",
    "MI_R2T1LiliMd10011_Shoes",
  ];
  const formatted = formatObjectLabels(names, 18);
  assert.equal(formatted.length, names.length);
  assert.equal(new Set(formatted).size, names.length);
  for (let i = 0; i < names.length; i++) {
    const suffix = names[i].split("_").at(-1)!;
    assert.ok(formatted[i].includes(suffix), `${formatted[i]} should include ${suffix}`);
    assert.ok(formatted[i].length <= 18, `${formatted[i]} exceeds 18 chars`);
  }

  // Short unique names remain intact.
  assert.deepEqual(formatObjectLabels(["Head", "Body", "Cape"], 18), [
    "Head",
    "Body",
    "Cape",
  ]);
});

test("inspectModel aggregates shared morph channels across meshes and keeps standalone targets", () => {
  const root = new T.Group();
  const faceGeo = new T.BoxGeometry();
  faceGeo.morphAttributes.position = [
    faceGeo.attributes.position.clone(),
    faceGeo.attributes.position.clone(),
  ];
  const browGeo = new T.BoxGeometry();
  browGeo.morphAttributes.position = [browGeo.attributes.position.clone()];

  const face = new T.Mesh(faceGeo, new T.MeshStandardMaterial());
  face.name = "Face";
  face.morphTargetDictionary = { Smile: 0, Wink: 1 };
  face.morphTargetInfluences = [0.4, 0];

  const brow = new T.Mesh(browGeo, new T.MeshStandardMaterial());
  brow.name = "Brow";
  brow.morphTargetDictionary = { Smile: 0 };
  brow.morphTargetInfluences = [0.4];

  root.add(face, brow);
  const info = inspectModel(root, new T.Vector3(1, 2, 1));

  assert.equal(info.morphGroups.length, 2);
  const smile = info.morphGroups.find((g) => g.name === "Smile");
  const wink = info.morphGroups.find((g) => g.name === "Wink");
  assert.ok(smile);
  assert.ok(wink);
  assert.equal(smile.targets.length, 2);
  assert.equal(smile.value, 0.4);
  assert.equal(wink.targets.length, 1);

  // Applying a shared weight across targets updates every bound mesh, and reset zeroes them.
  for (const target of smile.targets) {
    const m = root.getObjectByProperty("uuid", target.uuid) as T.Mesh;
    m.morphTargetInfluences![target.index] = 0.85;
  }
  assert.equal(face.morphTargetInfluences[0], 0.85);
  assert.equal(brow.morphTargetInfluences[0], 0.85);

  for (const target of smile.targets) {
    const m = root.getObjectByProperty("uuid", target.uuid) as T.Mesh;
    m.morphTargetInfluences![target.index] = 0;
  }
  assert.equal(face.morphTargetInfluences[0], 0);
  assert.equal(brow.morphTargetInfluences[0], 0);
});

test("inspectModel scans vertex attributes, detects RGBA vertex color, and flags missing color meshes", () => {
  const root = new T.Group();
  const coloredGeo = new T.BoxGeometry();
  const count = coloredGeo.attributes.position.count;
  coloredGeo.setAttribute(
    "color",
    new T.BufferAttribute(new Uint8Array(count * 4), 4, true),
  );
  coloredGeo.setAttribute(
    "customMask",
    new T.BufferAttribute(new Float32Array(count * 2), 2),
  );
  const plainGeo = new T.BoxGeometry();

  root.add(
    new T.Mesh(coloredGeo, new T.MeshStandardMaterial()),
    new T.Mesh(plainGeo, new T.MeshStandardMaterial()),
  );
  const info = inspectModel(root, new T.Vector3(2, 2, 2));

  assert.equal(info.hasVertexColor, true);
  assert.equal(info.meshesWithColor, 1);
  assert.equal(info.missingVertexColorMeshes, 1);

  const colorSummary = info.vertexAttributes.find((a) => a.name === "color");
  assert.ok(colorSummary);
  assert.equal(colorSummary.vectorType, "vec4");
  assert.equal(colorSummary.dataType, "Uint8");
  assert.equal(colorSummary.normalized, true);
  assert.equal(colorSummary.meshCount, 1);
  assert.equal(colorSummary.totalMeshes, 2);

  const customSummary = info.extraAttributes.find(
    (a) => a.name === "customMask",
  );
  assert.ok(customSummary);
  assert.equal(customSummary.vectorType, "vec2");

  // A model without any color attribute reports hasVertexColor = false.
  const noColorInfo = inspectModel(
    new T.Mesh(plainGeo, new T.MeshStandardMaterial()),
    new T.Vector3(1, 1, 1),
  );
  assert.equal(noColorInfo.hasVertexColor, false);
  assert.equal(noColorInfo.missingVertexColorMeshes, 1);
});

test("attribute visualization shading mode and attribute jump transitions stay consistent", () => {
  assert.equal(getShadingGroup("attribute"), "attribute");
  assert.equal(selectShadingGroup("material", "attribute"), "attribute");
  assert.equal(selectShadingGroup("attribute", "attribute"), "attribute");
  assert.equal(hasContextualShadingControls("attribute", false), true);

  const toColor = attributeConfigForGeometryAttribute(
    defaultAttributeConfig,
    "color",
  );
  assert.equal(toColor.mode, "color");

  const toTangent = attributeConfigForGeometryAttribute(
    defaultAttributeConfig,
    "tangent",
  );
  assert.equal(toTangent.mode, "normal");
  assert.equal(toTangent.normalSpace, "tangent");

  const toPosition = attributeConfigForGeometryAttribute(
    defaultAttributeConfig,
    "position",
  );
  assert.equal(toPosition.mode, "position");
  assert.equal(toPosition.positionSpace, "bounds");

  const toUv1 = attributeConfigForGeometryAttribute(
    defaultAttributeConfig,
    "uv1",
  );
  assert.equal(toUv1.mode, "uv");
  assert.equal(toUv1.uvLayer, "uv1");

  const toCustom = attributeConfigForGeometryAttribute(
    defaultAttributeConfig,
    "skinWeight",
  );
  assert.equal(toCustom.mode, "custom");
  assert.equal(toCustom.customAttribute, "skinWeight");
});
