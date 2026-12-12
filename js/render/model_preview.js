/**
 * 3Dモデルプレビュー / 構造インスペクタ（v1.6.0 試験導入）
 * ------------------------------------------------------------------
 * Genspark Media Studio で生成した GLB をローカルアセットとして読み込み、
 *  ・ドラッグで 360 度回転 / ピンチ・ホイールでズーム / ダブルタップで正面
 *  ・読み込み状態（進捗 %）の表示
 *  ・GLB の構造（メッシュ / 三角形 / マテリアル / テクスチャ / ボーン /
 *    スキニング / アニメーション / Morph Target）を実測して表示
 * を行う。試合中のキャラクターには一切使用しない（表示専用）。
 */
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

/** アプリ内ローカルアセット（外部 URL に依存しない） */
export const MODEL_ASSET = 'assets/models/shuttle_smash_character_final.glb';

/** モジュール位置基準のURL（サブディレクトリ配置でも解決できる） */
export const MODEL_URL = new URL('../../assets/models/shuttle_smash_character_final.glb', import.meta.url).href;

const FRONT = Object.freeze({ yaw: 0, pitch: 0.05, zoom: 1 });
const TARGET_HEIGHT = 1.78; // 表示用の正規化身長(m)

/* ------------------------------------------------------------------ */
/* GLB 構造の実測                                                       */
/* ------------------------------------------------------------------ */
export function inspectGltf(gltf) {
  const meshes = [];
  const materials = new Map();
  const textures = new Map();
  const boneIds = new Set();
  const morphNames = [];
  const skinnedMeshes = [];
  let vertexCount = 0;
  let triangleCount = 0;

  const root = gltf.scene || gltf.scenes?.[0];
  if (!root) {
    return {
      meshes: 0, triangles: 0, vertices: 0, materials: 0, textures: 0,
      bones: 0, skinning: false, skinnedMeshes: [], animations: 0,
      animationNames: [], morphTargets: false, morphNames: [],
      meshNames: [], materialNames: [], textureNames: [], nodes: 0,
    };
  }

  root.traverse((o) => {
    if (o.isBone && o.uuid) boneIds.add(o.uuid);
    if (!o.isMesh) return;

    meshes.push(o.name || '(no name)');

    if (o.isSkinnedMesh) {
      skinnedMeshes.push(o.name || '(no name)');
      (o.skeleton?.bones || []).forEach((b) => b && b.uuid && boneIds.add(b.uuid));
    }

    const g = o.geometry;
    if (g) {
      const pos = g.attributes.position;
      if (pos) vertexCount += pos.count;
      if (g.index) triangleCount += g.index.count / 3;
      else if (pos) triangleCount += pos.count / 3;

      const targets = g.morphAttributes?.position || [];
      const dict = o.morphTargetDictionary || {};
      targets.forEach((_, i) => {
        const found = Object.keys(dict).find((k) => dict[k] === i);
        morphNames.push(found || `${o.name || 'mesh'}#${i}`);
      });
    }

    const list = Array.isArray(o.material) ? o.material : [o.material];
    list.forEach((mat) => {
      if (!mat) return;
      if (!materials.has(mat.uuid)) materials.set(mat.uuid, mat.name || '(no name)');
      Object.keys(mat).forEach((key) => {
        const v = mat[key];
        if (v && v.isTexture && !textures.has(v.uuid)) {
          textures.set(v.uuid, v.name || mat.name || '(texture)');
        }
      });
    });
  });

  const animations = gltf.animations || [];
  const uniqueMorph = [...new Set(morphNames)];

  return {
    meshes: meshes.length,
    triangles: Math.round(triangleCount),
    vertices: vertexCount,
    materials: materials.size,
    textures: textures.size,
    bones: boneIds.size,
    skinning: skinnedMeshes.length > 0,
    skinnedMeshes,
    animations: animations.length,
    animationNames: animations.map((a) => a.name || '(no name)'),
    morphTargets: uniqueMorph.length > 0,
    morphNames: uniqueMorph,
    meshNames: meshes,
    materialNames: [...materials.values()],
    textureNames: [...textures.values()],
    nodes: countNodes(root),
  };
}

function countNodes(root) {
  let n = 0;
  root.traverse(() => { n += 1; });
  return n;
}

