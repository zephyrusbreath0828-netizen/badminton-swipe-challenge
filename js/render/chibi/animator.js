/**
 * アニメーション状態管理（v1.6.2）
 * ------------------------------------------------------------------
 * Idle / Ready / Move / Lunge / PrepareShot / Swing / Contact /
 * FollowThrough / Recovery を管理し、遷移は指数ブレンドで滑らかにする。
 * スイング中はクリップを 100% で駆動（コンタクトのタイミングを厳密に保つ）。
 *
 * Three.js 非依存。ゲームロジック（接触判定）と描画の両方が同じポーズを使う。
 */
import { readyPose, idlePose, readyStepPose, movePose, lungePose, sampleShot, shotTiming } from './poses.js';
import { lerpPose } from './fk.js';

/** 1 歩行サイクルで進む距離（m）。pose の振幅と一致させる（tools/anim-check で検証） */
export const STRIDE = 0.73;

export const PHASES = ['Idle', 'Ready', 'Move', 'Lunge', 'PrepareShot', 'Swing', 'Contact', 'FollowThrough', 'Recovery'];

export class Animator {
  constructor() {
    this.time = 0;
    this.phase = 0;          // 歩行位相 0..2π
    this.speed = 0;
    this.lateral = 0;
    this.forward = 0;
    this.kind = 'fwd';
    this.moving = false;
    this.lungeT = 0;
    this.swing = null;
    this.stepT = 0;
    this.pose = readyPose();
    this.state = 'Ready';
    this.prev = { state: 'Ready', pose: this.pose };
    this.swingWeight = 0;
    this.blend = 1;
    this._frozen = null;
    this.lastContact = null;
  }

  /** 移動情報を更新（速度 m/s） */
  setMotion({ vx = 0, vz = 0 } = {}) {
    const speed = Math.hypot(vx, vz);
    this.speed = speed;
    this.moving = speed > 0.12;
    this.forward = vz;
    this.lateral = vx;
    if (this.moving) {
      const fx = Math.abs(vx);
      const fz = Math.abs(vz);
      if (fz > fx * 1.35) this.kind = vz > 0 ? 'fwd' : 'back';
      else if (fx > fz * 1.35) this.kind = 'side';
      else this.kind = 'cross';
    }
  }

  /** ランジ開始 */
  startLunge(frontSide = 'R') {
    if (this.swing) return;
    this.lungeT = 0;
    this.lungeSide = frontSide;
  }

  /**
   * スイング開始
   * @param {string} type forehand|backhand|clear|drop|drive|smash|serve
   */
  startSwing(type) {
    const timing = shotTiming(type);
    this.swing = {
      type,
      t: 0,
      dur: timing.duration,
      contactAt: timing.contact,
      fired: false,
      entered: false,
    };
    this._frozen = this.pose;
    this.swingWeight = 0;
    this.state = 'Swing';
  }

  /** スイングのコンタクト時刻（残り秒） */
  get contactIn() {
    if (!this.swing) return Infinity;
    return Math.max(0, this.swing.dur * this.swing.contactAt - this.swing.t * this.swing.dur);
  }

  get isSwinging() {
    return !!this.swing;
  }

  /** スイングがコンタクト段階に入った瞬間に true（1回だけ） */
  consumeContact() {
    if (!this.swing) return false;
    const p = this.swing.t;
    if (!this.swing.fired && p >= this.swing.contactAt) {
      this.swing.fired = true;
      return true;
    }
    return false;
  }

  /** コンタクト時点のポーズ（狙いを解くのに使う） */
  static contactPose(type) {
    const timing = shotTiming(type);
    return sampleShot(type, timing.contact);
  }

  update(dt) {
    this.time += dt;
    const dist = this.speed * dt;
    if (this.moving) {
      this.phase = (this.phase + (dist / STRIDE) * Math.PI * 2) % (Math.PI * 2);
      this.stepT += dt;
    } else {
      this.stepT += dt;
      // 構えながらの細かなステップ（棒立ち防止）
      this.phase = (this.phase + dt * 0.9) % (Math.PI * 2);
    }

    let target;
    let k = 14;

    if (this.swing) {
      const s = this.swing;
      s.t = Math.min(1, s.t + dt / s.dur);
      target = sampleShot(s.type, s.t);
      this.swingWeight = Math.min(1, this.swingWeight + dt / 0.08);
      if (s.t >= s.contactAt && s.t < s.contactAt + 0.08) this.state = 'Contact';
      else if (s.t < s.contactAt) this.state = 'PrepareShot';
      else this.state = 'FollowThrough';
      if (this._frozen) target = lerpPose(this._frozen, target, ease(this.swingWeight));
      this.pose = target;
      if (s.t >= 1) {
        this.swing = null;
        this._frozen = this.pose;
        this.swingWeight = 0;
        this.state = 'Recovery';
        this.recoverT = 0;
      }
      return this.pose;
    }

    if (this.state === 'Recovery') {
      this.recoverT = (this.recoverT || 0) + dt;
      if (this.recoverT > 0.18) this.state = this.moving ? 'Move' : 'Ready';
    }

    if (this.lungeT < 1 && this.lungeT > 0) {
      this.lungeT = Math.min(1, this.lungeT + dt / 0.22);
      target = lungePose(this.lungeT, this.lungeSide);
      this.state = 'Lunge';
      k = 20;
      if (this.lungeT >= 1) this.state = 'Recovery';
    } else if (this.moving) {
      const amt = Math.min(1.4, this.speed / 3.2);
      target = movePose(this.phase / (Math.PI * 2), {
        kind: this.kind,
        side: Math.sign(this.lateral) || 1,
        amount: amt,
      });
      this.state = 'Move';
      k = 16;
    } else if (this.stepT > 0.9) {
      target = readyStepPose(this.time);
      this.state = 'Ready';
      k = 10;
    } else {
      target = idlePose(this.time);
      this.state = 'Ready';
      k = 8;
    }

    if (this._frozen) {
      // スイング後の復帰（急に初期姿勢へ戻さない）
      const u = Math.min(1, dt * (this.state === 'Recovery' ? 8 : 12));
      this.pose = lerpPose(this._frozen, target, u);
      if (this.state !== 'Recovery') this._frozen = this.pose;
      else {
        this.pose = lerpPose(this._frozen, target, Math.min(1, (this.recoverT || 0) / 0.2));
        if ((this.recoverT || 0) >= 0.2) this._frozen = null;
      }
      return this.pose;
    }

    const w = 1 - Math.exp(-k * dt);
    this.pose = lerpPose(this.pose, target, w);
    return this.pose;
  }
}

function ease(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
