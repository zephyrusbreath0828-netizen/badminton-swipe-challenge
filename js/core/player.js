/**
 * プレイヤーキャラクター（v1.6.2）
 * ------------------------------------------------------------------
 * 移動は自動（従来どおり）。スイングはアニメーションと同じクリップで駆動し、
 * コンタクトのフレームでラケットフェイスの位置を返す。
 * 描画・判定は同じ FK（fk.js）を使うため、見た目と当たり判定がズレない。
 */
import { CONFIG } from '../config.js';
import { approach, clamp } from './math.js';
import { Animator } from '../render/chibi/animator.js';
import { sampleShot, shotTiming } from '../render/chibi/poses.js';
import { solveBones, racketFrame } from '../render/chibi/fk.js';
import { aimRacket } from '../render/chibi/contact.js';

const P = CONFIG.player;
const AIM_BONES = (hand) => [`upperArm${hand}`, `foreArm${hand}`, `hand${hand}`];

export class Player {
  constructor(handedness = 'right') {
    this.handedness = handedness;
    this.speedMul = 1;
    this.reachMul = 1;
    this.fatigue = 0;
    this.anim = new Animator();
    this.reset();
  }

  get hand() { return this.handedness === 'left' ? 'L' : 'R'; }

  setAbilities({ speedMul = 1, reachMul = 1 } = {}) {
    this.speedMul = speedMul;
    this.reachMul = reachMul;
  }

  setFatigue(f = 0) {
    this.fatigue = clamp(f, 0, 1);
  }

  reset() {
    this.x = 0;
    this.z = P.homeZ;
    this.vx = 0;
    this.vz = 0;
    this.targetX = 0;
    this.targetZ = P.homeZ;
    this.facing = 0;
    this.hitFlash = 0;
    this.speed = 0;
    this.runPhase = 0;
    this.aimDelta = null;
    this.swingInfo = null;
    this.lunge = 0;
    this.anim = new Animator();
  }

  setHandedness(h) {
    this.handedness = h === 'left' ? 'left' : 'right';
  }

  setTarget(x, z) {
    this.targetX = clamp(x, P.minX, P.maxX);
    this.targetZ = clamp(z, P.minZ, P.maxZ);
  }

  /** 向きを合わせる（+Z が正面） */
  faceToward(x, z) {
    const dx = x - this.x;
    const dz = z - this.z;
    if (Math.hypot(dx, dz) < 0.05) return;
    this.faceYaw = Math.atan2(dx, dz);
  }

  get swingActive() { return this.anim.isSwinging; }

  get swingT() {
    const s = this.anim.swing;
    return s ? s.t : 1;
  }

  get swingKind() {
    const s = this.anim.swing;
    return s ? s.type : 'forehand';
  }

  /** 互換 API: スイング開始（種類だけ指定） */
  swing(kind = 'forehand') {
    this.startSwing(kind);
  }

  /**
   * スイング開始（狙い付き）
   * @param {string} type forehand|backhand|clear|drop|drive|smash|serve
   * @param {number[]|null} targetLocal 狙う点（キャラクターのローカル座標）
   */
  startSwing(type, targetLocal = null, yaw = null) {
    if (this.anim.isSwinging) return false;
    if (typeof yaw === 'number') this.facing = yaw;
    this.anim.startSwing(type);
    this.aimDelta = null;
    if (targetLocal) {
      const contact = Animator.contactPose(type);
      const base = { ...contact, yaw: 0 };
      const aimed = aimRacket(base, this.hand, targetLocal);
      const delta = {};
      for (const bone of AIM_BONES(this.hand)) {
        const a = aimed.pose.rot[bone] || { x: 0, y: 0, z: 0 };
        const b = (contact.rot[bone] || { x: 0, y: 0, z: 0 });
        delta[bone] = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
      }
      this.aimDelta = delta;
      this.aimError = aimed.err;
    }
    this.swingInfo = {
      type,
      hand: this.hand,
      contactAt: shotTiming(type).contact,
      duration: shotTiming(type).duration,
    };
    return true;
  }

