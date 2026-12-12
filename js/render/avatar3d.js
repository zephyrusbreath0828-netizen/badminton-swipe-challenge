/**
 * Three.js アバターステージ / アニメーション（v1.4.0）
 * ------------------------------------------------------------------
 *  - AvatarStage : 編集画面のリアルタイム 3D プレビュー（ドラッグ回転・ピンチ・ダブルタップ）
 *  - poseFor()   : 13 種のアニメーション（Idle〜Defeat）を関節回転として生成
 *  - Player3D    : 試合用のオフスクリーン描画（Canvas 2D へ合成）
 */
import * as THREE from '../vendor/three.module.js';
import { buildAvatarModel, disposeObject } from './avatar_mesh.js';
import { normalizeAvatar, avatarKey, avatarMeterScale } from '../core/avatar.js';

/* ------------------------------------------------------------------ */
/* ポーズ定義                                                          */
/* ------------------------------------------------------------------ */
const HALF = Math.PI / 2;

export const CLIPS = [
  'idle', 'walk', 'run', 'ready', 'forehand', 'backhand', 'serve',
  'drive', 'drop', 'clear', 'smash', 'victory', 'defeat',
];

export const CLIP_LABEL = {
  idle: 'Idle', walk: 'Walk', run: 'Run', ready: 'Ready',
  forehand: 'Forehand', backhand: 'Backhand', serve: 'Serve',
  drive: 'Drive', drop: 'Drop', clear: 'Clear', smash: 'Smash',
  victory: 'Victory', defeat: 'Defeat',
};

const NO_POSE = {
  hips: { x: 0, y: 0, z: 0, py: 0 },
  spine: { x: 0, y: 0, z: 0 },
  chest: { x: 0, y: 0, z: 0 },
  neck: { x: 0, y: 0, z: 0 },
  head: { x: 0, y: 0, z: 0 },
  shL: { x: 0, y: 0, z: 0 },
  shR: { x: 0, y: 0, z: 0 },
  elL: { x: 0, y: 0, z: 0 },
  elR: { x: 0, y: 0, z: 0 },
  hipL: { x: 0, y: 0, z: 0 },
  hipR: { x: 0, y: 0, z: 0 },
  kneeL: { x: 0, y: 0, z: 0 },
  kneeR: { x: 0, y: 0, z: 0 },
  ankleL: { x: 0, y: 0, z: 0 },
  ankleR: { x: 0, y: 0, z: 0 },
};

function basePose() {
  const p = {};
  for (const k of Object.keys(NO_POSE)) p[k] = { ...NO_POSE[k] };
  // 立ち姿: 腕は体側、少し外へ
  p.shL.z = 0.14;
  p.shR.z = -0.14;
  p.elL.x = -0.10;
  p.elR.x = -0.10;
  return p;
}

const sin = Math.sin;
const cos = Math.cos;

