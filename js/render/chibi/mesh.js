/**
 * デフォルメ選手のスキン済みメッシュ生成（v1.6.2）
 * ------------------------------------------------------------------
 * すべて手続き生成。外部モデル不要。
 *  - 1 つの SkinnedMesh / 頂点カラー 1 マテリアル（描画コール最小化）
 *  - 骨格は skeleton.js の BONE_DEFS（21 ボーン）
 *  - 関節は親子ブレンドのスキンウェイトで滑らかに変形
 *
 * 返り値の geometry はバインド姿勢（ワールド座標）で作られている。
 */
import * as THREE from '../../vendor/three.module.js';
import { BONE_DEFS } from './skeleton.js';

const BONE_INDEX = {};
BONE_DEFS.forEach((b, i) => { BONE_INDEX[b.name] = i; });

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

function colorOf(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

class SkinBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.col = [];
    this.si = [];
    this.sw = [];
    this.idx = [];
  }

  vertex(p, n, uv, col, weights) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.col.push(col[0], col[1], col[2]);
    // 最大2ボーン（このリグは関節ブレンドのみ）
    const list = (weights || []).slice(0, 4);
    let sum = 0;
    for (const w of list) sum += w.w;
    if (sum <= 0) { list.length = 0; }
    const pad = [{ b: list[0] ? list[0].b : 0, w: 1 }, { b: 0, w: 0 }, { b: 0, w: 0 }, { b: 0, w: 0 }];
    if (list.length) {
      for (let i = 0; i < 4; i += 1) {
        pad[i] = list[i] ? { b: list[i].b, w: list[i].w / sum } : { b: 0, w: 0 };
      }
    }
    for (let i = 0; i < 4; i += 1) {
      this.si.push(pad[i].b);
      this.sw.push(pad[i].w);
    }
    return this.pos.length / 3 - 1;
  }

  tri(a, b, c) {
    this.idx.push(a, b, c);
  }

  get triangles() {
    return this.idx.length / 3;
  }
}

function w1(name) { return [{ b: BONE_INDEX[name], w: 1 }]; }
function w2(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [{ b: BONE_INDEX[a], w: 1 - k }, { b: BONE_INDEX[b], w: k }];
}

/** 軸に直交するフレーム */
function frameOf(axis) {
  const up = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const u = V.norm(V.cross(up, axis));
  const v = V.norm(V.cross(axis, u));
  return [u, v];
}

/**
 * チューブ（関節から関節へ伸びる手足）
 * @param {object} o {a,b,ra,rb,segs,rings,weights(t),color(t,i),sx,sz,capA,capB}
 */
function tube(sb, o) {
  const a = o.a; const b = o.b;
  const axis = V.norm(V.sub(b, a));
  const [u, v] = frameOf(axis);
  const segs = o.segs || 10;
  const rings = o.rings || 6;
  const sx = o.sx || 1;
  const sz = o.sz || 1;
  const start = sb.pos.length / 3;
  const weightOf = typeof o.weights === 'function'
    ? o.weights
    : () => (Array.isArray(o.weights) ? o.weights : w1(o.bone));

  for (let r = 0; r <= rings; r += 1) {
    const t = r / rings;
    const center = V.lerp(a, b, t);
    const rad = (o.ra + (o.rb - o.ra) * t) * (o.bulge ? (1 + o.bulge * Math.sin(Math.PI * t)) : 1);
    const wt = weightOf(t);
    for (let i = 0; i <= segs; i += 1) {
      const ang = (i / segs) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sy = Math.sin(ang);
      const p = [
        center[0] + u[0] * cx * rad * sx + v[0] * sy * rad * sz,
        center[1] + u[1] * cx * rad * sx + v[1] * sy * rad * sz,
        center[2] + u[2] * cx * rad * sx + v[2] * sy * rad * sz,
      ];
      const n = V.norm([
        u[0] * cx / sx + v[0] * sy / sz,
        u[1] * cx / sx + v[1] * sy / sz,
        u[2] * cx / sx + v[2] * sy / sz,
      ]);
      sb.vertex(p, n, [i / segs, t], o.color(t, i), wt);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a0 = start + r * stride + i;
      const a1 = a0 + 1;
      const b0 = a0 + stride;
      const b1 = b0 + 1;
      sb.tri(a0, b0, b1);
      sb.tri(a0, b1, a1);
    }
  }

  // キャップ
  if (o.capA !== false) {
    const c = sb.vertex(a, V.mul(axis, -1), [0.5, 0], o.color(0, 0), weightOf(0));
    for (let i = 0; i < segs; i += 1) sb.tri(c, start + i + 1, start + i);
  }
  if (o.capB !== false) {
    const base = start + rings * stride;
    const c = sb.vertex(b, axis, [0.5, 1], o.color(1, 0), weightOf(1));
    for (let i = 0; i < segs; i += 1) sb.tri(c, base + i, base + i + 1);
  }
}