/* ------------------------------------------------------------------ */
/* プレビュー本体                                                       */
/* ------------------------------------------------------------------ */
export class ModelPreview {
  constructor(opts = {}) {
    this.canvas = opts.canvas || null;
    this.statusEl = opts.statusEl || null;
    this.rowsEl = opts.rowsEl || null;
    this.summaryEl = opts.summaryEl || null;
    this.resetBtn = opts.resetBtn || null;
    this.noteEl = opts.noteEl || null;

    this.ok = false;
    this.active = false;
    this.ready = false;
    this.error = null;
    this.stats = null;
    this.yaw = FRONT.yaw;
    this.pitch = FRONT.pitch;
    this.zoom = FRONT.zoom;
    this.autoRotate = true;
    this._raf = null;
    this._last = 0;
    this._pointers = new Map();
    this._lastTap = { t: 0, x: 0, y: 0 };
    this._pinch = 0;
    this._loading = null;

    if (!this.canvas) return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
      });
    } catch (e) {
      this.renderer = null;
    }
    if (!this.renderer) {
      this._status('WebGL を利用できない端末のためプレビュー不可', 'error');
      return;
    }
    this.ok = true;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    this.scene.add(new THREE.HemisphereLight(0xdff2ff, 0x24344a, 1.55));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(-1.6, 3.2, 2.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x7ef0ff, 1.6);
    rim.position.set(1.8, 1.6, -2.6);
    this.scene.add(rim);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);

    this._buildStageHelpers();
    this._bindInput();
    this._bindResize();
    this.tick = this.tick.bind(this);
    this._status('読み込み待ち', 'idle');
    this._renderRows(null);
  }

  /* ---------------- 読み込み ---------------- */
  load() {
    if (!this.ok) return Promise.resolve(null);
    if (this._loading) return this._loading;
    this._status('読み込み中 0%', 'loading');
    const loader = new GLTFLoader();
    this._loading = new Promise((resolve) => {
      loader.load(
        MODEL_URL,
        (gltf) => {
          this.ready = true;
          this.error = null;
          this.gltf = gltf;
          this.stats = inspectGltf(gltf);
          this._mount(gltf);
          const size = this._bytesLabel;
          this._status(`読み込み完了${size ? ` ・ ${size}` : ''}`, 'ready');
          this._renderRows(this.stats);
          resolve(this.stats);
        },
        (xhr) => {
          if (xhr && xhr.total) {
            const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
            this._bytesLabel = `${(xhr.total / 1048576).toFixed(2)}MB`;
            this._status(`読み込み中 ${pct}%`, 'loading');
          } else if (xhr && xhr.loaded) {
            this._bytesLabel = `${(xhr.loaded / 1048576).toFixed(2)}MB`;
            this._status(`読み込み中 ${(xhr.loaded / 1048576).toFixed(2)}MB`, 'loading');
          }
        },
        (err) => {
          this.error = err;
          this._status(`読み込み失敗: ${err?.message || 'GLB を読めませんでした'}`, 'error');
          this._renderRows({ error: true, message: err?.message || 'load failed' });
          resolve(null);
        },
      );
    });
    return this._loading;
  }

  _mount(gltf) {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const height = size.y || 1;
    const fit = TARGET_HEIGHT / height;
    model.scale.setScalar(fit);
    model.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(model);
    const c = box2.getCenter(new THREE.Vector3());
    model.position.x -= c.x;
    model.position.z -= c.z;
    model.position.y -= box2.min.y;
    model.updateMatrixWorld(true);

    // GLB の正面は -Z 向きのため、既定の正面表示（yaw=0）で顔が見えるよう 180° 回す
    model.rotation.y = Math.PI;
    model.updateMatrixWorld(true);

    this.rawHeight = height;
    this.fitScale = fit;
    this.rig.add(model);
    this.model = model;

    const grid = this.grid;
    if (grid) {
      grid.scale.setScalar(Math.max(0.9, Math.min(1.6, 1.78 / height)));
      grid.position.y = 0.001;
    }
    if (this.shadow) this.shadow.visible = true;
    this.camera.updateProjectionMatrix();
    this._draw();
  }

  /* ---------------- ステージ装飾 ---------------- */
  _buildStageHelpers() {
    const grid = new THREE.GridHelper(2.6, 13, 0x2f5876, 0x1b3145);
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    this.scene.add(grid);
    this.grid = grid;

    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,0.52)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(cv);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.002;
    shadow.visible = false;
    this.scene.add(shadow);
    this.shadow = shadow;
  }

  /* ---------------- 入力 ---------------- */
  _bindInput() {
    const c = this.canvas;
    if (!c) return;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId);
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.autoRotate = false;
      if (this._pointers.size === 2) this._pinch = this._pinchDist();
      const now = performance.now();
      const last = this._lastTap;
      if (now - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 26) {
        this.reset();
        this._lastTap = { t: 0, x: 0, y: 0 };
      } else {
        this._lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
    });
    c.addEventListener('pointermove', (e) => {
      const prev = this._pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._pointers.size >= 2) {
        const d = this._pinchDist();
        if (this._pinch > 0 && d > 0) this.zoom = clamp(this.zoom * (d / this._pinch), 0.45, 3.2);
        this._pinch = d;
        return;
      }
      this.yaw -= dx * 0.0075;
      this.pitch = clamp(this.pitch + dy * 0.005, -0.55, 1.05);
      if (e.pointerType === 'mouse' && e.buttons === 0) return;
      this._draw();
    });
    const up = (e) => {
      this._pointers.delete(e.pointerId);
      if (this._pointers.size < 2) this._pinch = 0;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.autoRotate = false;
      this.zoom = clamp(this.zoom * (e.deltaY > 0 ? 0.92 : 1.08), 0.45, 3.2);
      this._draw();
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    if (this.resetBtn) this.resetBtn.addEventListener('click', () => this.reset());
  }

  _pinchDist() {
    const p = [...this._pointers.values()];
    if (p.length < 2) return 0;
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }

  _bindResize() {
    this._onResize = () => this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(this._onResize);
      this._ro.observe(this.canvas.parentElement || this.canvas);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }
  }

  /* ---------------- 表示制御 ---------------- */
  setActive(on) {
    this.active = !!on;
    if (!on) { this.stop(); return; }
    if (!this.ok) return;
    this.resize();
    this.start();
    if (!this.ready && !this.error) this.load();
  }

  reset() {
    this.yaw = FRONT.yaw;
    this.pitch = FRONT.pitch;
    this.zoom = FRONT.zoom;
    this.autoRotate = false;
    this._draw();
  }

  setView(yaw, pitch, zoom) {
    if (typeof yaw === 'number') this.yaw = yaw;
    if (typeof pitch === 'number') this.pitch = clamp(pitch, -0.55, 1.05);
    if (typeof zoom === 'number') this.zoom = clamp(zoom, 0.45, 3.2);
    this._draw();
  }

  resize() {
    if (!this.ok) return;
    const host = this.canvas.parentElement;
    const w = Math.max(1, this.canvas.clientWidth || host?.clientWidth || 320);
    const h = Math.max(1, this.canvas.clientHeight || host?.clientHeight || 320);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this._applyCamera();
    this.camera.updateProjectionMatrix();
    this._draw();
  }

  _applyCamera() {
    const dist = (TARGET_HEIGHT / (2 * Math.tan((this.camera.fov * Math.PI) / 360))) * 1.18;
    const cp = Math.cos(this.pitch);
    const d = dist / this.zoom;
    this.camera.position.set(
      Math.sin(this.yaw) * cp * d,
      TARGET_HEIGHT * 0.52 + Math.sin(this.pitch) * d,
      Math.cos(this.yaw) * cp * d,
    );
    this.camera.lookAt(0, TARGET_HEIGHT * 0.47, 0);
  }

  _draw() {
    if (!this.ok) return;
    this._applyCamera();
    this.renderer.render(this.scene, this.camera);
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
    if (this.autoRotate && this.ready && this._pointers.size === 0) this.yaw += dt * 0.35;
    this._draw();
  }

  dispose() {
    this.stop();
    if (this._ro) this._ro.disconnect();
    if (this.renderer) this.renderer.dispose();
  }

  /* ---------------- 状態表示 ---------------- */
  _status(text, state) {
    if (!this.statusEl) return;
    this.statusEl.textContent = text;
    this.statusEl.dataset.state = state || 'idle';
  }

  _renderRows(stats) {
    if (this.summaryEl) {
      this.summaryEl.textContent = stats && !stats.error
        ? `${stats.triangles.toLocaleString()} tris`
        : stats && stats.error ? 'ERROR' : '—';
    }
    if (!this.rowsEl) return;
    if (!stats) {
      this.rowsEl.innerHTML = '<div class="mv__k">状態</div><div class="mv__v">読み込み待ち</div>';
      return;
    }
    if (stats.error) {
      this.rowsEl.innerHTML = `<div class="mv__k">状態</div><div class="mv__v is-none">${escapeHtml(stats.message)}</div>`;
      return;
    }
    const yesNo = (b) => (b ? ['あり', 'is-yes'] : ['なし', 'is-none']);
    const list = (arr) => (arr.length ? arr.join(', ') : 'なし');
    const [skinTxt, skinCls] = yesNo(stats.skinning);
    const [morphTxt, morphCls] = yesNo(stats.morphTargets);
    const rows = [
      ['メッシュ数', String(stats.meshes), ''],
      ['三角形ポリゴン数', stats.triangles.toLocaleString(), ''],
      ['頂点数', stats.vertices.toLocaleString(), ''],
      ['マテリアル数', String(stats.materials), ''],
      ['テクスチャ数', String(stats.textures), ''],
      ['ボーン数', String(stats.bones), stats.bones ? '' : 'is-none'],
      ['スキニング', skinTxt, skinCls],
      ['アニメーション', stats.animations ? `${stats.animations} 本` : '0（なし）', stats.animations ? '' : 'is-none'],
      ['Morph Target', morphTxt, morphCls],
      ['Morph 名称', list(stats.morphNames), stats.morphNames.length ? '' : 'is-none'],
    ];
    this.rowsEl.innerHTML = rows.map(([k, v, cls]) =>
      `<div class="mv__k">${k}</div><div class="mv__v ${cls}">${escapeHtml(v)}</div>`).join('');
    if (this.noteEl) {
      this.noteEl.textContent = stats.skinning || stats.animations || stats.morphTargets
        ? 'GLB の読み込みと構造の実測に成功しました。試合中のキャラクターは従来モデルのままです。'
        : '静的メッシュ（スキン・アニメーション・Morph なし）です。読み込みと描画のみ確認済みで、試合中の表示には使用していません。';
    }
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
