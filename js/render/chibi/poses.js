/**
 * ポーズライブラリ（v1.6.2）
 * ------------------------------------------------------------------
 * デフォルメ選手の全モーションを「関節角のキーフレーム」で定義する。
 *  - Ready / Idle / Move（前後・サイド・クロス） / Lunge
 *  - Shot：forehand / backhand / clear / drop / drive / smash / serve
 *
 * 座標系: 正面 +Z / 上 +Y。骨はバインド姿勢で world 軸と一致。
 *   脚・腕は -Y 方向へ伸びる。
 *   腕を前に上げる = rotation.x を負 / 左脚を外へ開く = rotation.z を正
 *   膝を曲げる = shin の rotation.x を正
 */
import { lerpPose } from './fk.js';

const Z = { x: 0, y: 0, z: 0 };

function pose(rot = {}, root = { x: 0, y: 0, z: 0 }, yaw = 0) {
  return { rot, root, yaw };
}

/** 腕のショートハンド */
function arm(side, up, out, elbow, wrist = 0) {
  return {
    [`upperArm${side}`]: { x: up, y: 0, z: out },
    [`foreArm${side}`]: { x: elbow, y: 0, z: 0 },
    [`hand${side}`]: { x: wrist, y: 0, z: 0 },
  };
}

function legs(front, knee, ankle, spread = 0.055) {
  return {
    thighL: { x: front, y: 0, z: spread },
    thighR: { x: front, y: 0, z: -spread },
    shinL: { x: knee, y: 0, z: 0 },
    shinR: { x: knee, y: 0, z: 0 },
    footL: { x: ankle, y: 0, z: 0 },
    footR: { x: ankle, y: 0, z: 0 },
  };
}

function merge(...parts) {
  const rot = {};
  let root = { x: 0, y: 0, z: 0 };
  let yaw = 0;
  for (const p of parts) {
    if (!p) continue;
    Object.assign(rot, p.rot || p);
    if (p.root) root = { ...root, ...p.root };
    if (typeof p.yaw === 'number') yaw += p.yaw;
  }
  return pose(rot, root, yaw);
}

/* ------------------------------------------------------------------ */
/* 基本姿勢                                                            */
/* ------------------------------------------------------------------ */

/** Ready: 膝を曲げ、重心を落とし、ラケットを身体の前に構える */
export function readyPose() {
  return merge(
    {
      hips: { x: 0.05, y: 0.06, z: 0 },
      spine: { x: 0.06, y: 0.04, z: 0 },
      chest: { x: 0.04, y: 0.05, z: 0 },
      neck: { x: -0.03, y: 0, z: 0 },
      head: { x: -0.07, y: 0.02, z: 0 },
    },
    legs(-0.07, 0.24, -0.15),
    arm('R', -0.52, -0.26, -1.02, 0.12),
    arm('L', -0.30, 0.34, -0.92, 0),
    { root: { x: 0, y: -0.055, z: 0 } },
  );
}

/** Idle: 呼吸 + 小さな体重移動（棒立ち禁止） */
export function idlePose(t) {
  const b = Math.sin(t * 1.9);
  const s = Math.sin(t * 1.1);
  return merge(readyPose(), {
    hips: { x: 0.05 + b * 0.012, y: 0.06 + s * 0.05, z: 0 },
    chest: { x: 0.04 + b * 0.02, y: 0.05 + s * 0.04, z: b * 0.012 },
    head: { x: -0.07 + b * 0.02, y: 0.02 + s * 0.10, z: 0 },
    shinL: { x: 0.24 + b * 0.02, y: 0, z: 0 },
    shinR: { x: 0.24 - b * 0.02, y: 0, z: 0 },
    root: { x: s * 0.008, y: -0.055 + Math.abs(b) * 0.006, z: 0 },
  });
}