/** UV 球（頭・手・肩の丸み） */
function sphere(sb, o) {
  const c = o.center;
  const R = o.r;
  const segs = o.segs || 16;
  const rings = o.rings || 10;
  const start = sb.pos.length / 3;
  const profile = o.profile || (() => 1);
  const sx = o.sx || 1; const sy = o.sy || 1; const sz = o.sz || 1;
  const wt = o.weights || w1(o.bone);

  for (let r = 0; r <= rings; r += 1) {
    const phi = (r / rings) * Math.PI;
    const rr = Math.sin(phi) * R * profile(r / rings);
    const y = Math.cos(phi) * R;
    for (let i = 0; i <= segs; i += 1) {
      const th = (i / segs) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(phi * 0) * Math.sin(phi);
      const p = [
        c[0] + Math.sin(th) * rr * sx,
        c[1] + y * sy,
        c[2] + Math.cos(th) * rr * sz,
      ];
      const n = V.norm([Math.sin(th) * Math.sin(phi) / sx, Math.cos(phi) / sy, Math.cos(th) * Math.sin(phi) / sz]);
      void nx;
      sb.vertex(p, n, [i / segs, r / rings], o.color(r / rings, i), typeof wt === 'function' ? wt(r / rings) : wt);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rings; r += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a0 = start + r * stride + i; const a1 = a0 + 1;
      const b0 = a0 + stride; const b1 = b0 + 1;
      sb.tri(a0, b1, b0);
      sb.tri(a0, a1, b1);
    }
  }
}

/** 円盤（アニメ調の目・口・ハイライト） */
function disc(sb, o) {
  const c = o.center;
  const n = V.norm(o.normal);
  const [u, v] = frameOf(n);
  const segs = o.segs || 12;
  const start = sb.pos.length / 3;
  const wt = o.weights || w1(o.bone);
  sb.vertex(c, n, [0.5, 0.5], o.color, wt);
  for (let i = 0; i <= segs; i += 1) {
    const ang = (i / segs) * Math.PI * 2;
    const rx = Math.cos(ang) * o.rx;
    const ry = Math.sin(ang) * o.ry;
    const p = [
      c[0] + u[0] * rx + v[0] * ry,
      c[1] + u[1] * rx + v[1] * ry,
      c[2] + u[2] * rx + v[2] * ry,
    ];
    sb.vertex(p, n, [0.5 + Math.cos(ang) * 0.5, 0.5 + Math.sin(ang) * 0.5], o.color, wt);
  }
  for (let i = 0; i < segs; i += 1) sb.tri(start, start + 1 + i, start + 2 + i);
}

/** 角丸ボックス（シューズ・ラケットグリップ） */
function roundBox(sb, o) {
  const c = o.center;
  const hs = o.size;     // 半径（half size）
  const r = o.round || 0;
  const segs = o.segs || 8;
  const rings = 5;
  const start = sb.pos.length / 3;
  const wt = o.weights || w1(o.bone);
  void r;
  for (let j = 0; j <= rings; j += 1) {
    const ty = j / rings;
    const y = -hs[1] + ty * hs[1] * 2;
    const shrinkY = Math.sin(Math.PI * ty) * 0.14 + 0.86;
    for (let i = 0; i <= segs; i += 1) {
      const ang = (i / segs) * Math.PI * 2;
      const sx2 = Math.sign(Math.cos(ang)) * Math.pow(Math.abs(Math.cos(ang)), 0.6);
      const sz2 = Math.sign(Math.sin(ang)) * Math.pow(Math.abs(Math.sin(ang)), 0.6);
      const p = [
        c[0] + sx2 * hs[0] * shrinkY,
        c[1] + y,
        c[2] + sz2 * hs[2] * shrinkY,
      ];
      const n = V.norm([sx2, ty < 0.5 ? -0.25 : 0.25, sz2]);
      sb.vertex(p, n, [i / segs, ty], o.color, wt);
    }
  }
  const stride = segs + 1;
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a0 = start + j * stride + i; const a1 = a0 + 1;
      const b0 = a0 + stride; const b1 = b0 + 1;
      sb.tri(a0, b0, b1);
      sb.tri(a0, b1, a1);
    }
  }
  const topC = sb.vertex([c[0], c[1] + hs[1], c[2]], [0, 1, 0], [0.5, 0], o.color, wt);
  const botC = sb.vertex([c[0], c[1] - hs[1], c[2]], [0, -1, 0], [0.5, 0], o.color, wt);
  const last = start + rings * stride;
  for (let i = 0; i < segs; i += 1) {
    sb.tri(topC, start + i, start + i + 1);
    sb.tri(botC, last + i + 1, last + i);
  }
}

