import * as T from "three";
import { uvCheckerCanvas, type UvCheckerConfig } from "./uvChecker";

export class UvCheckerMaterial {
  readonly missing = new T.MeshBasicMaterial({
    color: "#ff58ae",
    side: T.DoubleSide,
    toneMapped: false,
  });
  private texture = new T.CanvasTexture(uvCheckerCanvas("color"));
  private flat = new T.MeshBasicMaterial({
    map: this.texture,
    side: T.DoubleSide,
    toneMapped: false,
  });
  private lit = new T.MeshLambertMaterial({
    map: this.texture,
    side: T.DoubleSide,
    toneMapped: false,
  });

  constructor(anisotropy: number) {
    this.texture.wrapS = this.texture.wrapT = T.RepeatWrapping;
    this.texture.minFilter = T.LinearMipmapLinearFilter;
    this.texture.anisotropy = anisotropy;
    this.texture.colorSpace = T.SRGBColorSpace;
    for (const material of [this.flat, this.lit]) {
      material.onBeforeCompile = (shader) => {
        const channel = this.texture.channel;
        // Three declares uv1 through uv3 itself. Declare any higher imported channel.
        if (channel > 3) shader.vertexShader = `attribute vec2 uv${channel};\n${shader.vertexShader}`;
      };
    }
  }

  select(config: UvCheckerConfig, layer: string, topOrigin: boolean) {
    const canvas = uvCheckerCanvas(config.style);
    const flipY = !topOrigin;
    if (this.texture.image !== canvas || this.texture.flipY !== flipY) {
      this.texture.image = canvas;
      this.texture.flipY = flipY;
      this.texture.needsUpdate = true;
    }
    const channel = Number(layer.slice(2));
    if (this.texture.channel !== channel) {
      this.texture.channel = channel;
      this.flat.needsUpdate = this.lit.needsUpdate = true;
    }
    this.texture.repeat.setScalar(config.scale);
    return config.lighting === "lit" ? this.lit : this.flat;
  }

  dispose() {
    this.missing.dispose();
    this.lit.dispose();
    this.flat.dispose();
    this.texture.dispose();
  }
}
