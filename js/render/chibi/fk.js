/**
 * 純粋なフォワードキネマティクス（v1.6.2）
 * ------------------------------------------------------------------
 * ポーズ（関節オイラー角）から、手・ラケットフェイス・足のワールド位置を
 * 計算する。Three.js に依存しないので、描画とゲーム判定の両方が
 * 「まったく同じ計算」を使える（アニメと当たり判定のズレを構造的に防ぐ）。
 *
 * 行列は Three.js と同じ column-major 16 要素。
 */
import { BONE_DEFS, RACKET, racketFaceLocal } from './skeleton.js';

const PARENT = {};
const OFFSET = {};
for (const b of BONE_DEFS) {
  PARENT[b.name] = b.parent;
  OFFSET[b.name] = b.pos;
}

/** 列優先 4x4 の積 */
export function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      o[c * 4 + r] = a[r] * b[c * 4]
        + a[4 + r] * b[c * 4 + 1]
        + a[8 + r] * b[c * 4 + 2]
        + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function translation(x, y, z) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

/** XYZ 順（Three.js の既定） */
export function euler(x = 0, y = 0, z = 0) {
  const cx = Math.cos(x); const sx = Math.sin(x);
  const cy = Math.cos(y); const sy = Math.sin(y);
  const cz = Math.cos(z); const sz = Math.sin(z);
  // R = Rx * Ry * Rz（three.js の XYZ オーダー）を column-major で返す
  const m00 = cy * cz; const m01 = -cy * sz; const m02 = sy;
  const m10 = cx * sz + sx * sy * cz;
  const m11 = cx * cz - sx * sy * sz;
  const m12 = -sx * cy;
  const m20 = sx * sz - cx * sy * cz;
  const m21 = sx * cz + cx * sy * sz;
  const m22 = cx * cy;
  return [
    m00, m10, m20, 0,
    m01, m11, m21, 0,
    m02, m12, m22, 0,
    0, 0, 0, 1,
  ];
}

export function applyPoint(m, p) {
  const x = p[0]; const y = p[1]; const z = p[2];
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export function applyDir(m, p) {
  const x = p[0]; const y = p[1]; const z = p[2];
  return [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ];
}

export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * ポーズ → 各ボーンのワールド行列
 * @param {object} pose { rot: {bone:{x,y,z}}, root:{x,y,z}, yaw:number }
 */
export function solveBones(pose) {
  const rot = pose.rot || {};
  const rootP = pose.root || { x: 0, y: 0, z: 0 };
  const out = {};
  for (const def of BONE_DEFS) {
    const r = rot[def.name] || ZERO;
    const local = mul(translation(def.pos[0], def.pos[1], def.pos[2]), euler(r.x, r.y, r.z));
    if (!def.parent) {
      const world = mul(
        mul(translation(rootP.x, rootP.y, rootP.z), euler(0, pose.yaw || 0, 0)),
        local,
      );
      out[def.name] = world;
    } else {
      out[def.name] = mul(out[def.parent], local);
    }
  }
  return out;
}

const ZERO = { x: 0, y: 0, z: 0 };

/** 手のワールド行列（ラケットの親） */
export function handMatrix(bones, hand) {
  const base = bones[`hand${hand}`];
  return mul(base, euler(0, 0, 0));
}

/**
 * ラケットのフェイス中心 + 面法線
 * @param {object} bones solveBones() の結果
 * @param {string} hand 'L' | 'R'
 */
export function racketFrame(bones, hand) {
  const m = bones[`hand${hand}`];
  const center = applyPoint(m, racketFaceLocal());
  const normal = normalize(applyDir(m, [0, 0, 1]));
  const tangent = normalize(applyDir(m, [1, 0, 0]));
  const tip = applyPoint(m, [0, -(RACKET.grip + RACKET.shaft + RACKET.headRy * 2), 0]);
  return { center, normal, tangent, tip };
}

/** 足（つま先）の位置 — 接地判定とフットワーク検証用 */
export function footPoints(pose) {
  const bones = solveBones(pose);
  return {
    L: applyPoint(bones.toeL, [0, 0, 0]),
    R: applyPoint(bones.toeR, [0, 0, 0]),
    ankleL: applyPoint(bones.footL, [0, 0, 0]),
    ankleR: applyPoint(bones.footR, [0, 0, 0]),
  };
}

/** 頭（目線）の位置 */
export function headPoint(pose) {
  const bones = solveBones(pose);
  return applyPoint(bones.head, [0, 0.20, 0.05]);
}

export function boneWorld(pose, name) {
  const bones = solveBones(pose);
  return applyPoint(bones[name], [0, 0, 0]);
}

/** ポーズの数値ブレンド（回転は線形補間 → 短い遷移なら十分滑らか） */
export function lerpPose(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  const rot = {};
  for (const def of BONE_DEFS) {
    const ra = (a.rot && a.rot[def.name]) || ZERO;
    const rb = (b.rot && b.rot[def.name]) || ZERO;
    rot[def.name] = {
      x: ra.x + (rb.x - ra.x) * k,
      y: ra.y + (rb.y - ra.y) * k,
      z: ra.z + (rb.z - ra.z) * k,
    };
  }
  const ar = a.root || { x: 0, y: 0, z: 0 };
  const br = b.root || { x: 0, y: 0, z: 0 };
  return {
    rot,
    root: {
      x: ar.x + (br.x - ar.x) * k,
      y: ar.y + (br.y - ar.y) * k,
      z: ar.z + (br.z - ar.z) * k,
    },
    yaw: (a.yaw || 0) + ((b.yaw || 0) - (a.yaw || 0)) * k,
  };
}

/** L/R を入れ替え、左右反転したポーズを作る（左利き用） */
export function mirrorPose(p) {
  const rot = {};
  for (const def of BONE_DEFS) {
    const src = def.name.replace(/L$/, '#').replace(/R$/, 'L').replace(/#$/, 'R');
    const r = (p.rot && p.rot[src]) || ZERO;
    rot[def.name] = { x: r.x, y: -r.y, z: -r.z };
  }
  const root = p.root || { x: 0, y: 0, z: 0 };
  return { rot, root: { x: -root.x, y: root.y, z: root.z }, yaw: -(p.yaw || 0) };
}