/** Ready の細かなステップ（構えながら足踏み） */
export function readyStepPose(t) {
  const p = Math.sin(t * 5.2);
  const q = Math.cos(t * 5.2);
  return merge(readyPose(), {
    thighL: { x: -0.07 + p * 0.10, y: 0, z: 0.055 },
    thighR: { x: -0.07 - p * 0.10, y: 0, z: -0.055 },
    shinL: { x: 0.24 + Math.max(0, p) * 0.20, y: 0, z: 0 },
    shinR: { x: 0.24 + Math.max(0, -p) * 0.20, y: 0, z: 0 },
    footL: { x: -0.15 - p * 0.10, y: 0, z: 0 },
    footR: { x: -0.15 + p * 0.10, y: 0, z: 0 },
    root: { x: 0, y: -0.055 + Math.abs(q) * 0.012, z: 0 },
    hips: { x: 0.05, y: 0.06 + p * 0.02, z: 0 },
  });
}

/**
 * 移動アニメーション（位相は実際の移動距離から駆動 → 滑らない）
 * @param {number} phase 0..1（1歩 = 2π）
 * @param {{kind:'fwd'|'back'|'side'|'cross', side:number, amount:number}} o
 */
export function movePose(phase, o = {}) {
  const a = phase * Math.PI * 2;
  const s = Math.sin(a);
  const c = Math.cos(a);
  const kind = o.kind || 'fwd';
  const amt = Math.max(0, Math.min(1.4, o.amount ?? 1));
  const swing = 0.42 * amt;

  if (kind === 'side') {
    // サイドステップ: 開閉（足を横に出して寄せる）
    const open = Math.max(0, Math.sin(a));
    return merge(readyPose(), {
      thighL: { x: -0.05, y: 0, z: 0.055 + open * 0.42 * amt },
      thighR: { x: -0.05, y: 0, z: -0.055 - Math.max(0, -Math.sin(a)) * 0.10 * amt },
      shinL: { x: 0.24 + open * 0.34, y: 0, z: 0 },
      shinR: { x: 0.24, y: 0, z: 0 },
      root: { x: (o.side || 0) * 0.02 * Math.sin(a * 0.5), y: -0.055 + open * 0.02, z: 0 },
      hips: { x: 0.05, y: 0.06 + (o.side || 0) * 0.10, z: 0 },
      chest: { x: 0.04, y: 0.05 + (o.side || 0) * 0.12, z: 0 },
    });
  }

  if (kind === 'cross') {
    // クロスステップ: 後ろ足が前を横切る
    return merge(readyPose(), {
      thighL: { x: -0.05 - s * swing, y: 0, z: 0.055 + Math.max(0, c) * 0.16 },
      thighR: { x: -0.05 + s * swing, y: 0, z: -0.055 + Math.max(0, -c) * 0.26 },
      shinL: { x: 0.24 + Math.max(0, -s) * 0.55 * amt, y: 0, z: 0 },
      shinR: { x: 0.24 + Math.max(0, s) * 0.60 * amt, y: 0, z: 0 },
      footL: { x: -0.15 + s * 0.16, y: 0, z: 0 },
      footR: { x: -0.15 - s * 0.18, y: 0, z: 0 },
      root: { x: 0, y: -0.055 + Math.abs(c) * 0.026, z: 0 },
      chest: { x: 0.04, y: 0.05 + s * 0.18, z: 0 },
      hips: { x: 0.05, y: 0.06 - s * 0.14, z: 0 },
    });
  }

  // 前進 / 後退（共通の歩行サイクル。back は前後を反転）
  const dir = kind === 'back' ? -1 : 1;
  return merge(readyPose(), {
    thighL: { x: -0.05 - s * swing * dir, y: 0, z: 0.055 },
    thighR: { x: -0.05 + s * swing * dir, y: 0, z: -0.055 },
    shinL: { x: 0.24 + Math.max(0, s) * 0.62 * amt, y: 0, z: 0 },
    shinR: { x: 0.24 + Math.max(0, -s) * 0.62 * amt, y: 0, z: 0 },
    footL: { x: -0.15 - s * 0.18, y: 0, z: 0 },
    footR: { x: -0.15 + s * 0.18, y: 0, z: 0 },
    root: { x: 0, y: -0.055 + Math.abs(c) * 0.03, z: 0 },
    chest: { x: 0.04 + 0.05 * amt, y: 0.05 - s * 0.12 * dir, z: 0 },
    hips: { x: 0.05, y: 0.06 + s * 0.12 * dir, z: 0 },
    ...arm('L', -0.30 - s * 0.34 * dir, 0.34, -0.92, 0),
  });
}