  onHit() {
    this.hitFlash = 1;
  }

  /** スイング中に実際に描画されるポーズ（狙いオフセット込み） */
  pose() {
    const p = this.anim.pose;
    if (!this.aimDelta) return { ...p, yaw: this.facing };
    const rot = { ...p.rot };
    for (const bone of Object.keys(this.aimDelta)) {
      const cur = rot[bone] || { x: 0, y: 0, z: 0 };
      const d = this.aimDelta[bone];
      rot[bone] = { x: cur.x + d.x, y: cur.y + d.y, z: cur.z + d.z };
    }
    return { ...p, rot, yaw: this.facing };
  }

  /** コンタクト時点のフェイス位置（キャラクター原点基準 / ワールド込み） */
  contactFrame() {
    const p = this.pose();
    const face = racketFrame(solveBones(p), this.hand);
    return {
      local: face.center,
      world: [face.center[0] + this.x, face.center[1], face.center[2] + this.z],
      normal: face.normal,
      inPlane: face.inPlane,
    };
  }

  /** コンタクトフレームに到達したか（1 スイング 1 回だけ true） */
  consumeContact() {
    return this.anim.consumeContact();
  }

  /** サーブ前など、シャトルを手で持つ位置 */
  handHold() {
    const p = this.pose();
    const bones = solveBones(p);
    const hand = bones[`hand${this.hand}`];
    return [hand[12] + this.x, hand[13] + 0.02, hand[14] + this.z];
  }

  update(dt) {
    const dx = this.targetX - this.x;
    const dz = this.targetZ - this.z;
    const d = Math.hypot(dx, dz);
    const maxSpeed = P.moveSpeed * this.speedMul * (1 - 0.18 * this.fatigue);

    if (d > 0.02) {
      const desiredSpeed = Math.min(maxSpeed, d * 9);
      const nx = dx / (d || 1);
      const nz = dz / (d || 1);
      this.vx = approach(this.vx, nx * desiredSpeed, P.accel * dt);
      this.vz = approach(this.vz, nz * desiredSpeed, P.accel * dt);
    } else {
      this.vx = approach(this.vx, 0, P.accel * 1.4 * dt);
      this.vz = approach(this.vz, 0, P.accel * 1.4 * dt);
    }

    this.x = clamp(this.x + this.vx * dt, P.minX, P.maxX);
    this.z = clamp(this.z + this.vz * dt, P.minZ, P.maxZ);
    this.speed = Math.hypot(this.vx, this.vz);
    this.runPhase += dt * (2.2 + this.speed * 1.15);

    // 向き: 指定がなければ進行方向 → なければネット方向
    if (typeof this.faceYaw === 'number') {
      this.facing += shortestAngle(this.facing, this.faceYaw) * Math.min(1, dt * 9);
      this.faceYaw = null;
    } else if (this.speed > 0.35) {
      const want = Math.atan2(this.vx, this.vz);
      this.facing += shortestAngle(this.facing, want) * Math.min(1, dt * 6);
    }

    this.anim.setMotion({ vx: this.vx, vz: this.vz });
    this.anim.update(dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 3.2);
  }

  /** ラケットが届く範囲（物理リーチ。フェイス位置ベースの判定は game 側） */
  canReach(shuttle) {
    if (!shuttle.inFlight) return false;
    if (shuttle.lastHitter === 'player') return false;
    const dz = Math.abs(shuttle.pos.z - this.z);
    const dx = Math.abs(shuttle.pos.x - this.x);
    return dz <= P.reachZ * this.reachMul
      && dx <= P.reachX * this.reachMul
      && shuttle.pos.y <= P.maxContactY && shuttle.pos.y >= 0;
  }

  get swingEase() {
    return this.swingT;
  }
}

export function shortestAngle(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export { sampleShot };
