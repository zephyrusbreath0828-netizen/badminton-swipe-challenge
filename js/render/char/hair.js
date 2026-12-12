/**
 * 髪（v1.5.0）— 毛束構造のストランド生成
 * ------------------------------------------------------------------
 * 15 種すべてを「スカルプキャップ + 前髪 + サイド + 後ろ + 跳ね + ポニーテール」
 * の毛束（テーパーチューブ）で構築。平面テクスチャは使用しない。
 */
import * as THREE from '../../vendor/three.module.js';
import { taperedTube, mergeGeoms } from './geo.js';
import { hairCel } from './mat.js';
import { HAIR_COLOR_HEX } from '../../core/avatar.js';

const SCALP_C = new THREE.Vector3(0, 0.168, -0.006);

const HAIR_DEF = {
  Short01: { len: 0.054, back: 0.058, fringe: 9, spike: 0.95, part: 0.0, side: 0.070, wave: 0.0, tail: 0, vol: 1.00 },
  Short02: { len: 0.060, back: 0.060, fringe: 10, spike: 0.55, part: 0.75, side: 0.075, wave: 0.04, tail: 0, vol: 1.00 },
  Medium01: { len: 0.072, back: 0.100, fringe: 10, spike: 0.35, part: 0.45, side: 0.110, wave: 0.08, tail: 0, vol: 1.06 },
  Medium02: { len: 0.070, back: 0.110, fringe: 9, spike: 0.25, part: -0.65, side: 0.120, wave: 0.12, tail: 0, vol: 1.02 },
  Long01: { len: 0.082, back: 0.250, fringe: 9, spike: 0.12, part: 0.35, side: 0.200, wave: 0.10, tail: 0, vol: 1.10 },
  Long02: { len: 0.080, back: 0.280, fringe: 8, spike: 0.10, part: -0.45, side: 0.215, wave: 0.16, tail: 0, vol: 1.14 },
  Ponytail01: { len: 0.062, back: 0.072, fringe: 7, spike: 0.22, part: 0.0, side: 0.080, wave: 0.0, tail: 0.300, vol: 1.00 },
  Ponytail02: { len: 0.066, back: 0.078, fringe: 8, spike: 0.30, part: 0.55, side: 0.085, wave: 0.05, tail: 0.340, vol: 1.00 },
  Sporty01: { len: 0.048, back: 0.050, fringe: 7, spike: 1.35, part: 0.0, side: 0.060, wave: 0.0, tail: 0, vol: 0.96 },
  Sporty02: { len: 0.052, back: 0.054, fringe: 8, spike: 1.15, part: 0.85, side: 0.064, wave: 0.0, tail: 0, vol: 0.96 },
  Layer01: { len: 0.075, back: 0.145, fringe: 10, spike: 0.50, part: -0.35, side: 0.120, wave: 0.06, tail: 0, vol: 1.06 },
  Layer02: { len: 0.072, back: 0.160, fringe: 11, spike: 0.62, part: 0.60, side: 0.130, wave: 0.08, tail: 0, vol: 1.10 },
  Wave01: { len: 0.076, back: 0.155, fringe: 9, spike: 0.10, part: 0.20, side: 0.115, wave: 0.30, tail: 0, vol: 1.10 },
  Wave02: { len: 0.080, back: 0.180, fringe: 9, spike: 0.14, part: -0.50, side: 0.130, wave: 0.36, tail: 0, vol: 1.14 },
  Simple01: { len: 0.058, back: 0.072, fringe: 8, spike: 0.25, part: 0.0, side: 0.085, wave: 0.04, tail: 0, vol: 1.00 },
};

function scalpPoint(az, pol, R) {
  const sp = Math.sin(pol);
  return new THREE.Vector3(
    SCALP_C.x + Math.sin(az) * sp * R.x,
    SCALP_C.y + Math.cos(pol) * R.y,
    SCALP_C.z + Math.cos(az) * sp * R.z,
  );
}

function normalAt(p) {
  return new THREE.Vector3(
    (p.x - SCALP_C.x) / 0.080,
    (p.y - SCALP_C.y) / 0.105,
    (p.z - SCALP_C.z) / 0.086,
  ).normalize();
}

const DOWN = new THREE.Vector3(0, -1, 0);

function strand(start, nrm, len, curl, width, wave, phase, lift = 0) {
  const side = new THREE.Vector3().crossVectors(nrm, DOWN).normalize();
  const p0 = start.clone();
  const p1 = p0.clone().addScaledVector(nrm, 0.016 + lift * 0.02).addScaledVector(DOWN, len * 0.16);
  const p2 = p1.clone()
    .addScaledVector(nrm, len * 0.26 + lift * 0.04)
    .addScaledVector(DOWN, len * 0.44)
    .addScaledVector(side, curl * len * 0.30 + Math.sin(phase) * wave * len * 0.3);
  const p3 = p2.clone()
    .addScaledVector(nrm, -len * 0.04)
    .addScaledVector(DOWN, len * 0.46)
    .addScaledVector(side, curl * len * 0.42 + Math.sin(phase + 1.6) * wave * len * 0.42);
  return taperedTube([p0, p1, p2, p3], (t) => width * Math.pow(1 - t, 0.85) + 0.0012, {
    ts: 8, rs: 5, flat: 0.55,
  });
}

