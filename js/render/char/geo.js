/**
 * 手続きジオメトリ（v1.5.0）
 * ------------------------------------------------------------------
 *  - ringLathe : 断面リングの積層（楕円 / スーパー楕円 / 前後非対称）
 *  - taperedTube : 曲線に沿って根元→毛先へ細るチューブ（髪束・指）
 *  - mergeGeoms : 非インデックス化して 1 メッシュへ統合（髪の描画コール削減）
 *  - shapeMesh  : 2D 図形の押し出し（目・まつ毛・口）
 */
import * as THREE from '../../vendor/three.module.js';

/** リング積層。rings は下（y 小）から上へ。 */
export function ringLathe(rings, seg = 28, opts = {}) {
  const pts = rings.map((r) => new THREE.Vector2(1, r.y));
  const geo = new THREE.LatheGeometry(pts, seg);
  const pos = geo.attributes.position;
  const nPts = rings.length;
  const e = opts.e ?? 2.15;
  const front = opts.front ?? 1;
  const back = opts.back ?? 1;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let j = 0; j < nPts; j++) {
      const r = rings[j];
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / e) * r.rx;
      let z = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / e) * r.rz;
      z *= z > 0 ? front : back;
      pos.setXYZ(i * nPts + j, (r.cx || 0) + x, r.y, (r.cz || 0) + z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** 曲線に沿うテーパーチューブ。widths(t) は根元→先端の半径。 */
export function taperedTube(points, widths, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const ts = opts.ts || 10;
  const rs = opts.rs || 6;
  const flat = opts.flat || 1;
  const geo = new THREE.TubeGeometry(curve, ts, 1, rs, false);
  const pos = geo.attributes.position;
  const per = rs + 1;
  const p = new THREE.Vector3();
  const o = new THREE.Vector3();
  const tip = new Float32Array(pos.count);
  for (let i = 0; i <= ts; i++) {
    const t = i / ts;
    curve.getPointAt(Math.min(0.999, t), p);
    const w = Math.max(0.0004, widths(t));
    for (let j = 0; j < per; j++) {
      const k = i * per + j;
      o.set(pos.getX(k), pos.getY(k), pos.getZ(k)).sub(p);
      pos.setXYZ(k, p.x + o.x * w, p.y + o.y * w * flat, p.z + o.z * w);
      tip[k] = t;
    }
  }
  geo.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  geo.computeVertexNormals();
  return geo;
}

/** 2D Shape の押し出し */
export function shapeMesh(shape, depth, bevel = 0, curveSeg = 10) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: curveSeg,
  });
  return geo;
}

/** 非インデックス化して結合（position / normal / aTip） */
export function mergeGeoms(geoms) {
  const parts = [];
  let total = 0;
  for (const g0 of geoms) {
    if (!g0) continue;
    const g = g0.index ? g0.toNonIndexed() : g0;
    parts.push(g);
    total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const tip = new Float32Array(total);
  let off = 0;
  for (const g of parts) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const t = g.attributes.aTip;
    pos.set(p.array.subarray(0, p.count * 3), off * 3);
    if (n) nor.set(n.array.subarray(0, n.count * 3), off * 3);
    if (t) tip.set(t.array.subarray(0, t.count), off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  out.computeBoundingSphere();
  return out;
}

/** ベジェで作るリーフ（葉）形状 → 髪束の断面にも使う */
export function lensShape(w, h, lift = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.bezierCurveTo(-w * 0.2, h * 0.75 + lift, w * 0.2, h * 0.75 + lift, w / 2, 0);
  s.bezierCurveTo(w * 0.2, -h * 0.6, -w * 0.2, -h * 0.6, -w / 2, 0);
  return s;
}
