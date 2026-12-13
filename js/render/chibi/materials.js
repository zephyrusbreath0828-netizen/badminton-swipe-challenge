/**
 * セル調マテリアル（v1.6.2）
 * ------------------------------------------------------------------
 *  - MeshToonMaterial + 4段階のグラデーションマップでセルシェーディング
 *  - 反転ハル法のアウトライン（スキニング対応 / 法線方向へ押し出し）
 */
import * as THREE from '../../vendor/three.module.js';

let gradTex = null;

/** 4段階のトゥーンランプ（DataTexture なので Canvas 不要 = Node でも生成可） */
export function toonRamp() {
  if (!gradTex) {
    const data = new Uint8Array([188, 214, 238, 255]);
    gradTex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
    gradTex.minFilter = THREE.NearestFilter;
    gradTex.magFilter = THREE.NearestFilter;
    gradTex.generateMipmaps = false;
    gradTex.needsUpdate = true;
  }
  return gradTex;
}

/**
 * セル調マテリアル
 * @param {number|string} color
 * @param {{vertexColors?:boolean, emissive?:number}} o
 */
export function toonMat(color, o = {}) {
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: toonRamp(),
    vertexColors: !!o.vertexColors,
    side: THREE.DoubleSide,
  });
  if (o.emissive) {
    m.emissive = new THREE.Color(color);
    m.emissiveIntensity = o.emissive;
  }
  return m;
}

let outlineMat = null;

/** 反転ハル用マテリアル（スキン済み頂点でも破綻しない） */
export function outlineMaterial(thickness = 0.011, color = 0x1b2233) {
  if (outlineMat) return outlineMat;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.thickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float thickness;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n transformed += normalize(objectNormal) * thickness;',
      );
  };
  m.customProgramCacheKey = () => 'chibi-outline';
  outlineMat = m;
  return m;
}

/** 影のでない MeshBasic（フェイス用の光沢パーツなど） */
export function flatMat(color) {
  return new THREE.MeshBasicMaterial({ color });
}

export function disposeMaterial(m) {
  if (!m) return;
  if (Array.isArray(m)) m.forEach((x) => x.dispose());
  else m.dispose();
}