/** スカルプキャップ（生え際は前上がりに変形） */
function scalpCap(R) {
  const geo = new THREE.SphereGeometry(1, 30, 20, 0, Math.PI * 2, 0, Math.PI * 0.60);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const inside = 1 - Math.min(1, Math.max(0, (z - 0.25) / 0.7));
    y = y * (0.55 + 0.45 * inside) - (1 - inside) * 0.10 * y;
    if (z > 0.10) {
      const k = Math.min(1, (z - 0.10) / 0.7);
      y = Math.max(y, 0.10 + 0.24 * k);
    }
    x *= 1.0 + 0.06 * inside;
    pos.setXYZ(i, SCALP_C.x + x * R.x * 1.02, SCALP_C.y + y * R.y * 1.03, SCALP_C.z + z * R.z * 1.02);
  }
  const tip = new Float32Array(pos.count);
  geo.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  geo.computeVertexNormals();
  return geo;
}

export function buildHair(av, headSpec = {}) {
  const def = HAIR_DEF[av.hairStyle] || HAIR_DEF.Short01;
  const pal = HAIR_COLOR_HEX[av.hairColor] || HAIR_COLOR_HEX.Black;
  const R = new THREE.Vector3(
    0.080 * (headSpec.w || 1),
    0.104 * (headSpec.chin || 1),
    0.086 * (headSpec.depth || 1),
  );
  const vol = def.vol;
  const geoms = [scalpCap(R)];

  /* 前髪 */
  const nF = def.fringe;
  for (let i = 0; i < nF; i++) {
    const u = nF === 1 ? 0 : i / (nF - 1);
    const az = (u - 0.5) * 1.46 + def.part * 0.30;
    const pol = 0.60 + (i % 2) * 0.045 - Math.abs(u - 0.5) * 0.10;
    const p = scalpPoint(az, pol, R);
    const n = normalAt(p);
    const len = def.len * (0.82 + ((i * 37) % 10) / 34) * (1 - Math.abs(u - 0.5) * 0.22);
    const curl = (u - 0.5) * 0.8 + def.part * 0.35;
    geoms.push(strand(p, n, len, curl, 0.020 * vol, def.wave, i * 1.7, def.spike * 0.3));
  }

  /* サイド */
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const p = scalpPoint(s * (1.30 + i * 0.22), 0.80 + i * 0.07, R);
      const n = normalAt(p);
      const len = def.side * (1 - i * 0.15);
      geoms.push(strand(p, n, len, s * (0.12 + i * 0.10), 0.019 * vol, def.wave * 0.6, i * 2.1));
    }
  }

  /* 後ろ */
  const nB = 14;
  for (let i = 0; i < nB; i++) {
    const u = i / (nB - 1);
    const az = Math.PI + (u - 0.5) * 2.5;
    const pol = 0.86 + (i % 3) * 0.06;
    const p = scalpPoint(az, pol, R);
    const n = normalAt(p);
    const len = def.back * (0.86 + ((i * 29) % 11) / 30);
    geoms.push(strand(p, n, len, (u - 0.5) * 0.55, 0.022 * vol, def.wave, i * 2.3, 0.15));
  }

  /* 跳ね（スポーティ） */
  if (def.spike > 0.45) {
    const nS = Math.round(4 + def.spike * 6);
    for (let i = 0; i < nS; i++) {
      const az = Math.PI * 0.5 + (i / Math.max(1, nS - 1) - 0.5) * 3.4;
      const p = scalpPoint(az, 0.32 + (i % 3) * 0.12, R);
      const n = normalAt(p);
      const len = 0.055 + def.spike * 0.035 + (i % 4) * 0.008;
      geoms.push(strand(p, n, len, ((i % 5) - 2) * 0.22, 0.017 * vol, 0.05, i * 1.3, 1.4));
    }
  }

  /* ポニーテール */
  if (def.tail > 0) {
    const anchor = scalpPoint(Math.PI, 1.02, R);
    for (let i = 0; i < 9; i++) {
      const p = anchor.clone().add(new THREE.Vector3((i % 3 - 1) * 0.012, 0.010 - (i % 2) * 0.008, -0.004));
      const n = new THREE.Vector3((i % 3 - 1) * 0.16, 0.12, -0.98).normalize();
      const len = def.tail * (0.82 + ((i * 31) % 10) / 28);
      geoms.push(strand(p, n, len, ((i % 3) - 1) * 0.30, 0.021 * vol, 0.26, i * 1.5, 0.4));
    }
    const tie = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.007, 6, 14),
      hairCel(pal.hi, pal.tip, pal.tip),
    );
    tie.position.copy(anchor).add(new THREE.Vector3(0, 0.004, -0.004));
    tie.rotation.x = Math.PI * 0.10;
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(mergeGeoms(geoms), hairCel(pal.base, pal.hi, pal.tip)));
    grp.add(tie);
    return { group: grp, tailTie: tie };
  }

  const geo = mergeGeoms(geoms);
  const mesh = new THREE.Mesh(geo, hairCel(pal.base, pal.hi, pal.tip));
  mesh.name = 'hair';
  return { group: mesh, tailTie: null };
}
