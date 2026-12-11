/**
 * 試合用 3D 選手（v1.4.0）
 * ------------------------------------------------------------------
 * AvatarStage と同じ Three.js モデルをオフスクリーンに描画し、
 * 既存の Canvas 2D 描画ループへ drawImage で合成する。
 * WebGL が使えない端末では ok=false を返し、呼び出し側が 2D 描画へ戻す。
 */
import { Player3D as Sprite3D } from './avatar3d.js';
import { normalizeAvatar } from '../core/avatar.js';

export class Player3D {
  constructor() {
    this.impl = null;
    this.ok = false;
    this.failed = false;
    this.avatar = null;
    this.canvas = null;
    this.acc = 0;
    this.last = 0;
    this._key = null;
  }

  setAvatar(input) {
    this.avatar = input ? normalizeAvatar(input) : null;
    if (!this.avatar) {
      this.ok = false;
      return;
    }
    this._ensure();
  }

  _ensure() {
    if (this.impl || this.failed) return;
    try {
      this.impl = new Sprite3D({ width: 300, height: 440 });
      this.ok = !!this.impl.ok;
      if (!this.ok) this.failed = true;
    } catch (e) {
      this.failed = true;
      this.ok = false;
      return;
    }
    if (this.ok && this.avatar) {
      try {
        this.impl.setAvatar(this.avatar);
      } catch (e) {
        this.ok = false;
        this.failed = true;
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x:number,y:number,scale:number,pose:string,time:number}} o
   * @returns {boolean} 描画したか（false なら 2D フォールバック）
   */
  draw(ctx, o) {
    if (!this.avatar) return false;
    this._ensure();
    if (!this.ok || !this.impl) return false;

    const dt = Math.min(0.12, Math.max(0, o.time - this.last));
    this.last = o.time;
    this.acc += dt;

    // 30fps で 3D を更新（描画負荷を抑えつつ 60fps のゲームループに追従）
    if (!this.canvas || this.acc >= 1 / 30) {
      const next = this.impl.render(Math.max(this.acc, 1 / 60), o.pose);
      if (next) this.canvas = next;
      this.acc = 0;
    }
    if (!this.canvas) return false;

    const meters = this.avatar.height / 100;
    const h = o.scale * meters * 1.18;
    const w = h * (this.canvas.width / this.canvas.height);
    ctx.drawImage(this.canvas, o.x - w / 2, o.y - h * 0.94, w, h);
    return true;
  }
}
