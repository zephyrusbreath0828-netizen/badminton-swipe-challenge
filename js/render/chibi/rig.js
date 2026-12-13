/**
 * デフォルメ選手のリグ（v1.6.2）
 * ------------------------------------------------------------------
 *  - 21 ボーンの Humanoid スケルトン
 *  - スキン済みメッシュ + 反転ハル輪郭
 *  - ラケットは手のボーンに固定した独立オブジェクト
 */
import * as THREE from '../../vendor/three.module.js';
import { BONE_DEFS, RACKET } from './skeleton.js';
import { buildCharacterGeometry, shade } from './mesh.js';
import { toonMat, outlineMaterial } from './materials.js';
import { racketFaceLocal } from './skeleton.js';

/** ラケット（手のローカル座標で -Y 方向へ伸びる） */
function buildRacket(accent) {
  const g = new THREE.Group();
  const mat = toonMat('#eef5ff');
  const accentMat = toonMat(accent || '#ff5c8a');
  const gripMat = toonMat('#2e3444');

  // グリップ
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0115, RACKET.grip, 8, 1), gripMat);
  grip.position.y = -RACKET.grip / 2;
  g.add(grip);

  // シャフト
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0062, 0.0072, RACKET.shaft, 6, 1),
    mat,
  );
  shaft.position.y = -(RACKET.grip + RACKET.shaft / 2);
  g.add(shaft);

  // フレーム（楕円トーラス）
  const frame = new THREE.Mesh(
    new THREE.TorusGeometry(RACKET.headRy * 0.86, 0.0075, 6, 20),
    mat,
  );
  frame.position.y = -(RACKET.grip + RACKET.shaft + RACKET.headRy);
  frame.scale.set(RACKET.headRx / RACKET.headRy, RACKET.headRy / RACKET.headRy, 1);
  g.add(frame);

  // ストリングス（縦横の細い糸）
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xdfeaf6, transparent: true, opacity: 0.55 });
  const faceY = -(RACKET.grip + RACKET.shaft + RACKET.headRy);
  for (let i = -2; i <= 2; i += 1) {
    const h = Math.sqrt(Math.max(0, 1 - (i / 3) ** 2)) * RACKET.headRy * 0.78;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, h * 2, 3, 1), stringMat);
    s.position.set((i / 3) * RACKET.headRx * 0.86, faceY, 0);
    g.add(s);
  }
  for (let i = -3; i <= 3; i += 1) {
    const w = Math.sqrt(Math.max(0, 1 - (i / 3.6) ** 2)) * RACKET.headRx * 0.82;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, w * 2, 3, 1), stringMat);
    s.rotation.z = Math.PI / 2;
    s.position.set(0, faceY + (i / 3.6) * RACKET.headRy * 0.86, 0);
    g.add(s);
  }

  // フレームのアクセント（下部）
  const acc = new THREE.Mesh(new THREE.TorusGeometry(RACKET.headRy * 0.86, 0.0032, 4, 12, Math.PI * 0.7), accentMat);
  acc.position.y = faceY;
  acc.rotation.z = Math.PI * 0.65;
  acc.scale.set(RACKET.headRx / RACKET.headRy, 1, 1);
  g.add(acc);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  return g;
}

export class ChibiRig {
  /**
   * @param {{type:string,hairColor:string,uniformColor:string,handedness:string,outline?:boolean}} config
   */
  constructor(config = {}) {
    this.config = config;
    this.root = new THREE.Group();
    this.bones = {};
    this.order = [];

    // --- ボーン生成 ---
    for (const def of BONE_DEFS) {
      const bone = new THREE.Bone();
      bone.name = def.name;
      bone.position.set(def.pos[0], def.pos[1], def.pos[2]);
      this.bones[def.name] = bone;
      this.order.push(bone);
      if (def.parent) this.bones[def.parent].add(bone);
      else this.root.add(bone);
    }
    this.skeleton = new THREE.Skeleton(this.order);

    // --- メッシュ ---
    const built = buildCharacterGeometry(config);
    this.geometry = built.geometry;
    this.triangles = built.triangles;
    this.vertexCount = built.vertices;

    const material = toonMat(0xffffff, { vertexColors: true });
    this.mesh = new THREE.SkinnedMesh(this.geometry, material);
    this.mesh.add(this.bones.hips.parent === this.root ? this.bones.hips : this.bones.hips);
    // ボーン階層は root 直下にあるので、メッシュ側にも同じ階層をぶら下げる
    this.root.remove(this.bones.hips);
    this.mesh.add(this.bones.hips);
    this.mesh.bind(this.skeleton);
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);

    if (config.outline !== false) {
      const outline = new THREE.SkinnedMesh(this.geometry, outlineMaterial(0.009));
      outline.bind(this.skeleton, this.mesh.bindMatrix);
      outline.frustumCulled = false;
      outline.renderOrder = -1;
      this.root.add(outline);
      this.outline = outline;
    }

    // --- ラケット ---
    const hand = config.handedness === 'left' ? 'handL' : 'handR';
    this.handName = hand;
    this.handSide = hand === 'handL' ? 'L' : 'R';
    this.racket = buildRacket(shade(config.uniformColor || '#ff7a45', -0.55));
    this.bones[hand].add(this.racket);

    this.racketFace = new THREE.Object3D();
    const f = racketFaceLocal();
    this.racketFace.position.set(f[0], f[1], f[2]);
    this.bones[hand].add(this.racketFace);
  }

  /** ポーズを適用（fk.js と完全に同じ規則） */
  setPose(pose) {
    const r = pose.root || { x: 0, y: 0, z: 0 };
    this.root.position.set(r.x, r.y, r.z);
    this.root.rotation.set(0, pose.yaw || 0, 0);
    const rot = pose.rot || {};
    for (const def of BONE_DEFS) {
      const v = rot[def.name];
      const b = this.bones[def.name];
      if (!v) { b.rotation.set(0, 0, 0); continue; }
      b.rotation.set(v.x || 0, v.y || 0, v.z || 0, 'XYZ');
    }
    this.root.updateMatrixWorld(true);
  }

  /** ラケットフェイス中心のワールド座標（実際に描画された位置） */
  faceWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.racketFace.getWorldPosition(out);
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
    this.racket.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); }
    });
    if (this.outline) this.outline.material.dispose();
  }
}
