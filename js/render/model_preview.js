/**
 * 3Dモデルプレビュー / 構造インスペクタ（v1.6.1）
 * ------------------------------------------------------------------
 * ・OrbitControls による操作（左ドラッグ回転 / ホイール・ピンチでズーム）
 *   - 水平 360°・垂直は制限（minPolarAngle / maxPolarAngle）
 *   - モデル中心（バウンディングボックス中心）を注視点にする
 *   - domElement に touchAction:none を設定（プレビュー内のみスクロール抑止）
 * ・読み込み状態（%）表示
 * ・GLB 構造の実測表示（メッシュ階層 / ボーン / スキン / Morph / アニメ）
 * ・体形パラメータの適用（model_shape.js）
 * 試合中のキャラクターには使用しない（表示専用）。
 */
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import {
  applyShapeToGeometry, measureHeightCm, measureBand, loadShape, normalizeShape, SHAPE_BANDS,
} from './model_shape.js';

/** アプリ内ローカルアセット（外部 URL に依存しない） */
export const MODEL_ASSET = 'assets/models/shuttle_smash_character_final.glb';

/** モジュール位置基準のURL（サブディレクトリ配置でも解決できる） */
export const MODEL_URL = new URL('../../assets/models/shuttle_smash_character_final.glb', import.meta.url).href;

const FRONT = Object.freeze({ yaw: 0, pitch: 0.04, zoom: 1 });

