/**
 * 試合用 3D 選手スプライト（v1.6.2）
 * ------------------------------------------------------------------
 * ChibiRig をオフスクリーンに描画し、Canvas 2D のゲーム画面へ合成する。
 * ポーズは Animator（ゲームロジックと共通）が決定する。
 */
import * as THREE from '../vendor/three.module.js';
import { ChibiRig } from './chibi/rig.js';

function makeRenderer(canvas) {
  try {
    const r = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
    });
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    return r;
  } catch (e) {
    return null;
  }
}

export class ActorSprite {
  constructor({ width = 260, height = 380, back = false } = {}) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.renderer = makeRenderer(this.canvas);
    this.ok = !!this.renderer;
    this.back = back;       // true = 背後から（プレイヤー）
    if (!this.ok) return;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(24, width / height, 0.1, 30);
    this.scene.add(new THREE.HemisphereLight(0xf2fbff, 0x4a5c74, 2.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.05);
    key.position.set(-1.8, 3.2, 2.4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x7fe6ff, 1.5);
    rim.position.set(1.2, 2.0, -2.6);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffc38a, 0.55);
    fill.position.set(2.0, 0.8, 1.2);
    this.scene.add(fill);

    const h = 1.62;
    const dir = back ? -1 : 1;
    this.camera.position.set(h * 0.10 * dir, h * 0.55, h * 3.05 * dir);
    this.camera.lookAt(0, h * 0.50, 0);
    this.renderer.setSize(width, height, false);
  }

  setCharacter(config) {
    if (!this.ok) return;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = new ChibiRig({ ...config, outline: false });
    this.holder = new THREE.Group();
    // プレイヤー = 背後から（背中）/ AI = 正面から
    this.holder.rotation.y = this.back ? 0 : Math.PI;
    this.holder.add(this.rig.root);
    this.scene.add(this.holder);
    this.holder.updateMatrixWorld(true);
  }

  render(pose) {
    if (!this.ok || !this.rig) return null;
    this.rig.setPose(pose);
    this.holder.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }
}

export class Player3D {
  constructor() {
    this.player = null;
    this.ai = null;
    this.ok = false;
    this.failed = false;
    this.acc = 0;
    this.last = 0;
  }

  setCharacters(playerAvatar, aiAvatar) {
    this._ensure();
    if (!this.ok) return;
    try {
      if (playerAvatar) this.player.setCharacter(playerAvatar);
      if (aiAvatar) this.ai.setCharacter(aiAvatar);
    } catch (e) {
      this.ok = false;
      this.failed = true;
    }
  }

  _ensure() {
    if (this.player || this.failed) return;
    try {
      this.player = new ActorSprite({ width: 260, height: 400, back: true });
      this.ai = new ActorSprite({ width: 260, height: 400, back: false });
      this.ok = !!(this.player.ok && this.ai.ok);
      if (!this.ok) this.failed = true;
    } catch (e) {
      this.failed = true;
      this.ok = false;
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{side:'player'|'ai', x:number, y:number, scale:number, pose:object, time:number}} o
   */
  draw(ctx, o) {
    this._ensure();
    if (!this.ok) return false;
    const actor = o.side === 'ai' ? this.ai : this.player;
    if (!actor || !actor.rig) return false;

    const dt = Math.min(0.12, Math.max(0, o.time - this.last));
    this.last = o.time;
    this.acc += dt;
    if (!actor.canvas2 || this.acc >= 1 / 30) {
      actor.canvas2 = actor.render(o.pose);
      this.acc = 0;
    }
    if (!actor.canvas2) return false;

    const h = o.scale * 1.62;
    const w = h * (actor.canvas.width / actor.canvas.height);
    if (actor.back) {
      // 背後カメラの映像は左右がゲーム画面と逆になるため、合成時に反転する
      ctx.save();
      ctx.translate(o.x, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(actor.canvas2, -w / 2, o.y - h, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(actor.canvas2, o.x - w / 2, o.y - h, w, h);
    }
    return true;
  }
}