/** クリップ名と時刻から関節角度を返す */
export function poseFor(name, t = 0) {
  const p = basePose();
  const w = t;
  switch (name) {
    case 'walk': {
      const s = sin(w * 6.0);
      p.hipL.x = s * 0.55;
      p.hipR.x = -s * 0.55;
      p.kneeL.x = Math.max(0, -s) * 0.65;
      p.kneeR.x = Math.max(0, s) * 0.65;
      p.shL.x = -s * 0.42;
      p.shR.x = s * 0.42;
      p.elL.x = -0.25;
      p.elR.x = -0.25;
      p.chest.y = s * 0.10;
      p.hips.py = -Math.abs(cos(w * 6.0)) * 0.012;
      break;
    }
    case 'run': {
      const s = sin(w * 9.0);
      const c = cos(w * 9.0);
      p.hipL.x = s * 0.95 + 0.10;
      p.hipR.x = -s * 0.95 + 0.10;
      p.kneeL.x = 0.55 + Math.max(0, -s) * 0.95;
      p.kneeR.x = 0.55 + Math.max(0, s) * 0.95;
      p.ankleL.x = -0.2 + s * 0.2;
      p.ankleR.x = -0.2 - s * 0.2;
      p.shL.x = -s * 0.95;
      p.shR.x = s * 0.95;
      p.elL.x = -1.05;
      p.elR.x = -1.05;
      p.chest.x = 0.16;
      p.chest.y = s * 0.14;
      p.hips.py = Math.abs(c) * 0.03;
      break;
    }
    case 'ready': {
      p.hips.py = -0.045;
      p.hipL.x = 0.22;
      p.hipR.x = 0.22;
      p.kneeL.x = 0.38;
      p.kneeR.x = 0.38;
      p.chest.x = 0.14;
      p.shL.x = -0.85;
      p.shL.z = 0.42;
      p.elL.x = -1.05;
      p.shR.x = -1.25;
      p.shR.z = -0.30;
      p.elR.x = -0.85;
      p.head.x = -0.08;
      break;
    }
    case 'forehand': {
      const k = (sin(w * 3.2 - HALF) + 1) / 2; // 0..1
      p.hips.y = -0.42 + k * 0.70;
      p.chest.y = -0.30 + k * 0.62;
      p.chest.x = 0.06;
      p.shR.x = -1.05 - k * 0.75;
      p.shR.z = -0.55 - k * 0.35;
      p.shR.y = -0.25 + k * 0.55;
      p.elR.x = -0.55 - (1 - k) * 0.55;
      p.shL.x = -0.55;
      p.shL.z = 0.55;
      p.elL.x = -0.95;
      p.kneeL.x = 0.22;
      p.kneeR.x = 0.18;
      p.hipL.x = 0.10;
      p.hipR.x = 0.10;
      break;
    }
    case 'backhand': {
      const k = (sin(w * 3.2 - HALF) + 1) / 2;
      p.hips.y = 0.42 - k * 0.70;
      p.chest.y = 0.30 - k * 0.62;
      p.shR.x = -1.55 - k * 0.35;
      p.shR.z = 0.18 + k * 0.42;
      p.shR.y = 0.35 - k * 0.55;
      p.elR.x = -1.15 + k * 0.35;
      p.shL.x = -0.45;
      p.shL.z = 0.60;
      p.elL.x = -0.85;
      p.kneeL.x = 0.24;
      p.kneeR.x = 0.20;
      break;
    }
    case 'serve': {
      const k = (sin(w * 2.2 - HALF) + 1) / 2;
      const armUp = Math.max(0, k * 1.6 - 0.25);
      p.shR.x = -0.35 - armUp * 1.85;
      p.shR.z = -0.25 + armUp * 0.30;
      p.elR.x = -0.35 - armUp * 0.35;
      p.shL.x = -1.15;
      p.shL.z = 0.35;
      p.elL.x = -0.75;
      p.chest.x = -0.10 + armUp * 0.22;
      p.head.x = -0.12 - armUp * 0.18;
      p.hips.py = 0.012 + armUp * 0.02;
      p.kneeL.x = 0.14;
      p.kneeR.x = 0.10;
      break;
    }
    case 'drive': {
      const k = (sin(w * 4.4 - HALF) + 1) / 2;
      p.chest.y = -0.44 + k * 0.72;
      p.shR.x = -1.15;
      p.shR.z = -0.42 + k * 0.18;
      p.elR.x = -0.35;
      p.shL.x = -0.35;
      p.elL.x = -0.55;
      p.kneeL.x = 0.18;
      p.kneeR.x = 0.18;
      break;
    }
    case 'drop': {
      const k = (sin(w * 2.8 - HALF) + 1) / 2;
      p.chest.x = 0.22;
      p.shR.x = -0.35 - k * 0.55;
      p.shR.z = -0.10;
      p.elR.x = -0.55;
      p.shL.x = -0.85;
      p.elL.x = -1.15;
      p.hipL.x = 0.24;
      p.kneeL.x = 0.44;
      p.kneeR.x = 0.30;
      p.hips.py = -0.035;
      break;
    }
    case 'clear': {
      const k = (sin(w * 2.6 - HALF) + 1) / 2;
      p.chest.x = -0.22;
      p.shR.x = -1.05 - k * 1.55;
      p.shR.z = -0.30;
      p.elR.x = -0.55 - k * 0.15;
      p.shL.x = -0.95 - k * 0.45;
      p.shL.z = 0.55;
      p.elL.x = -0.65;
      p.head.x = -0.25;
      p.kneeL.x = 0.12;
      p.kneeR.x = 0.12;
      break;
    }
    case 'smash': {
      const k = (sin(w * 3.4 - HALF) + 1) / 2;
      const wind = Math.max(0, 0.6 - k) / 0.6;
      p.chest.x = -0.32 * wind + 0.28 * (1 - wind);
      p.chest.y = -0.20 * wind;
      p.shR.x = -1.25 - wind * 1.55 + (1 - wind) * 0.55;
      p.shR.z = -0.35;
      p.elR.x = -0.45 - wind * 0.45;
      p.shL.x = -0.95;
      p.shL.z = 0.70;
      p.elL.x = -1.05;
      p.head.x = -0.18 * wind + 0.12 * (1 - wind);
      p.hips.py = -0.02 + Math.abs(sin(w * 3.4)) * 0.03;
      p.kneeL.x = 0.20;
      p.kneeR.x = 0.24;
      break;
    }
    case 'victory': {
      const b = Math.abs(sin(w * 4.0));
      p.shL.x = -2.55;
      p.shR.x = -2.55;
      p.shL.z = 0.35;
      p.shR.z = -0.35;
      p.elL.x = -0.25;
      p.elR.x = -0.25;
      p.chest.x = -0.18;
      p.head.x = -0.22;
      p.hips.py = b * 0.05;
      p.kneeL.x = 0.12 * b;
      p.kneeR.x = 0.12 * b;
      break;
    }
    case 'defeat': {
      p.chest.x = 0.34;
      p.neck.x = 0.30;
      p.head.x = 0.28;
      p.shL.x = 0.30;
      p.shR.x = 0.30;
      p.shL.z = 0.10;
      p.shR.z = -0.10;
      p.elL.x = -0.35;
      p.elR.x = -0.35;
      p.hipL.x = 0.10;
      p.hipR.x = 0.10;
      p.kneeL.x = 0.18;
      p.kneeR.x = 0.18;
      p.hips.py = -0.02;
      break;
    }
    case 'idle':
    default: {
      const b = sin(w * 1.7);
      p.chest.x = 0.03 + b * 0.012;
      p.chest.y = b * 0.03;
      p.head.y = sin(w * 0.9) * 0.08;
      p.shL.x = -0.10 + b * 0.05;
      p.shR.x = -0.28 - b * 0.05;
      p.shL.z = 0.16 + b * 0.015;
      p.shR.z = -0.22 - b * 0.015;
      p.elL.x = -0.22;
      p.elR.x = -0.62;
      p.hips.py = b * 0.004;
      break;
    }
  }
  return p;
}