/* ------------------------------------------------------------------ */
/* キャラクター本体                                                     */
/* ------------------------------------------------------------------ */
export const CHIBI_COLORS = {
  skin: '#ffd6b8',
  skinShade: '#f0b892',
  eyeWhite: '#fbfdff',
  eyeDark: '#2a3350',
  brow: '#3a3244',
  mouth: '#d1697a',
  shoeSole: '#eef3fa',
  sock: '#f6f9ff',
  racketFrame: '#e8f2ff',
  racketAccent: '#ff5c8a',
  grip: '#2e3444',
};

/**
 * @param {{type:'male'|'female', hairColor:string, uniformColor:string, handedness:'right'|'left'}} config
 */
export function buildCharacterGeometry(config = {}) {
  const female = config.type === 'female';
  const shirt = config.uniformColor || '#ff7a45';
  const shorts = shade(shirt, -0.55);
  const shoe = '#f7f9fc';
  const hair = config.hairColor || '#2b2b3a';
  const skin = female ? '#ffddc4' : '#ffd6b8';
  const sb = new SkinBuilder();
  const cShirt = colorOf(shirt);
  const cShirtDark = colorOf(shade(shirt, -0.22));
  const cShirtLight = colorOf(shade(shirt, 0.35));
  const cShorts = colorOf(shorts);
  const cSkin = colorOf(skin);
  const cShoe = colorOf(shoe);
  const cSole = colorOf(CHIBI_COLORS.shoeSole);
  const cSock = colorOf(CHIBI_COLORS.sock);
  const cHair = colorOf(hair);
  const cHairHi = colorOf(shade(hair, 0.45));
  const hipY = 0.78;
  const shoulderX = 0.15;
  const waistScaleX = female ? 0.92 : 1.0;
  const chestScaleX = female ? 0.94 : 1.06;

  /* ---------------- 胴体 ---------------- */
  const torsoRings = 14;
  const torsoStart = sb.pos.length / 3;
  const segs = 16;
  for (let r = 0; r <= torsoRings; r += 1) {
    const t = r / torsoRings;
    const y = 0.70 + t * 0.50;              // 0.70 → 1.20
    const ry = (y - 0.70) / 0.50;
    // 半径プロファイル（腰 → 胸 → 肩）
    const baseX = 0.128 + Math.sin(ry * Math.PI) * 0.030 + Math.pow(ry, 2.4) * 0.012;
    const baseZ = 0.094 + Math.sin(ry * Math.PI) * 0.020;
    const rx = baseX * (ry > 0.55 ? chestScaleX : 1) * (ry < 0.25 ? 1 : 1);
    const rz = baseZ * (female ? 0.96 : 1);
    const boneW = y < 0.86
      ? w2('hips', 'spine', (y - 0.78) / 0.10)
      : y < 1.02 ? w2('spine', 'chest', (y - 0.88) / 0.14) : w1('chest');
    for (let i = 0; i <= segs; i += 1) {
      const ang = (i / segs) * Math.PI * 2;
      const cx = Math.sin(ang);
      const cz = Math.cos(ang);
      // 前面 (cz>0) を少し平らに、背中は丸く
      const shape = cz > 0 ? 1 - 0.10 * cz * cz : 1 + 0.02 * cz;
      const p = [cx * rx * shape * waistScaleX, y, cz * rz * shape];
      const n = V.norm([cx / Math.max(rx, 1e-3), 0, cz / Math.max(rz, 1e-3)]);
      // サイドの白ライン + 襟
      let col = cShirt;
      const sideStripe = (i % segs) === 0 || (i % segs) === Math.floor(segs / 2);
      if (sideStripe) col = cShirtLight;
      if (ry > 0.94) col = cShirtDark;
      if (ry < 0.10) col = cShorts;
      sb.vertex(p, n, [i / segs, t], col, boneW);
    }
  }
  {
    const stride = segs + 1;
    for (let r = 0; r < torsoRings; r += 1) {
      for (let i = 0; i < segs; i += 1) {
        const a0 = torsoStart + r * stride + i; const a1 = a0 + 1;
        const b0 = a0 + stride; const b1 = b0 + 1;
        sb.tri(a0, b0, b1);
        sb.tri(a0, b1, a1);
      }
    }
    // 首の穴を塞ぐ
    const top = torsoStart + torsoRings * stride;
    const cTop = sb.vertex([0, 1.20, 0], [0, 1, 0], [0.5, 0], cShirtDark, w1('chest'));
    for (let i = 0; i < segs; i += 1) sb.tri(cTop, top + i, top + i + 1);
    const cBot = sb.vertex([0, 0.70, 0], [0, -1, 0], [0.5, 1], cShorts, w1('hips'));
    for (let i = 0; i < segs; i += 1) sb.tri(cBot, torsoStart + i + 1, torsoStart + i);
  }

  // ショーツ（腰まわり）
  tube(sb, {
    a: [0, 0.80, 0], b: [0, 0.60, 0],
    ra: 0.140, rb: 0.152, segs: 14, rings: 3,
    sx: 1, sz: 0.74,
    weights: () => w1('hips'),
    color: (t) => (t > 0.8 ? cShorts : cShorts),
    capA: false, capB: false,
  });

  /* ---------------- 首 ---------------- */
  tube(sb, {
    a: [0, 1.16, 0], b: [0, 1.27, 0], ra: 0.052, rb: 0.046, segs: 10, rings: 2,
    weights: (t) => w2('chest', 'neck', t), color: () => cSkin, capA: false, capB: false,
  });

  /* ---------------- 頭 ---------------- */
  const headC = [0, 1.45, 0];
  sphere(sb, {
    center: headC, r: 0.175, segs: 26, rings: 18,
    sx: 1.0, sy: 1.04, sz: 0.97,
    weights: w1('head'),
    profile: (t) => {
      // 顎を細く、頬をふっくら
      if (t > 0.62) return 1 - Math.pow((t - 0.62) / 0.38, 1.6) * 0.34;
      return 1;
    },
    color: (t) => (t > 0.945 ? colorOf(CHIBI_COLORS.skinShade) : cSkin),
  });

  // 耳
  for (const s of [-1, 1]) {
    sphere(sb, {
      center: [s * 0.172, 1.44, -0.01], r: 0.040, segs: 8, rings: 6,
      sx: 0.45, sy: 1, sz: 0.75, weights: w1('head'), color: () => cSkin,
    });
  }

  /* ---------------- 顔（アニメ調の多層目） ---------------- */
  const eyeZ = 0.166;
  const eyeY = 1.442;
  const eyeDX = 0.070;
  const tan = (x, y) => V.norm([x * 0.9, y * 0.9, 1]);
  for (const s of [-1, 1]) {
    const ex = s * eyeDX;
    const n = tan(ex / 0.175, (eyeY - headC[1]) / 0.175);
    const base = [ex, eyeY, eyeZ];
    const push = (d) => [base[0] + n[0] * d, base[1] + n[1] * d, base[2] + n[2] * d];
    // 白目
    disc(sb, { center: push(0.002), normal: n, rx: 0.043, ry: 0.053, segs: 14, color: colorOf(CHIBI_COLORS.eyeWhite), weights: w1('head') });
    // 虹彩
    disc(sb, { center: push(0.005), normal: n, rx: 0.032, ry: 0.042, segs: 14, color: colorOf('#3f7fe0'), weights: w1('head') });
    // 瞳孔
    disc(sb, { center: push(0.007), normal: n, rx: 0.016, ry: 0.023, segs: 12, color: colorOf(CHIBI_COLORS.eyeDark), weights: w1('head') });
    // ハイライト
    disc(sb, {
      center: [push(0.009)[0] - 0.011, push(0.009)[1] + 0.014, push(0.009)[2]],
      normal: n, rx: 0.011, ry: 0.013, segs: 10, color: [1, 1, 1], weights: w1('head'),
    });
    // 上まぶたライン
    disc(sb, {
      center: [push(0.004)[0], push(0.004)[1] + 0.044, push(0.004)[2]],
      normal: n, rx: 0.038, ry: 0.0055, segs: 10, color: colorOf('#7a5a4e'), weights: w1('head'),
    });
    // 眉
    disc(sb, {
      center: [push(0.004)[0], push(0.004)[1] + 0.070, push(0.004)[2]],
      normal: n, rx: 0.030, ry: 0.0045, segs: 8, color: colorOf('#6b4f45'), weights: w1('head'),
    });
  }
  // 口（アニメ調の小さな笑み / 下唇の陰影つき）
  {
    const n = tan(0, -0.26);
    disc(sb, {
      center: [0, 1.352, 0.164], normal: n, rx: 0.034, ry: 0.0135, segs: 14,
      color: colorOf('#c9534f'), weights: w1('head'),
    });
    disc(sb, {
      center: [0, 1.352, 0.161], normal: n, rx: 0.030, ry: 0.0075, segs: 12,
      color: colorOf('#7e2f31'), weights: w1('head'),
    });
  }
  // 頬の赤み
  for (const s of [-1, 1]) {
    const n = tan(s * 0.62, -0.12);
    disc(sb, {
      center: [s * 0.118, 1.408, 0.135], normal: n, rx: 0.030, ry: 0.018, segs: 10,
      color: colorOf('#ffb4b4'), weights: w1('head'),
    });
  }

  /* ---------------- 髪 ---------------- */
  const hairR = 0.182;
  // 頭頂キャップ（上半分のみ / 正面には回り込まない）
  {
    const rings = 8;
    const segs = 22;
    const start = sb.pos.length / 3;
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;                 // 0 = 頭頂 / 1 = 耳の高さ
      const phi = t * (Math.PI * 0.42);
      // 縁（下側 2 リング）は頭皮へ沈めて、浮いた開口部を見せない
      const tuck = Math.max(0, Math.min(1, (t - 0.78) / 0.22));
      const tuckE = tuck * tuck * (3 - 2 * tuck);
      const rr = Math.sin(phi) * hairR * (1 - 0.17 * tuckE) * (1 + 0.05 * (1 - t));
      const y = Math.cos(phi) * hairR - 0.035 * tuckE;
      for (let i = 0; i <= segs; i += 1) {
        const th = (i / segs) * Math.PI * 2;
        // 正面 (cos th > 0) は生え際を上げて顔に被らないようにする
        const front = Math.max(0, Math.cos(th));
        const lift = front * 0.062 * (1 - tuckE * 0.5);
        const p = [Math.sin(th) * rr * 1.05, 1.452 + y + lift, Math.cos(th) * rr * 0.99 - 0.012];
        const n = V.norm([Math.sin(th) * Math.sin(phi), Math.cos(phi), Math.cos(th) * Math.sin(phi)]);
        sb.vertex(p, n, [i / segs, t], t < 0.3 ? cHairHi : cHair, w1('head'));
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r += 1) {
      for (let i = 0; i < segs; i += 1) {
        const a0 = start + r * stride + i; const a1 = a0 + 1;
        const b0 = a0 + stride; const b1 = b0 + 1;
        sb.tri(a0, b0, b1);
        sb.tri(a0, b1, a1);
      }
    }
  }

  // サイドの毛束
  for (const s of [-1, 1]) {
    tube(sb, {
      a: [s * 0.165, 1.50, -0.02], b: [s * 0.185, 1.345, 0.03],
      ra: 0.052, rb: 0.026, segs: 6, rings: 3,
      sx: 0.85, sz: 1.1, weights: w1('head'), color: () => cHair, capA: false,
    });
  }
  // 後頭部の毛束
  tube(sb, {
    a: [0, 1.545, -0.13], b: [0, 1.30, -0.175], ra: 0.10, rb: 0.038, segs: 8, rings: 3,
    sx: 1.5, sz: 0.7, weights: w1('head'), color: () => cHair, capA: false,
  });
  if (female) {
    // ポニーテール
    tube(sb, {
      a: [0, 1.47, -0.19], b: [0, 1.16, -0.30], ra: 0.062, rb: 0.022, segs: 8, rings: 5,
      sx: 1, sz: 1, weights: w1('head'), color: () => cHair,
    });
  }

  /* ---------------- 腕 ---------------- */
  for (const s of [-1, 1]) {
    const S = s > 0 ? 'L' : 'R';
    const sx = s * shoulderX;
    // 肩の丸み
    sphere(sb, {
      center: [sx, 1.128, 0], r: 0.062, segs: 10, rings: 7,
      sx: 1, sy: 0.95, sz: 1, weights: w1(`upperArm${S}`), color: () => cShirt,
    });
    // 上腕（袖 → 肌）
    tube(sb, {
      a: [sx, 1.13, 0], b: [sx, 0.915, 0],
      ra: 0.055, rb: 0.044, segs: 10, rings: 6,
      weights: (t) => (t < 0.15 ? w2('upperArm' + S, 'chest', 0.5) : w1(`upperArm${S}`)),
      color: (t) => (t < 0.42 ? cShirt : cSkin),
    });
    // 肘
    sphere(sb, {
      center: [sx, 0.912, 0], r: 0.046, segs: 8, rings: 6,
      weights: w2(`upperArm${S}`, `foreArm${S}`, 0.5), color: () => cSkin,
    });
    // 前腕
    tube(sb, {
      a: [sx, 0.912, 0], b: [sx, 0.735, 0],
      ra: 0.043, rb: 0.033, segs: 10, rings: 5,
      weights: w1(`foreArm${S}`), color: () => cSkin,
    });
    // リストバンド
    tube(sb, {
      a: [sx, 0.775, 0], b: [sx, 0.735, 0],
      ra: 0.038, rb: 0.036, segs: 10, rings: 1,
      weights: w1(`foreArm${S}`), color: () => cShirtLight, capA: false, capB: false,
    });
    // 手
    sphere(sb, {
      center: [sx, 0.705, 0], r: 0.047, segs: 10, rings: 7,
      sx: 0.85, sy: 1.05, sz: 0.95, weights: w1(`hand${S}`), color: () => cSkin,
    });
  }

  /* ---------------- 脚 ---------------- */
  for (const s of [-1, 1]) {
    const S = s > 0 ? 'L' : 'R';
    const hx = s * 0.078;
    // 太もも（ショーツ → 肌）
    tube(sb, {
      a: [hx, 0.775, 0], b: [hx, 0.425, 0],
      ra: 0.092, rb: 0.064, segs: 12, rings: 7,
      weights: (t) => (t < 0.12 ? w2(`thigh${S}`, 'hips', 0.45) : w1(`thigh${S}`)),
      color: (t) => (t < 0.40 ? cShorts : cSkin),
    });
    // 膝
    sphere(sb, {
      center: [hx, 0.420, 0], r: 0.064, segs: 9, rings: 6,
      weights: w2(`thigh${S}`, `shin${S}`, 0.5), color: () => cSkin,
    });
    // すね
    tube(sb, {
      a: [hx, 0.420, 0], b: [hx, 0.085, 0],
      ra: 0.062, rb: 0.042, segs: 10, rings: 6,
      weights: w1(`shin${S}`),
      color: (t) => (t > 0.66 ? cSock : cSkin),
    });
    // ソックス上部のライン
    tube(sb, {
      a: [hx, 0.185, 0], b: [hx, 0.150, 0],
      ra: 0.050, rb: 0.048, segs: 10, rings: 1,
      weights: w1(`shin${S}`), color: () => cShirt, capA: false, capB: false,
    });
    // シューズ
    roundBox(sb, {
      center: [hx, 0.045, 0.045], size: [0.052, 0.045, 0.115], segs: 10,
      weights: w1(`foot${S}`), color: cShoe,
    });
    // ソール
    roundBox(sb, {
      center: [hx, 0.012, 0.05], size: [0.054, 0.013, 0.120], segs: 10,
      weights: w1(`foot${S}`), color: cSole,
    });
    // 甲のライン
    roundBox(sb, {
      center: [hx, 0.062, 0.015], size: [0.044, 0.016, 0.038], segs: 8,
      weights: w1(`foot${S}`), color: cShirt,
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sb.pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sb.nrm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sb.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sb.col, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sb.si, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sb.sw, 4));
  geometry.setIndex(sb.idx);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  return { geometry, triangles: sb.triangles, vertices: sb.pos.length / 3 };
}

/** 色の明度シフト（-1..1） */
export function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const target = amount < 0 ? 0 : 1;
  const k = Math.abs(amount);
  const mix = (v) => v + (target - v) * k;
  const out = new THREE.Color(mix(c.r), mix(c.g), mix(c.b));
  return `#${out.getHexString()}`;
}

export { BONE_INDEX };
