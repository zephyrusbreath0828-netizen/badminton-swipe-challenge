/**
 * 3D アバターのメッシュ生成（v1.5.0 / Three.js）
 * ------------------------------------------------------------------
 * プリミティブ（球・カプセル）の組み合わせを廃止し、
 * 断面リングの積層 + 毛束ストランドで 7.5 頭身のアニメ調選手を構築する。
 *  - 頭部: 額 / 頬骨 / 顎 / 顎先まで彫り込み（球体ではない）
 *  - 目  : 白目 / 虹彩 / 瞳孔 / ハイライト2 / 上まつ毛 / 下まつ毛 / 二重
 *  - 髪  : 15 種すべて毛束（テーパーチューブ）構造
 *  - 体  : 三角筋・上腕二頭筋・腓腹筋までシルエットを作り込み
 *  - 影  : 3 バンドのセルシェーディング + リムライト + 反転ハル輪郭
 */
import * as THREE from '../vendor/three.module.js';
import { normalizeAvatar, avatarMeterScale, bodyDims } from '../core/avatar.js';
import { buildHead, FACE_SPEC, EYE_SPEC } from './char/head.js';
import { buildHair } from './char/hair.js';
import { buildBody } from './char/body.js';
import { attachOutlines } from './char/mat.js';

export { FACE_SPEC, EYE_SPEC };

/* 関節の基準位置（メートル） */
const JOINT = {
  hips: 0.905,
  spine: 0.090,
  chest: 0.170,
  neck: 0.285,
  head: 0.075,
  shoulderX: 0.178,
  shoulderY: 0.255,
  upperArm: 0.300,
  foreArm: 0.265,
  hipX: 0.088,
  hipY: -0.025,
  thigh: 0.415,
  shin: 0.380,
};

function joint(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildAvatarModel(input, opts = {}) {
  const av = normalizeAvatar(input);
  const dims = bodyDims(av);
  const root = new THREE.Group();
  root.name = 'avatar';
  root.scale.setScalar(avatarMeterScale(av));

  const rig = { root };

  const hips = joint(root, 0, JOINT.hips, 0);
  rig.hips = hips;
  const spine = joint(hips, 0, JOINT.spine, 0);
  rig.spine = spine;
  const chest = joint(spine, 0, JOINT.chest, 0);
  rig.chest = chest;
  const neck = joint(chest, 0, JOINT.neck, 0);
  rig.neck = neck;
  const head = joint(neck, 0, JOINT.head, 0);
  rig.head = head;

  for (const side of [-1, 1]) {
    const k = side < 0 ? 'L' : 'R';
    const sh = joint(chest, side * JOINT.shoulderX * dims.shoulder, JOINT.shoulderY, 0);
    rig[`sh${k}`] = sh;
    const el = joint(sh, 0, -JOINT.upperArm, 0);
    rig[`el${k}`] = el;
    const hand = joint(el, 0, -JOINT.foreArm, 0);
    rig[`hand${k}`] = hand;

    const hip = joint(hips, side * JOINT.hipX * dims.waist, JOINT.hipY, 0);
    rig[`hip${k}`] = hip;
    const knee = joint(hip, 0, -JOINT.thigh, 0);
    rig[`knee${k}`] = knee;
    const ankle = joint(knee, 0, -JOINT.shin, 0);
    rig[`ankle${k}`] = ankle;
  }

  buildBody(av, rig, dims);

  const headParts = buildHead(av);
  head.add(headParts.group);

  const hair = buildHair(av, headParts.spec);
  head.add(hair.group);
  rig.hair = hair.group;

  if (opts.outline) {
    attachOutlines(root, opts.outlineWidth ?? 0.0032);
  }

  return { root, rig, avatar: av, dims, spec: headParts.spec };
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose?.();
    }
  });
}