/** ポーズをリグへ適用 */
export function applyPose(rig, name, t = 0) {
  const p = poseFor(name, t);
  for (const key of Object.keys(p)) {
    const node = rig[key];
    if (!node) continue;
    node.rotation.set(p[key].x || 0, p[key].y || 0, p[key].z || 0);
  }
  const hips = rig.hips;
  if (hips) hips.position.y = 0.905 + (p.hips.py || 0);
}

/* ------------------------------------------------------------------ */
/* ステージ（WebGL）                                                   */
/* ------------------------------------------------------------------ */
function shadowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(4,16,26,0.55)');
  g.addColorStop(0.55, 'rgba(4,16,26,0.22)');
  g.addColorStop(1, 'rgba(4,16,26,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRenderer(canvas, opts = {}) {
  try {
    const r = new THREE.WebGLRenderer({
      canvas,
      antialias: opts.antialias !== false,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!opts.preserve,
    });
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    return r;
  } catch (e) {
    return null;
  }
}

function setupLights(scene) {
  const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x2b3a55, 1.55);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-2.2, 3.6, 3.2);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x9fd8ff, 0.95);
  fill.position.set(2.8, 1.6, 1.8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0x7ef0ff, 1.9);
  rim.position.set(0.4, 2.4, -3.4);
  scene.add(rim);

  const bounce = new THREE.DirectionalLight(0xffb066, 0.55);
  bounce.position.set(-1.2, -1.4, 1.6);
  scene.add(bounce);
}