/* ------------------------------------------------------------------ */
/* GLB 構造の実測                                                       */
/* ------------------------------------------------------------------ */
export function inspectGltf(gltf) {
  const meshNames = [];
  const materials = new Map();
  const textures = new Map();
  const boneIds = new Set();
  const morphNames = [];
  const skinnedMeshes = [];
  const hierarchy = [];
  let vertexCount = 0;
  let triangleCount = 0;
  let meshCount = 0;
  let hasSkeleton = false;

  const root = gltf.scene || gltf.scenes?.[0];
  if (!root) {
    return {
      meshes: 0, triangles: 0, vertices: 0, materials: 0, textures: 0, bones: 0,
      skinning: false, skinnedMeshes: [], skeleton: false, animations: 0,
      animationNames: [], morphTargets: false, morphCount: 0, morphNames: [],
      meshNames: [], materialNames: [], textureNames: [], hierarchy: [], nodes: 0,
    };
  }

  const walk = (o, depth) => {
    let type = 'Group';
    if (o.isSkinnedMesh) type = 'SkinnedMesh';
    else if (o.isMesh) type = 'Mesh';
    else if (o.isBone) type = 'Bone';
    else if (o.isObject3D) type = o.type || 'Group';
    hierarchy.push({ depth, name: o.name || '(no name)', type });
    (o.children || []).forEach((c) => walk(c, depth + 1));
  };
  walk(root, 0);

  root.traverse((o) => {
    if (o.isBone) boneIds.add(o.uuid);
    if (!o.isMesh) return;
    meshCount += 1;
    meshNames.push(o.name || '(no name)');
    if (o.skeleton && o.skeleton.bones && o.skeleton.bones.length) hasSkeleton = true;
    if (o.isSkinnedMesh) {
      skinnedMeshes.push(o.name || '(no name)');
      if (o.skeleton) hasSkeleton = true;
      (o.skeleton?.bones || []).forEach((b) => { if (b) boneIds.add(b.uuid); });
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
        if (v && v.isTexture && !textures.has(v.uuid)) textures.set(v.uuid, v.name || mat.name || '(texture)');
      });
    });
  });

  const animations = gltf.animations || [];
  const uniqueMorph = [...new Set(morphNames)];

  return {
    meshes: meshCount,
    triangles: Math.round(triangleCount),
    vertices: vertexCount,
    materials: materials.size,
    textures: textures.size,
    bones: boneIds.size,
    skinning: skinnedMeshes.length > 0,
    skinnedMeshes,
    skeleton: hasSkeleton,
    animations: animations.length,
    animationNames: animations.map((a) => a.name || '(no name)'),
    morphTargets: uniqueMorph.length > 0,
    morphCount: uniqueMorph.length,
    morphNames: uniqueMorph,
    meshNames,
    materialNames: [...materials.values()],
    textureNames: [...textures.values()],
    hierarchy,
    nodes: hierarchy.length,
  };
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
    this.treeEl = opts.treeEl || null;
    this.onShape = opts.onShape || null;

    this.ok = false;
    this.active = false;
    this.ready = false;
    this.error = null;
    this.stats = null;
    this.shape = loadShape();
    this._loading = null;
    this._raf = null;
    this._last = 0;
    this._fitH = 1.78;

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

    this._initControls();
    if (this.resetBtn) this.resetBtn.addEventListener('click', () => this.reset());
    this._buildStageHelpers();
    this._bindResize();
    this.tick = this.tick.bind(this);
    this._status('読み込み待ち', 'idle');
    this._renderRows(null);
  }

  /** OrbitControls の初期化（多重生成しない） */
  _initControls() {
    if (this.controls) return this.controls;
    const h = this._fitH;
    const controls = new OrbitControls(this.camera, this.canvas);
    controls.target.set(0, h * 0.50, 0);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.85;
    controls.minPolarAngle = 0.55;              // 垂直方向の上限（真上付近を禁止）
    controls.maxPolarAngle = 1.95;              // 垂直方向の下限（足元付近まで）
    controls.minDistance = h * 0.55;
    controls.maxDistance = h * 5.0;
    controls.enableZoom = true;
    controls.autoRotate = false;
    // プレビュー内だけスクロール抑止（外側は通常のページスクロール）
    this.canvas.style.touchAction = 'none';
    this.camera.position.set(0, h * 0.52, this._fitDistance());
    controls.update();
    this.controls = controls;
    return controls;
  }

  _fitDistance() {
    return this._fitH * 2.05;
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
          this._status(`読み込み完了${this._bytesLabel ? ` ・ ${this._bytesLabel}` : ''}`, 'ready');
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
    const fit = 1.78 / height;
    model.scale.setScalar(fit);
    model.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(model);
    const c = box2.getCenter(new THREE.Vector3());
    model.position.x -= c.x;
    model.position.z -= c.z;
    model.position.y -= box2.min.y;
    // GLB の正面は -Z 向きのため、正面表示（yaw=0）で顔が見えるよう 180° 回す
    model.rotation.y = Math.PI;
    model.updateMatrixWorld(true);

    this.rawHeight = height;
    this.fitScale = fit;
    this.rig.add(model);
    this.model = model;

    let mesh = null;
    model.traverse((o) => { if (!mesh && o.isMesh) mesh = o; });
    this.mesh = mesh;
    if (mesh) {
      // スケールで正規化した座標系で扱うため、ジオメトリ側に焼き込み済みの
      // ワールド変換を反映した基準座標を作る
      mesh.updateMatrixWorld(true);
      const src = mesh.geometry.attributes.position;
      const base = new Float32Array(src.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < src.count; i++) {
        v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld);
        base[i * 3] = v.x;
        base[i * 3 + 1] = v.y;
        base[i * 3 + 2] = v.z;
      }
      this.basePositions = base;
      this.baseHeightCm = measureHeightCm(mesh.geometry) * fit;
      // ワールド変換をジオメトリへ焼き込み、以後は identity で扱う
      mesh.scale.set(1, 1, 1);
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      mesh.parent = null;
      // 基準座標の時点で正面が +Z を向くよう焼き込み済み（model.rotation.y = PI）
      const holder = new THREE.Group();
      holder.add(mesh);
      this.rig.clear();
      this.rig.add(holder);
      this.model = holder;
      this._applyShape(this.shape, true);
    }

    if (this.grid) this.grid.scale.setScalar(Math.max(0.9, Math.min(1.6, 1.78 / height)));
    if (this.shadow) this.shadow.visible = true;
    this._refit();
    this._draw();
  }

  /* ---------------- 体形 ---------------- */
  _applyShape(shape, silent) {
    this.shape = normalizeShape(shape);
    if (!this.mesh || !this.basePositions) return this.shape;
    applyShapeToGeometry(
      this.mesh.geometry, this.basePositions, this.shape, this.baseHeightCm, this.shape.height,
    );
    this.height = this.shape.height / 100;
    this._fitH = this.height;
    if (this.controls) {
      this.controls.target.y = this.height * 0.50;
      this.controls.minDistance = this.height * 0.55;
      this.controls.maxDistance = this.height * 5.0;
      if (!silent) this._refit({ keepAngle: true });
    }
    if (this.shadow) this.shadow.scale.setScalar(Math.max(0.7, this.height * 0.62));
    if (!silent) this._draw();
    if (this.onShape) this.onShape(this.shape);
    return this.shape;
  }

  /** 外部（UI）から体形を変更する */
  setShape(next) {
    const shape = this._applyShape(next, false);
    return shape;
  }

  /** 帯の実測値（cm）: id = shoulder / chest / waist / hips */
  measureBandCm(id) {
    if (!this.mesh) return null;
    const band = SHAPE_BANDS[id];
    if (!band) return null;
    const y = band.at * this.baseHeightCm;
    return measureBand(this.mesh.geometry, y, 6);
  }

  _refit(opts = {}) {
    if (!this.controls) return;
    const h = this._fitH;
    const dist = this._fitDistance();
    this.controls.target.set(0, h * 0.50, 0);
    const dir = new THREE.Vector3();
    if (opts.keepAngle) {
      dir.copy(this.camera.position).sub(this.controls.target);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0.02, 1);
      dir.normalize();
    } else {
      dir.set(0, 0.02, 1).normalize();
    }
    this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    this.controls.update();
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
    if (!this.ok) return;
    // ダンピングの残留回転を一度で流し切ってから正面へ戻す
    const damp = this.controls ? this.controls.enableDamping : false;
    if (this.controls) {
      this.controls.enableDamping = false;
      this.controls.update();
    }
    this._refit();
    if (this.controls) this.controls.enableDamping = damp;
    this._draw();
  }

  setView(yaw, pitch, zoom) {
    if (!this.controls) return;
    const h = this._fitH;
    const dist = (this._fitDistance()) / (typeof zoom === 'number' ? zoom : 1);
    const p = typeof pitch === 'number' ? pitch : 0.04;
    const y = typeof yaw === 'number' ? yaw : 0;
    this.controls.target.set(0, h * 0.50, 0);
    this.camera.position.set(
      Math.sin(y) * Math.cos(p) * dist,
      h * 0.50 + Math.sin(p) * dist,
      Math.cos(y) * Math.cos(p) * dist,
    );
    this.controls.update();
    this._draw();
  }

  /** 現在のカメラ角度（検証用） */
  getView() {
    if (!this.controls) return { yaw: 0, pitch: 0, distance: 0 };
    return {
      yaw: this.controls.getAzimuthalAngle(),
      pitch: this.controls.getPolarAngle(),
      distance: this.camera.position.distanceTo(this.controls.target),
    };
  }

  resize() {
    if (!this.ok) return;
    const host = this.canvas.parentElement;
    const w = Math.max(1, this.canvas.clientWidth || host?.clientWidth || 320);
    const h = Math.max(1, this.canvas.clientHeight || host?.clientHeight || 320);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.controls) this.controls.update();
    this._draw();
  }

  _draw() {
    if (!this.ok) return;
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
    this._last = now;
    if (this.controls) this.controls.update();
    this._draw();
  }

  dispose() {
    this.stop();
    if (this._ro) this._ro.disconnect();
    if (this.controls) this.controls.dispose();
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
    if (this.treeEl) {
      if (!stats || stats.error) this.treeEl.textContent = '—';
      else {
        this.treeEl.innerHTML = stats.hierarchy
          .map((n) => `<div class="mv__tree-row"><span style="padding-left:${n.depth * 11}px">${escapeHtml(n.name)}</span><span class="mv__tree-type">${escapeHtml(n.type)}</span></div>`)
          .join('');
      }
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
    const [skelTxt, skelCls] = yesNo(stats.skeleton);
    const [morphTxt, morphCls] = yesNo(stats.morphTargets);
    const rows = [
      ['メッシュ数', String(stats.meshes), ''],
      ['三角形ポリゴン数', stats.triangles.toLocaleString(), ''],
      ['頂点数', stats.vertices.toLocaleString(), ''],
      ['マテリアル数', String(stats.materials), ''],
      ['テクスチャ数', String(stats.textures), ''],
      ['ボーン数', String(stats.bones), stats.bones ? '' : 'is-none'],
      ['SkinnedMesh', skinTxt, skinCls],
      ['Skeleton', skelTxt, skelCls],
      ['アニメーション', stats.animations ? `${stats.animations} 本` : '0（なし）', stats.animations ? '' : 'is-none'],
      ['Morph Target 数', String(stats.morphCount), stats.morphCount ? '' : 'is-none'],
      ['Morph Target 名称', list(stats.morphNames), stats.morphNames.length ? '' : 'is-none'],
    ];
    this.rowsEl.innerHTML = rows.map(([k, v, cls]) =>
      `<div class="mv__k">${k}</div><div class="mv__v ${cls}">${escapeHtml(v)}</div>`).join('');

    if (this.noteEl) {
      this.noteEl.textContent = stats.skinning || stats.animations || stats.morphTargets
        ? 'GLB の読み込みと構造の実測に成功しました。試合中のキャラクターは従来モデルのままです。'
        : '静的メッシュ（スキン・アニメーション・Morph なし）です。体形は身長＝全体スケール、肩幅/胸囲/ウエスト/ヒップ＝頂点の帯域ワープで変更し、関節を伴う項目は未対応として表示します。';
    }
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
