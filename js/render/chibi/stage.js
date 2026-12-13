/**
 * キャラクター画面の 3D ステージ（v1.6.2）
 * ------------------------------------------------------------------
 * Orbiting preview + animation clip player. WebGL が無い環境では ok=false。
 */
import * as THREE from '../../vendor/three.module.js';
import { OrbitControls } from '../../vendor/OrbitControls.js';
import { ChibiRig } from './rig.js';
import { readyPose, idlePose, readyStepPose, movePose, lungePose, sampleShot, shotTiming } from './poses.js';
import { solveBones, racketFrame } from './fk.js';

export const PREVIEW_CLIPS = [
  { id: 'ready', label: 'Ready' },
  { id: 'move', label: 'Footwork' },
  { id: 'lunge', label: 'Lunge' },
  { id: 'forehand', label: 'Forehand' },
  { id: 'backhand', label: 'Backhand' },
  { id: 'clear', label: 'Clear' },
  { id: 'drop', label: 'Drop' },
  { id: 'drive', label: 'Drive' },
  { id: 'smash', label: 'Smash' },
  { id: 'serve', label: 'Serve' },
];

function shadowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(4,16,26,0.5)');
  g.addColorStop(0.6, 'rgba(4,16,26,0.18)');
  g.addColorStop(1, 'rgba(4,16,26,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ChibiStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.ok = true;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
      });
    } catch (e) {
      this.ok = false;
      return;
    }
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
    this.scene.add(new THREE.HemisphereLight(0xf2fbff, 0x4a5c74, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(-2.0, 3.4, 2.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fe6ff, 1.6);
    rim.position.set(1.6, 2.2, -2.8);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffd0a0, 0.5);
    fill.position.set(2.4, 0.6, 1.4);
    this.scene.add(fill);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.002;
    this.scene.add(this.shadow);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 6.5;
    this.controls.minPolarAngle = 0.55;
    this.controls.maxPolarAngle = 1.86;
    this.controls.target.set(0, 0.66, 0);
    this.camera.position.set(0.75, 1.05, 4.05);

    this.rig = null;
    this.clip = 'ready';
    this.clipT = 0;
    this.time = 0;
    this.marker = this._makeMarker();
    this.scene.add(this.marker);
    this._raf = null;
    this.tick = this.tick.bind(this);
  }

  _makeMarker() {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.006, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.0 }),
    );
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.0 }),
    );
    g.add(dot);
    g.visible = false;
    g.userData.ring = ring;
    g.userData.dot = dot;
    return g;
  }

  setCharacter(config) {
    if (!this.ok) return;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = new ChibiRig({ ...config, outline: false });
    this.scene.add(this.rig.root);
    this._draw();
  }

  setClip(id) {
    this.clip = id;
    this.clipT = 0;
    this.time = 0;
  }

  /** ラケットフェイスの位置にマーカーを出す（接触位置の可視化） */
  showContact(on) {
    if (!this.marker) return;
    this.marker.visible = !!on;
    if (on) {
      this.marker.userData.ring.material.opacity = 0.9;
      this.marker.userData.dot.material.opacity = 1;
    }
  }

  resize() {
    if (!this.ok) return;
    const w = this.canvas.clientWidth || 320;
    const h = this.canvas.clientHeight || 320;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    if (!this.ok || this._raf) return;
    this.last = performance.now();
    this._raf = requestAnimationFrame(this.tick);
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  tick(now) {
    this._raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.controls.update();
    if (!this.rig) { this.renderer.render(this.scene, this.camera); return; }

    const pose = this.samplePose(dt);
    this.rig.setPose(pose);

    if (this.marker.visible) {
      const bones = solveBones(pose);
      const face = racketFrame(bones, this.rig.handSide);
      this.marker.position.set(face.center[0], face.center[1], face.center[2]);
      this.marker.userData.dot.scale.setScalar(0.9 + Math.sin(this.time * 12) * 0.2);
    }
    this.renderer.render(this.scene, this.camera);
  }

  samplePose(dt) {
    const clip = this.clip;
    this.clipT += dt;
    if (!this.rig) return readyPose();
    if (clip === 'move') {
      const phase = (this.clipT * 2.4) % (Math.PI * 2);
      return movePose(phase / (Math.PI * 2), { kind: 'cross', side: 1, amount: 1 });
    }
    if (clip === 'lunge') {
      const t = (this.clipT % 1.6) / 1.0;
      if (t < 1) return lungePose(t, 'R');
      return lungePose(1, 'R');
    }
    if (clip === 'ready') {
      return this.clipT % 3 < 1.4 ? readyStepPose(this.clipT) : idlePose(this.clipT);
    }
    // ショット
    const timing = shotTiming(clip);
    const cycle = timing.duration + 0.55;
    const local = this.clipT % cycle;
    const t = Math.min(1, local / timing.duration);
    if (local > timing.duration) {
      // フォロースルーから Ready へ戻る
      const u = Math.min(1, (local - timing.duration) / 0.5);
      return blendToReady(sampleShot(clip, 1), u);
    }
    return sampleShot(clip, t);
  }

  _draw() {
    if (!this.ok) return;
    this.resize();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stop();
    if (this.rig) this.rig.dispose();
    if (this.renderer) this.renderer.dispose();
    if (this.controls) this.controls.dispose();
  }
}

function blendToReady(pose, u) {
  const a = Math.max(0, Math.min(1, u));
  const ready = readyPose();
  const rot = {};
  for (const k of Object.keys(ready.rot)) {
    const r0 = pose.rot[k] || { x: 0, y: 0, z: 0 };
    const r1 = ready.rot[k];
    rot[k] = {
      x: r0.x + (r1.x - r0.x) * a,
      y: r0.y + (r1.y - r0.y) * a,
      z: r0.z + (r1.z - r0.z) * a,
    };
  }
  return { rot, root: pose.root, yaw: pose.yaw };
}