export class AvatarStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = makeRenderer(canvas);
    this.ok = !!this.renderer;
    this.yaw = -0.32;
    this.pitch = 0.10;
    this.zoom = 1;
    this.autoRotate = false;
    this.clip = 'idle';
    this.time = 0;
    this.dirty = true;
    this._raf = null;
    this._last = 0;
    if (!this.ok) return;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
    setupLights(this.scene);

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    this.scene.add(shadow);
    this.shadow = shadow;

    this.model = null;
    this.tick = this.tick.bind(this);
  }

  setAvatar(config) {
    if (!this.ok) return;
    const key = avatarKey(config);
    if (key === this._key) return;
    this._key = key;
    if (this.model) {
      this.scene.remove(this.model.root);
      disposeObject(this.model.root);
    }
    this.model = buildAvatarModel(config, { outline: true });
    this.scene.add(this.model.root);
    this.scale = avatarMeterScale(config);
    this.shadow.scale.setScalar(this.scale);
    this.shadow.position.y = 0.003;
    this._fitCamera();
    this.dirty = true;
    this._draw();
  }

  _draw() {
    if (!this.model) return;
    const d = this.distance / this.zoom;
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      Math.sin(this.yaw) * cp * d,
      this.target.y + Math.sin(this.pitch) * d,
      Math.cos(this.yaw) * cp * d,
    );
    this.camera.lookAt(this.target.x, this.target.y, this.target.z);
    this.renderer.render(this.scene, this.camera);
  }

  _fitCamera() {
    const h = 1.80 * (this.scale || 1);
    this.target = new THREE.Vector3(0, h * 0.50, 0);
    this.distance = h * 2.30;
  }

  setPose(name) {
    if (CLIPS.indexOf(name) < 0) return;
    this.clip = name;
    this.time = 0;
    this.dirty = true;
  }

  setView(yaw, pitch, zoom) {
    if (typeof yaw === 'number') this.yaw = yaw;
    if (typeof pitch === 'number') this.pitch = Math.max(-0.45, Math.min(0.95, pitch));
    if (typeof zoom === 'number') this.zoom = Math.max(0.62, Math.min(1.9, zoom));
    this.dirty = true;
  }

  resize() {
    if (!this.ok) return;
    const w = this.canvas.clientWidth || 320;
    const h = this.canvas.clientHeight || 320;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._w = w;
    this._h = h;
    this.dirty = true;
  }

  start() {
    if (!this.ok || this._raf) return;
    this._last = performance.now();
    this._raf = requestAnimationFrame(this.tick);
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  tick(now) {
    this._raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this.time += dt;
    if (this.autoRotate) this.yaw += dt * 0.22;
    if (!this.model) return;

    applyPose(this.model.rig, this.clip, this.time);

    this._draw();
  }

  dispose() {
    this.stop();
    if (this.model) disposeObject(this.model.root);
    if (this.renderer) this.renderer.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* 試合用スプライト（オフスクリーン WebGL → Canvas 2D）                  */
/* ------------------------------------------------------------------ */
export class Player3D {
  constructor(opts = {}) {
    this.width = opts.width || 300;
    this.height = opts.height || 420;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.renderer = makeRenderer(this.canvas, { antialias: true, preserve: false });
    this.ok = !!this.renderer;
    this.pose = 'idle';
    this.time = 0;
    this.ctx2d = this.canvas.getContext('2d');
    if (!this.ok) return;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, this.width / this.height, 0.1, 30);
    setupLights(this.scene);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    this.scene.add(shadow);
    this.shadow = shadow;
    this.model = null;
  }

  setAvatar(config) {
    if (!this.ok) return;
    const key = avatarKey(config);
    if (key === this._key) return;
    this._key = key;
    if (this.model) {
      this.scene.remove(this.model.root);
      disposeObject(this.model.root);
    }
    this.model = buildAvatarModel(config, { outline: false });
    this.scene.add(this.model.root);
    this.scale = avatarMeterScale(config);
    this.shadow.scale.setScalar(this.scale);
    const h = 1.80 * this.scale;
    this.camera.position.set(h * 0.40, h * 0.62, h * 2.35);
    this.camera.lookAt(0, h * 0.48, 0);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.setClearColor(0x000000, 0);
    this.dirty = true;
  }

  /** 描画して canvas を返す（必要時のみ再レンダリング） */
  render(dt, pose) {
    if (!this.ok || !this.model) return null;
    this.time += dt;
    const name = pose || this.pose;
    if (name !== this._pose) {
      this._pose = name;
      this.time = 0;
    }
    applyPose(this.model.rig, name, this.time);
    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }
}
