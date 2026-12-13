/**
 * デフォルメ選手の骨格（v1.6.2）
 * ------------------------------------------------------------------
 * Humanoid リグを数値で定義する。座標は「正面 = +Z / 上 = +Y / 単位 m」。
 * 総身長 1.61m・頭部直径 0.34m（約4.7頭身）のゲーム向けプロポーション。
 *
 * 依存なし（Three.js を読み込まない）ので Node でもそのまま検証できる。
 */

/** 骨格定義: pos は親からの相対位置 */
export const BONE_DEFS = [
  { name: 'hips', parent: null, pos: [0, 0.78, 0] },
  { name: 'spine', parent: 'hips', pos: [0, 0.10, 0] },
  { name: 'chest', parent: 'spine', pos: [0, 0.15, 0] },
  { name: 'neck', parent: 'chest', pos: [0, 0.15, 0] },
  { name: 'head', parent: 'neck', pos: [0, 0.06, 0] },

  { name: 'shoulderL', parent: 'chest', pos: [0.075, 0.10, 0] },
  { name: 'upperArmL', parent: 'shoulderL', pos: [0.05, 0, 0] },
  { name: 'foreArmL', parent: 'upperArmL', pos: [0, -0.215, 0] },
  { name: 'handL', parent: 'foreArmL', pos: [0, -0.185, 0] },

  { name: 'shoulderR', parent: 'chest', pos: [-0.075, 0.10, 0] },
  { name: 'upperArmR', parent: 'shoulderR', pos: [-0.05, 0, 0] },
  { name: 'foreArmR', parent: 'upperArmR', pos: [0, -0.215, 0] },
  { name: 'handR', parent: 'foreArmR', pos: [0, -0.185, 0] },

  { name: 'thighL', parent: 'hips', pos: [0.078, -0.02, 0] },
  { name: 'shinL', parent: 'thighL', pos: [0, -0.345, 0] },
  { name: 'footL', parent: 'shinL', pos: [0, -0.335, 0] },
  { name: 'toeL', parent: 'footL', pos: [0, -0.025, 0.11] },

  { name: 'thighR', parent: 'hips', pos: [-0.078, -0.02, 0] },
  { name: 'shinR', parent: 'thighR', pos: [0, -0.345, 0] },
  { name: 'footR', parent: 'shinR', pos: [0, -0.335, 0] },
  { name: 'toeR', parent: 'footR', pos: [0, -0.025, 0.11] },
];

/** ラケットを持つ手（利き手から決める） */
export function racketHand(handedness) {
  return handedness === 'left' ? 'L' : 'R';
}

/** その他の手 */
export function freeHand(handedness) {
  return handedness === 'left' ? 'R' : 'L';
}

/** 骨のバインド姿勢（ワールド座標での関節位置）を返す */
export function bindPositions() {
  const map = {};
  for (const def of BONE_DEFS) {
    const p = def.parent ? map[def.parent] : [0, 0, 0];
    map[def.name] = [p[0] + def.pos[0], p[1] + def.pos[1], p[2] + def.pos[2]];
  }
  return map;
}

/** 主要寸法（UI 表示や検証で使う） */
export function skeletonMetrics() {
  const p = bindPositions();
  const headTop = p.head[1] + 0.06 + 0.345;   // head の中心 + 頭部半径
  return {
    height: +(headTop).toFixed(3),
    headHeight: 0.345,
    heads: +(headTop / 0.345).toFixed(2),

    shoulderY: +p.upperArmL[1].toFixed(3),
    shoulderWidth: +(p.upperArmL[0] * 2).toFixed(3),
    hipY: +p.hips[1].toFixed(3),
    hipWidth: +(p.thighL[0] * 2).toFixed(3),
    kneeY: +p.shinL[1].toFixed(3),
    ankleY: +p.footL[1].toFixed(3),
    armLength: +(0.215 + 0.185).toFixed(3),
    legLength: +(0.345 + 0.335).toFixed(3),
    bones: BONE_DEFS.length,
  };
}

/** ラケット寸法（手のローカル座標で -Y 方向へ伸びる） */
export const RACKET = {
  grip: 0.155,
  shaft: 0.135,
  headRy: 0.115,    // フレーム半径（長軸）
  headRx: 0.092,    // フレーム半径（短軸）
  faceOffset: 0.155, // 手からフェイス中心まで（グリップ+シャフト+headRy）
  thickness: 0.012,
};

/** フェイス中心（手のローカル座標） */
export function racketFaceLocal() {
  return [0, -(RACKET.grip + RACKET.shaft + RACKET.headRy), 0];
}