/** Lunge: 大きく踏み込み、ラケットを前に出す */
export function lungePose(t, frontSide = 'R') {
  const k = Math.min(1, Math.max(0, t));
  const e = k * k * (3 - 2 * k);
  const F = frontSide === 'R' ? 'R' : 'L';
  const B = frontSide === 'R' ? 'L' : 'R';
  const rot = {
    hips: { x: 0.10 + e * 0.18, y: 0.04, z: 0 },
    spine: { x: 0.12 + e * 0.10, y: 0.02, z: 0 },
    chest: { x: 0.08 + e * 0.06, y: 0.04, z: 0 },
    head: { x: -0.12, y: 0.02, z: 0 },
    [`thigh${F}`]: { x: -0.16 - e * 0.62, y: 0, z: F === 'R' ? -0.06 : 0.06 },
    [`shin${F}`]: { x: 0.26 + e * 0.30, y: 0, z: 0 },
    [`foot${F}`]: { x: -0.12 + e * 0.22, y: 0, z: 0 },
    [`thigh${B}`]: { x: 0.02 + e * 0.34, y: 0, z: B === 'R' ? -0.10 : 0.10 },
    [`shin${B}`]: { x: 0.22 + e * 0.22, y: 0, z: 0 },
    [`foot${B}`]: { x: -0.34 - e * 0.30, y: 0, z: 0 },
  };
  return merge(readyPose(), rot, {
    root: { x: 0, y: -0.055 - e * 0.16, z: e * 0.10 },
  });
}

/* ------------------------------------------------------------------ */
/* ショット                                                            */
/* ------------------------------------------------------------------ */

const BASE_SHOT = { duration: 0.6, contact: 0.38 };

/**
 * ショットのキーフレーム（右利き用の基準。左利きは mirrorPose で反転）
 * 各 p は readyPose への上書き。
 */
