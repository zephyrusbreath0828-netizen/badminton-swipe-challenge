/**
 * ラケットとシャトルの接触判定（v1.6.2）
 * ------------------------------------------------------------------
 * 描画と同じ fk.js の計算だけで判定するため、見た目とズレない。
 *  - フェイス中心とシャトルの距離
 *  - フェイス面（法線方向の厚み + 面内半径）
 *  - スイングの有効段階（アニメの contact 付近）
 */
import { solveBones, racketFrame } from './fk.js';
import { RACKET } from './skeleton.js';

/** フェイスの面内半径（当たり判定用の実効半径） */
export const FACE_RADIUS = RACKET.headRy * 1.35;

/** 面の厚み方向の許容（前後） */
export const FACE_THICKNESS = 0.16;

/** スイング中の有効ウィンドウ（contact を中心に ±この割合） */
export const SWING_WINDOW = 0.16;

/**
 * ラケットフェイスと点の接触判定
 * @param {{center:number[],normal:number[],tangent:number[]}} face
 * @param {number[]} point
 * @param {{radius?:number,thickness?:number}} o
 */
export function faceDistance(face, point, o = {}) {
  const dx = point[0] - face.center[0];
  const dy = point[1] - face.center[1];
  const dz = point[2] - face.center[2];
  const dist = Math.hypot(dx, dy, dz);

  const along = dx * face.normal[0] + dy * face.normal[1] + dz * face.normal[2];
  const inPlane = Math.sqrt(Math.max(0, dist * dist - along * along));
  const radius = o.radius ?? FACE_RADIUS;
  const thickness = o.thickness ?? FACE_THICKNESS;

  return {
    dist,
    along,
    inPlane,
    hit: dist <= radius + thickness && Math.abs(along) <= thickness + 0.06 && inPlane <= radius,
  };
}

/**
 * ショットの接触点までの「狙い」を解く。
 * 関節 3 自由度（upperArm.x / upperArm.z / foreArm.x）を
 * 座標降下で調整し、フェイス中心を目標点へ寄せる。
 *
 * @param {object} pose コンタクト時点のポーズ
 * @param {'L'|'R'} hand
 * @param {number[]} target 目標点（キャラクターのローカル座標）
 * @param {{limit?:number}} o
 * @returns {{pose:object, err:number, from:number[]}}
 */
export function aimRacket(pose, hand, target, o = {}) {
  const limit = o.limit ?? 0.42;
  const out = {
    rot: {},
    root: { ...(pose.root || { x: 0, y: 0, z: 0 }) },
    yaw: pose.yaw || 0,
  };
  for (const k of Object.keys(pose.rot || {})) out.rot[k] = { ...pose.rot[k] };

  const up = `upperArm${hand}`;
  const fore = `foreArm${hand}`;
  const sh = `shoulder${hand}`;
  const wrist = `hand${hand}`;
  const distTo = (p) => {
    const bones = solveBones(p);
    const face = racketFrame(bones, hand);
    return {
      err: Math.hypot(face.center[0] - target[0], face.center[1] - target[1], face.center[2] - target[2]),
      center: face.center,
    };
  };

  let best = distTo(out);
  const step0 = 0.55;
  for (let iter = 0; iter < 9; iter += 1) {
    const step = step0 / (iter * 0.6 + 1);
    let improved = false;
    for (const [bone, axis, lo, hi] of [
      [up, 'x', -3.0, 1.3],
      [up, 'z', -1.6, 1.6],
      [fore, 'x', -2.6, 0.6],
      [wrist, 'x', -1.2, 1.2],
      [sh, 'z', -0.6, 0.6],
      ['__rootX', '', -0.26, 0.26],
      ['__rootZ', '', -0.26, 0.26],
    ]) {
      const isRoot = bone.charCodeAt(0) === 95;   // '__rootX' / '__rootZ'
      const read = () => (isRoot ? out.root[axis === '' ? (bone === '__rootX' ? 'x' : 'z') : axis] : out.rot[bone][axis]);
      const write = (v) => {
        if (isRoot) out.root[bone === '__rootX' ? 'x' : 'z'] = v;
        else out.rot[bone][axis] = v;
      };
      if (!isRoot && !out.rot[bone]) out.rot[bone] = { x: 0, y: 0, z: 0 };
      for (const dir of [-1, 1]) {
        const cur = read();
        const next = Math.max(lo, Math.min(hi, cur + dir * step));
        if (next === cur) continue;
        write(next);
        const r = distTo(out);
        if (r.err < best.err - 1e-4) {
          best = r;
          improved = true;
        } else {
          write(cur);
        }
      }
    }
    if (!improved) break;
  }

  return { pose: out, err: best.err, from: best.center, limit };
}

/**
 * ポーズの接触点（ラケットフェイス中心）を返す
 */
export function contactPoint(pose, hand) {
  const bones = solveBones(pose);
  return racketFrame(bones, hand);
}

/** ポーズが接地しているか（左右のつま先の最低 y） */
export function groundClearance(pose) {
  const bones = solveBones(pose);
  const toY = (n) => bones[n][13];
  return Math.min(toY('toeL') - 0.02, toY('toeR') - 0.02);
}