export function shotKeys(type) {
  switch (type) {
    case 'clear':
      return {
        duration: 0.74,
        contact: 0.36,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.32, p: { // テイクバック（身体をひねる / ラケットを頭上後方へ）
            ...arm('R', -2.45, -0.18, -1.30, -0.15),
            ...arm('L', -1.10, 0.55, -0.70, 0),
            chest: { x: -0.10, y: 0.46, z: 0 },
            hips: { x: 0.02, y: 0.26, z: 0 },
            head: { x: -0.22, y: 0.16, z: 0 },
            thighL: { x: 0.02, y: 0, z: 0.06 },
            thighR: { x: -0.12, y: 0, z: -0.06 },
            root: { x: 0, y: 0.005, z: -0.03 },
          } },
          { t: 0.46, p: { // インパクト（高い打点）
            ...arm('R', -2.05, -0.10, -0.34, 0.10),
            ...arm('L', -0.55, 0.45, -1.05, 0),
            chest: { x: 0.06, y: 0.02, z: 0 },
            hips: { x: 0.04, y: 0.02, z: 0 },
            head: { x: -0.30, y: 0.02, z: 0 },
            root: { x: 0, y: 0.02, z: 0.02 },
          } },
          { t: 0.66, p: { // フォロースルー
            ...arm('R', -0.95, -0.50, -0.95, 0),
            ...arm('L', -0.30, 0.34, -0.92, 0),
            chest: { x: 0.10, y: -0.30, z: 0 },
            hips: { x: 0.04, y: -0.14, z: 0 },
            head: { x: -0.06, y: -0.06, z: 0 },
            root: { x: 0, y: -0.02, z: 0.04 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'smash':
      return {
        duration: 0.56,
        contact: 0.34,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.28, p: { // 大きく引く
            ...arm('R', -2.60, -0.20, -1.55, -0.20),
            ...arm('L', -1.25, 0.62, -0.55, 0),
            chest: { x: -0.22, y: 0.52, z: 0 },
            hips: { x: -0.04, y: 0.30, z: 0 },
            head: { x: -0.24, y: 0.18, z: 0 },
            root: { x: 0, y: 0.03, z: -0.04 },
          } },
          { t: 0.44, p: { // インパクト（振り下ろし）
            ...arm('R', -1.85, 0.06, -0.20, 0.25),
            ...arm('L', -0.45, 0.50, -1.15, 0),
            chest: { x: 0.26, y: -0.06, z: 0 },
            hips: { x: 0.10, y: 0.02, z: 0 },
            head: { x: 0.10, y: 0.02, z: 0 },
            root: { x: 0, y: -0.01, z: 0.03 },
          } },
          { t: 0.62, p: { // フォロースルー（身体の前を横切る）
            ...arm('R', -0.55, -0.55, -1.35, 0),
            ...arm('L', -0.25, 0.30, -0.85, 0),
            chest: { x: 0.30, y: -0.48, z: 0 },
            hips: { x: 0.08, y: -0.22, z: 0 },
            head: { x: 0.06, y: -0.10, z: 0 },
            root: { x: 0, y: -0.05, z: 0.05 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'drop':
      return {
        duration: 0.66,
        contact: 0.36,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.30, p: {
            ...arm('R', -2.35, -0.16, -1.35, -0.10),
            ...arm('L', -1.00, 0.50, -0.75, 0),
            chest: { x: -0.08, y: 0.40, z: 0 },
            hips: { x: 0.02, y: 0.20, z: 0 },
            head: { x: -0.20, y: 0.12, z: 0 },
            root: { x: 0, y: 0.005, z: -0.02 },
          } },
          { t: 0.46, p: { // インパクトはコンパクト
            ...arm('R', -1.95, -0.12, -0.48, 0.05),
            ...arm('L', -0.55, 0.44, -1.00, 0),
            chest: { x: 0.04, y: 0.04, z: 0 },
            head: { x: -0.26, y: 0.02, z: 0 },
            root: { x: 0, y: 0.01, z: 0.01 },
          } },
          { t: 0.62, p: { // 小さなフォロースルー
            ...arm('R', -1.55, -0.28, -0.85, 0),
            chest: { x: 0.08, y: -0.10, z: 0 },
            root: { x: 0, y: -0.01, z: 0.02 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'drive':
      return {
        duration: 0.44,
        contact: 0.36,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.26, p: {
            ...arm('R', -0.85, -0.55, -1.20, -0.10),
            ...arm('L', -0.75, 0.45, -1.05, 0),
            chest: { x: 0.06, y: 0.38, z: 0 },
            hips: { x: 0.04, y: 0.18, z: 0 },
            head: { x: -0.10, y: 0.12, z: 0 },
          } },
          { t: 0.46, p: { // 水平に振り抜く
            ...arm('R', -1.05, 0.08, -0.18, 0.15),
            ...arm('L', -0.40, 0.30, -0.95, 0),
            chest: { x: 0.10, y: -0.18, z: 0 },
            hips: { x: 0.06, y: -0.08, z: 0 },
            head: { x: -0.08, y: -0.04, z: 0 },
          } },
          { t: 0.66, p: {
            ...arm('R', -0.80, -0.40, -0.90, 0),
            chest: { x: 0.08, y: -0.34, z: 0 },
            root: { x: 0, y: -0.06, z: 0.03 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'backhand':
      return {
        duration: 0.52,
        contact: 0.36,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.28, p: { // 身体を反転させて引く
            ...arm('R', -1.35, 0.62, -1.55, -0.10),
            ...arm('L', -0.60, 0.30, -1.10, 0),
            chest: { x: 0.04, y: -0.52, z: 0 },
            hips: { x: 0.04, y: -0.26, z: 0 },
            head: { x: -0.08, y: -0.16, z: 0 },
            root: { x: 0, y: -0.01, z: 0 },
          } },
          { t: 0.46, p: { // バックハンド側で打球
            ...arm('R', -1.42, -0.10, -0.22, 0.20),
            ...arm('L', -0.35, 0.42, -0.80, 0),
            chest: { x: 0.10, y: 0.22, z: 0 },
            hips: { x: 0.06, y: 0.12, z: 0 },
            head: { x: -0.10, y: 0.04, z: 0 },
          } },
          { t: 0.66, p: {
            ...arm('R', -0.95, -0.45, -0.75, 0),
            chest: { x: 0.10, y: 0.34, z: 0 },
            root: { x: 0, y: -0.04, z: 0.02 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'serve':
      return {
        duration: 0.78,
        contact: 0.40,
        keys: [
          { t: 0.00, p: {
            ...arm('R', 0.10, -0.30, -0.85, 0),
            ...arm('L', -0.95, 0.30, -1.15, 0), // 左手でシャトルを構える
            chest: { x: 0.10, y: 0.10, z: 0 },
            head: { x: 0.04, y: 0, z: 0 },
          } },
          { t: 0.30, p: { // ラケットを後方へ引く
            ...arm('R', 0.34, -0.34, -0.62, -0.15),
            ...arm('L', -1.05, 0.26, -1.05, 0),
            chest: { x: 0.00, y: 0.22, z: 0 },
            hips: { x: 0.02, y: 0.10, z: 0 },
            head: { x: 0.08, y: 0.04, z: 0 },
            root: { x: 0, y: -0.06, z: -0.02 },
          } },
          { t: 0.48, p: { // 下方から振り上げて打球
            ...arm('R', -1.30, -0.16, -0.30, 0.20),
            ...arm('L', -0.55, 0.36, -0.95, 0),
            chest: { x: 0.14, y: -0.06, z: 0 },
            hips: { x: 0.08, y: -0.02, z: 0 },
            head: { x: -0.04, y: 0.02, z: 0 },
            root: { x: 0, y: -0.02, z: 0.02 },
          } },
          { t: 0.72, p: {
            ...arm('R', -1.05, -0.30, -0.70, 0),
            chest: { x: 0.10, y: 0.04, z: 0 },
            root: { x: 0, y: -0.05, z: 0.03 },
          } },
          { t: 1.00, p: {} },
        ],
      };

    case 'forehand':
    default:
      return {
        duration: 0.5,
        contact: 0.36,
        keys: [
          { t: 0.00, p: {} },
          { t: 0.26, p: {
            ...arm('R', -1.20, -0.50, -1.10, -0.10),
            chest: { x: 0.04, y: 0.34, z: 0 },
            hips: { x: 0.04, y: 0.14, z: 0 },
            head: { x: -0.10, y: 0.10, z: 0 },
          } },
          { t: 0.46, p: {
            ...arm('R', -1.30, 0.02, -0.24, 0.16),
            chest: { x: 0.10, y: -0.12, z: 0 },
            head: { x: -0.10, y: 0, z: 0 },
          } },
          { t: 0.68, p: {
            ...arm('R', -0.85, -0.42, -0.85, 0),
            chest: { x: 0.08, y: -0.28, z: 0 },
            root: { x: 0, y: -0.06, z: 0.03 },
          } },
          { t: 1.00, p: {} },
        ],
      };
  }
}

export function shotTiming(type) {
  const k = shotKeys(type);
  return { duration: k.duration, contact: k.contact };
}

/** キーフレーム補間 */
export function sampleShot(type, t) {
  const { keys } = shotKeys(type);
  const x = Math.max(0, Math.min(1, t));
  const base = readyPose();
  let prev = { t: 0, p: base };
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (x <= k.t) {
      const a = merge(prev.p);
      const b = merge(base, k.p);
      const span = Math.max(1e-6, k.t - prev.t);
      let u = (x - prev.t) / span;
      u = u * u * (3 - 2 * u);          // smoothstep
      return lerpPose(a, b, u);
    }
    prev = { t: k.t, p: merge(base, k.p) };
  }
  return merge(base);
}

/** ポーズ同士の合成（オフセット加算的に使う） */
export function addPose(a, b, w = 1) {
  const rot = {};
  for (const key of Object.keys(a.rot)) {
    const ra = a.rot[key] || Z;
    const rb = (b.rot && b.rot[key]) || Z;
    rot[key] = { x: ra.x + rb.x * w, y: ra.y + rb.y * w, z: ra.z + rb.z * w };
  }
  const roots = { ...a.root };
  if (b.root) {
    roots.x += b.root.x * w;
    roots.y += b.root.y * w;
    roots.z += b.root.z * w;
  }
  return { rot, root: roots, yaw: (a.yaw || 0) + (b.yaw || 0) * w };
}

export const SHOT_KINDS = ['forehand', 'backhand', 'clear', 'drop', 'drive', 'smash', 'serve'];
