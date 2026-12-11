/**
 * 3D アバターのメッシュ生成（v1.4.0 / Three.js）
 * ------------------------------------------------------------------
 * 外部モデル（GLB 等）を使わず、すべてプリミティブから組み立てる。
 *  - アニメ調のトゥーンシェーディング（MeshToonMaterial + 3階調ランプ）
 *  - 顔10 / 目10 / 髪15 / 髪色10 / 肌5 / 体格4 / ユニフォーム10×10×10 / ラケット5
 *  - 関節は Group の入れ子。アニメーションは avatar3d.js が回転を与える。
 */
import * as THREE from '../vendor/three.module.js';
import {
  normalizeAvatar, HAIR_COLOR_HEX, SKIN_HEX, bodyDims, avatarMeterScale,
} from '../core/avatar.js';

/* ------------------------------------------------------------------ */
/* マテリアル                                                          */
/* ------------------------------------------------------------------ */
let GRADIENT = null;

function gradientMap() {
  if (GRADIENT) return GRADIENT;
  const data = new Uint8Array([90, 150, 205, 255]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  GRADIENT = tex;
  return tex;
}

const MAT_CACHE = new Map();

function toon(hex, opts = {}) {
  const key = `${hex}|${opts.emissive || ''}|${opts.opacity || 1}`;
  if (!opts.unique && MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const m = new THREE.MeshToonMaterial({
    color: new THREE.Color(hex),
    gradientMap: gradientMap(),
    transparent: (opts.opacity || 1) < 1,
    opacity: opts.opacity || 1,
  });
  if (opts.emissive) {
    m.emissive = new THREE.Color(opts.emissive);
    m.emissiveIntensity = opts.emissiveIntensity || 0.25;
  }
  if (opts.opacity && opts.opacity < 1) m.depthWrite = false;
  if (!opts.unique) MAT_CACHE.set(key, m);
  return m;
}

const GEO_CACHE = new Map();
function cachedGeo(key, make) {
  if (!GEO_CACHE.has(key)) GEO_CACHE.set(key, make());
  return GEO_CACHE.get(key);
}

/* ------------------------------------------------------------------ */
/* 形状ヘルパー                                                        */
/* ------------------------------------------------------------------ */
function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

function capsule(r, len, mat, seg = 10) {
  return mesh(cachedGeo(`cap${r}|${len}|${seg}`, () => new THREE.CapsuleGeometry(r, len, 4, seg)), mat);
}

function ball(r, mat, w = 14, h = 10) {
  return mesh(cachedGeo(`ball${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h)), mat);
}

function box(w, h, d, mat, radius = 0) {
  if (radius > 0) {
    return mesh(cachedGeo(`rb${w}|${h}|${d}|${radius}`, () => roundedBox(w, h, d, radius)), mat);
  }
  return mesh(cachedGeo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), mat);
}

/** 角丸ボックス（押し出しではなく頂点変形の簡易版） */
function roundedBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
  const p = g.attributes.position;
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  const hd = d / 2 - r;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const cx = Math.max(-hw, Math.min(hw, x));
    const cy = Math.max(-hh, Math.min(hh, y));
    const cz = Math.max(-hd, Math.min(hd, z));
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const l = Math.hypot(dx, dy, dz) || 1;
    p.setXYZ(i, cx + (dx / l) * r, cy + (dy / l) * r, cz + (dz / l) * r);
  }
  g.computeVertexNormals();
  return g;
}

function cylinder(rt, rb, h, mat, seg = 10) {
  return mesh(cachedGeo(`cyl${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), mat);
}

function torus(r, tube, mat, arc = Math.PI * 2, seg = 8, rad = 16) {
  return mesh(cachedGeo(`tor${r}|${tube}|${arc}|${seg}|${rad}`, () => new THREE.TorusGeometry(r, tube, seg, rad, arc)), mat);
}

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

/* ------------------------------------------------------------------ */
/* 顔・目のパラメータ                                                  */
/* ------------------------------------------------------------------ */
export const FACE_SPEC = {
  Face01: { headW: 1.00, headH: 1.00, jaw: 0.96, gap: 1.00, eyeY: 0.010, brow: 0.10, mouth: 'smile', blush: 0.20 },
  Face02: { headW: 0.97, headH: 1.02, jaw: 0.92, gap: 1.06, eyeY: 0.012, brow: 0.24, mouth: 'flat', blush: 0.12 },
  Face03: { headW: 1.03, headH: 0.98, jaw: 1.02, gap: 0.94, eyeY: 0.008, brow: -0.12, mouth: 'open', blush: 0.28 },
  Face04: { headW: 0.95, headH: 1.04, jaw: 0.90, gap: 1.02, eyeY: 0.016, brow: 0.32, mouth: 'grin', blush: 0.16 },
  Face05: { headW: 1.04, headH: 0.97, jaw: 1.04, gap: 1.04, eyeY: 0.006, brow: -0.04, mouth: 'smile', blush: 0.22 },
  Face06: { headW: 0.98, headH: 1.01, jaw: 0.94, gap: 1.10, eyeY: 0.010, brow: 0.06, mouth: 'flat', blush: 0.10 },
  Face07: { headW: 1.02, headH: 1.00, jaw: 1.00, gap: 0.96, eyeY: 0.012, brow: 0.18, mouth: 'smile', blush: 0.24 },
  Face08: { headW: 0.96, headH: 1.03, jaw: 0.88, gap: 1.00, eyeY: 0.014, brow: 0.28, mouth: 'open', blush: 0.18 },
  Face09: { headW: 1.06, headH: 0.96, jaw: 1.06, gap: 1.02, eyeY: 0.004, brow: -0.18, mouth: 'grin', blush: 0.26 },
  Face10: { headW: 1.00, headH: 1.02, jaw: 0.98, gap: 0.98, eyeY: 0.010, brow: 0.14, mouth: 'flat', blush: 0.14 },
};

export const EYE_SPEC = {
  Round: { w: 1.00, h: 1.00, tilt: 0.00, iris: 0.62, lash: 0.6, lashLift: 0.00, hue: '#2f2a3a', hl: 0.30 },
  Sharp: { w: 1.12, h: 0.80, tilt: 0.24, iris: 0.54, lash: 1.0, lashLift: 0.10, hue: '#24304f', hl: 0.24 },
  Sporty: { w: 1.06, h: 0.90, tilt: 0.16, iris: 0.58, lash: 0.7, lashLift: 0.04, hue: '#2f4a3a', hl: 0.28 },
  Gentle: { w: 0.98, h: 1.04, tilt: -0.10, iris: 0.64, lash: 0.5, lashLift: 0.02, hue: '#4a3526', hl: 0.34 },
  Energetic: { w: 1.08, h: 1.02, tilt: 0.08, iris: 0.60, lash: 0.6, lashLift: 0.06, hue: '#c2562e', hl: 0.36 },
  Cool: { w: 1.04, h: 0.86, tilt: 0.10, iris: 0.52, lash: 0.9, lashLift: 0.08, hue: '#3d6fa8', hl: 0.22 },
  Focused: { w: 1.02, h: 0.84, tilt: 0.18, iris: 0.50, lash: 1.0, lashLift: 0.05, hue: '#2b2b38', hl: 0.20 },
  Calm: { w: 0.94, h: 0.94, tilt: -0.04, iris: 0.62, lash: 0.4, lashLift: 0.00, hue: '#41503f', hl: 0.30 },
  Bold: { w: 1.16, h: 1.06, tilt: 0.06, iris: 0.58, lash: 1.1, lashLift: 0.12, hue: '#3a2350', hl: 0.34 },
  Classic: { w: 1.00, h: 0.96, tilt: 0.02, iris: 0.60, lash: 0.8, lashLift: 0.03, hue: '#4a3a28', hl: 0.26 },
};

/* ------------------------------------------------------------------ */
/* 頭                                                                  */
/* ------------------------------------------------------------------ */
function deformHead(geo, spec) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const t = Math.max(0, -y / 0.12);      // 下へ行くほど顎を細く
    const taper = 1 - t * (1 - spec.jaw) * 0.85;
    p.setX(i, x * taper);
    p.setZ(i, z * taper * (z > 0 ? 1 - t * 0.10 : 1));
  }
  geo.computeVertexNormals();
  return geo;
}

function buildHead(avatar, skin) {
  const spec = FACE_SPEC[avatar.faceType] || FACE_SPEC.Face01;
  const head = new THREE.Group();

  const skullGeo = new THREE.SphereGeometry(0.118, 26, 20);
  deformHead(skullGeo, spec);
  const skull = mesh(skullGeo, skin);
  skull.scale.set(spec.headW, spec.headH, 1.0);
  head.add(skull);

  // 耳
  for (const s of [-1, 1]) {
    const ear = ball(0.022, skin, 10, 8);
    ear.scale.set(0.55, 1, 0.75);
    ear.position.set(s * 0.114 * spec.headW, -0.012, 0.004);
    head.add(ear);
  }

  // 鼻
  const nose = mesh(new THREE.ConeGeometry(0.010, 0.026, 8), skin);
  nose.rotation.x = Math.PI / 2.1;
  nose.position.set(0, -0.022, 0.118);
  head.add(nose);

  head.add(buildEyes(avatar, spec));
  head.add(buildBrows(avatar, spec));
  head.add(buildMouth(spec, avatar));
  if (spec.blush > 0.01) {
    for (const s of [-1, 1]) {
      const cheek = mesh(
        new THREE.CircleGeometry(0.021, 12),
        new THREE.MeshBasicMaterial({
          color: 0xff8fa8, transparent: true, opacity: spec.blush * 0.55, depthWrite: false,
        }),
      );
      cheek.position.set(s * 0.078 * spec.gap, -0.052, 0.096);
      cheek.rotation.y = s * 0.5;
      head.add(cheek);
    }
  }
  return head;
}

function buildEyes(avatar, spec) {
  const eye = EYE_SPEC[avatar.eyeType] || EYE_SPEC.Round;
  const g = new THREE.Group();
  const white = toon('#fdfdfd');
  const irisMat = toon(eye.hue);
  const dark = toon('#231f2b');
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const baseW = 0.030 * eye.w;
  const baseH = 0.034 * eye.h;

  for (const s of [-1, 1]) {
    const eg = group(g, s * 0.047 * spec.gap, spec.eyeY, 0.100);
    eg.rotation.z = -s * eye.tilt;

    const sclera = ball(1, white, 16, 12);
    sclera.scale.set(baseW, baseH, 0.016);
    eg.add(sclera);

    const iris = ball(1, irisMat, 14, 12);
    iris.scale.set(baseW * eye.iris, baseH * eye.iris, 0.012);
    iris.position.set(0, -0.001, 0.012);
    eg.add(iris);

    const pupil = ball(1, dark, 12, 10);
    pupil.scale.set(baseW * eye.iris * 0.5, baseH * eye.iris * 0.52, 0.010);
    pupil.position.set(0, -0.001, 0.019);
    eg.add(pupil);

    const hl = ball(1, hlMat, 8, 6);
    hl.scale.set(baseW * eye.hl * 0.5, baseH * eye.hl * 0.5, 0.006);
    hl.position.set(-s * baseW * 0.22, baseH * 0.24, 0.024);
    eg.add(hl);

    // 上まつ毛（目の形を決めるライン）
    const lash = box(baseW * 2.25, 0.004 * eye.lash + 0.0016, 0.008, dark);
    lash.position.set(0, baseH * (0.92 + eye.lashLift), 0.012);
    lash.rotation.z = -s * (eye.tilt * 0.6);
    eg.add(lash);

    // 下ライン（控えめ）
    const lower = box(baseW * 1.5, 0.0014, 0.004, toon('#b98580'));
    lower.position.set(0, -baseH * 0.88, 0.012);
    eg.add(lower);
  }
  return g;
}

function buildBrows(avatar, spec) {
  const g = new THREE.Group();
  const browMat = toon(HAIR_COLOR_HEX[avatar.hairColor].base);
  for (const s of [-1, 1]) {
    const b = box(0.042, 0.007, 0.010, browMat, 0.003);
    b.position.set(s * 0.050 * spec.gap, 0.054, 0.100);
    b.rotation.z = -s * spec.brow;
    b.rotation.y = s * 0.35;
    g.add(b);
  }
  return g;
}

function buildMouth(spec, avatar) {
  const g = new THREE.Group();
  const lip = toon('#c05a58');
  const dark = toon('#7e3336');
  if (spec.mouth === 'smile') {
    const m = torus(0.016, 0.0035, lip, Math.PI * 0.7);
    m.rotation.set(0, 0, Math.PI + Math.PI * 0.15);
    m.position.set(0, -0.052, 0.106);
    g.add(m);
  } else if (spec.mouth === 'grin') {
    const m = torus(0.020, 0.004, lip, Math.PI * 0.8);
    m.rotation.set(0, 0, Math.PI + Math.PI * 0.1);
    m.position.set(0, -0.048, 0.106);
    g.add(m);
    for (const s of [-1, 1]) {
      const fang = mesh(new THREE.ConeGeometry(0.0035, 0.008, 6), toon('#ffffff'));
      fang.rotation.x = Math.PI;
      fang.position.set(s * 0.011, -0.055, 0.111);
      g.add(fang);
    }
  } else if (spec.mouth === 'open') {
    const m = ball(1, dark, 14, 10);
    m.scale.set(0.014, 0.011, 0.008);
    m.position.set(0, -0.052, 0.108);
    g.add(m);
  } else {
    const m = box(0.022, 0.0035, 0.006, lip, 0.0018);
    m.position.set(0, -0.052, 0.108);
    g.add(m);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* 髪（15種）                                                          */
/* ------------------------------------------------------------------ */
function hairCap(radius, colors, scaleY = 1.0) {
  const geo = new THREE.SphereGeometry(radius, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const m = mesh(geo, toon(colors.base));
  m.scale.set(1.02, scaleY, 1.04);
  return m;
}

function fringePiece(w, h, d, colors, x, y, z, rz = 0, ry = 0, tip = false) {
  const g = new THREE.Group();
  const main = box(w, h, d, toon(colors.base), Math.min(w, h) * 0.3);
  g.add(main);
  if (tip) {
    const t = box(w * 0.55, h * 0.28, d * 0.85, toon(colors.tip), w * 0.14);
    t.position.y = -h * 0.56;
    g.add(t);
  }
  g.position.set(x, y, z);
  g.rotation.z = rz;
  g.rotation.y = ry;
  return g;
}

function buildHair(avatar, spec) {
  const colors = HAIR_COLOR_HEX[avatar.hairColor] || HAIR_COLOR_HEX.Black;
  const g = new THREE.Group();
  const style = avatar.hairStyle;
  const family = style.replace(/\d+$/, '');
  const variant = Number(style.match(/(\d+)$/)?.[1] || 1);
  const cap = hairCap(0.126, colors, 1.06);
  cap.position.set(0, 0.008, -0.004);
  g.add(cap);

  const front = (count, len, rzz) => {
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      g.add(fringePiece(
        0.040, len + Math.abs(t) * 0.012, 0.026, colors,
        t * 0.115, 0.055 - Math.abs(t) * 0.014, 0.098 - Math.abs(t) * 0.010,
        rzz * t, t * 0.25, true,
      ));
    }
  };

  const backLength = (len, width = 0.20) => {
    const b = box(width, len, 0.075, toon(colors.base), 0.035);
    b.position.set(0, 0.045 - len / 2, -0.098);
    g.add(b);
    const tip = box(width * 0.92, len * 0.26, 0.07, toon(colors.tip), 0.032);
    tip.position.set(0, 0.045 - len - len * 0.04, -0.096);
    g.add(tip);
    return b;
  };

  const sideLocks = (len, offset = 0.106, z = 0.028) => {
    for (const s of [-1, 1]) {
      const l = box(0.038, len, 0.052, toon(colors.base), 0.016);
      l.position.set(s * offset, 0.030 - len / 2, z);
      l.rotation.z = s * 0.04;
      g.add(l);
    }
  };

  const sportyTufts = (n, up) => {
    for (let i = 0; i < n; i += 1) {
      const t = (i / (n - 1) - 0.5);
      const cone = mesh(new THREE.ConeGeometry(0.030, 0.070 + up * 0.03, 7), toon(colors.base));
      cone.position.set(t * 0.135, 0.108 + (i % 2) * 0.012, -0.020 + Math.abs(t) * 0.035);
      cone.rotation.z = t * 0.9;
      cone.rotation.x = -0.32 - (i % 2) * 0.16;
      g.add(cone);
    }
  };

  switch (family) {
    case 'Short':
      if (variant === 1) {
        front(4, 0.052, 0.10);
        sideLocks(0.055);
      } else {
        front(3, 0.044, -0.14);
        sideLocks(0.040);
        // センターパート寄り
        for (const s of [-1, 1]) {
          g.add(fringePiece(0.050, 0.048, 0.028, colors, s * 0.062, 0.060, 0.094, s * 0.30, s * 0.25, true));
        }
      }
      break;
    case 'Medium':
      if (variant === 1) {
        front(4, 0.062, 0.06);
        sideLocks(0.135);
        backLength(0.085, 0.22);
      } else {
        front(3, 0.058, -0.10);
        sideLocks(0.155, 0.108, 0.010);
        backLength(0.11, 0.23);
      }
      break;
    case 'Long':
      if (variant === 1) {
        front(4, 0.070, 0.05);
        sideLocks(0.300, 0.104, 0.012);
        backLength(0.330, 0.235);
      } else {
        for (let i = 0; i < 3; i += 1) {
          const t = i - 1;
          const sheet = box(0.070, 0.36, 0.060, toon(i === 1 ? colors.hi : colors.base), 0.030);
          sheet.position.set(t * 0.068, -0.145, -0.098);
          sheet.rotation.z = t * 0.06;
          g.add(sheet);
        }
        sideLocks(0.290, 0.106, 0.018);
        front(3, 0.062, 0.02);
      }
      break;
    case 'Ponytail': {
      front(4, 0.052, 0.08);
      sideLocks(0.070);
      const tieY = variant === 1 ? 0.070 : 0.020;
      const tie = cylinder(0.020, 0.020, 0.026, toon(colors.tip));
      tie.rotation.x = Math.PI / 2;
      tie.position.set(0, tieY, -0.122);
      g.add(tie);
      const tail = ball(0.052, toon(colors.base), 14, 12);
      tail.scale.set(0.72, 1.9, 0.66);
      tail.position.set(0, tieY - 0.115, -0.160);
      tail.rotation.x = variant === 1 ? 0.18 : 0.34;
      g.add(tail);
      const tailTip = ball(0.036, toon(colors.tip), 12, 10);
      tailTip.scale.set(0.70, 1.5, 0.62);
      tailTip.position.set(0, tieY - 0.235, -0.190 - variant * 0.010);
      g.add(tailTip);
      break;
    }
    case 'Sporty':
      sportyTufts(variant === 1 ? 5 : 7, variant === 1 ? 0.2 : 0.6);
      front(3, 0.040, -0.08);
      sideLocks(0.038);
      break;
    case 'Layer':
      for (let i = 0; i < 3; i += 1) {
        const s = new THREE.Group();
        const shell = hairCap(0.128 + i * 0.004, i === 1 ? colors.hi : colors.base, 1.0 - i * 0.02);
        shell.position.y = -i * 0.030;
        s.add(shell);
        shell.material = toon(i === 1 ? colors.hi : colors.base);
        g.add(s);
      }
      front(variant === 1 ? 5 : 4, 0.060 + variant * 0.012, variant === 1 ? 0.12 : -0.06);
      sideLocks(variant === 1 ? 0.150 : 0.200);
      backLength(variant === 1 ? 0.090 : 0.150, 0.24);
      break;
    case 'Wave': {
      front(4, 0.058, 0.04);
      sideLocks(variant === 1 ? 0.140 : 0.230);
      const n = variant === 1 ? 3 : 4;
      for (let i = 0; i < n; i += 1) {
        const w = ball(0.056, toon(i % 2 ? colors.hi : colors.base), 14, 12);
        w.scale.set(1.0, 0.62, 0.7);
        w.position.set((i - (n - 1) / 2) * 0.062, 0.030 - i * 0.002, -0.104);
        g.add(w);
      }
      backLength(variant === 1 ? 0.120 : 0.210, 0.235);
      break;
    }
    case 'Simple':
    default:
      front(4, 0.050, 0.00);
      sideLocks(0.060);
      break;
  }

  // 後頭部のハイライト（共通）
  const shine = ball(0.052, toon(colors.hi), 12, 8);
  shine.scale.set(1.5, 0.5, 0.9);
  shine.position.set(-0.012, 0.104, 0.052);
  shine.rotation.x = -0.5;
  g.add(shine);

  return g;
}

/* ------------------------------------------------------------------ */
/* ユニフォーム                                                        */
/* ------------------------------------------------------------------ */
function torsoMesh(dims, color, depthScale = 1) {
  const mat = toon(color);
  const m = capsule(0.148, 0.20, mat, 14);
  m.scale.set(dims.shoulder, 1, dims.depth * depthScale);
  m.position.y = 0.0;
  return m;
}

function buildTop(variant, colors, dims) {
  const g = new THREE.Group();
  const num = Number(String(variant).replace(/\D/g, '')) || 1;
  const mat = toon(colors.topColor);
  const accent = toon('#ffffff');
  const dark = toon(shade(colors.topColor, -0.22));

  const body = torsoMesh(dims, colors.topColor, num === 9 ? 1.10 : 1);
  g.add(body);

  // 裾（丈違い）
  const hem = box(0.245 * dims.shoulder, 0.030, 0.150 * dims.depth, dark, 0.014);
  hem.position.y = -0.120;
  g.add(hem);

  const sleeveLen = num === 5 ? 0.20 : (num === 2 || num === 3 ? 0.0 : 0.085);
  const sleeveKind = num === 2 ? 'strap' : (num === 3 ? 'racer' : 'normal');

  for (const s of [-1, 1]) {
    if (sleeveLen > 0) {
      const sl = capsule(0.048, sleeveLen, mat, 10);
      sl.position.set(s * 0.150 * dims.shoulder, -0.02, 0);
      sl.rotation.z = s * 0.20;
      g.add(sl);
    }
    if (sleeveKind === 'racer' && num === 3) {
      const strap = box(0.040, 0.090, 0.120, mat, 0.016);
      strap.position.set(s * 0.088 * dims.shoulder, 0.128, 0);
      strap.rotation.z = s * 0.18;
      g.add(strap);
    }
    if (sleeveKind !== 'normal') {
      const strap = capsule(0.020, 0.070, mat, 8);
      strap.position.set(s * 0.108 * dims.shoulder, 0.120, 0.010);
      strap.rotation.z = s * 0.30;
      g.add(strap);
    }
  }

  // 襟
  if (num === 4) {
    for (const s of [-1, 1]) {
      const collar = box(0.075, 0.045, 0.020, accent, 0.010);
      collar.position.set(s * 0.036, 0.150, 0.095);
      collar.rotation.z = s * 0.55;
      collar.rotation.y = s * 0.2;
      g.add(collar);
    }
    const placket = box(0.014, 0.070, 0.012, accent);
    placket.position.set(0, 0.108, 0.118);
    g.add(placket);
    for (let i = 0; i < 2; i += 1) {
      const btn = ball(0.006, toon('#f2f4f8'));
      btn.position.set(0, 0.125 - i * 0.030, 0.126);
      g.add(btn);
    }
  } else if (num === 7) {
    const collar = torus(0.052, 0.011, dark, Math.PI * 2, 8, 18);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.150;
    g.add(collar);
    const zip = box(0.008, 0.245, 0.010, toon('#dfe6ef'));
    zip.position.set(0, -0.010, 0.126);
    g.add(zip);
  } else {
    const neck = torus(0.045, 0.008, num === 8 ? accent : dark, Math.PI * 2, 8, 18);
    neck.rotation.x = Math.PI / 2;
    neck.position.y = 0.148;
    g.add(neck);
  }

  if (num === 6 || num === 10) {
    // サイド / 斜めのアクセント
    for (const s of [-1, 1]) {
      const stripe = box(0.018, 0.230, 0.150 * dims.depth, accent);
      stripe.position.set(s * 0.126 * dims.shoulder, -0.010, 0);
      g.add(stripe);
    }
    if (num === 10) {
      const sash = box(0.035, 0.290, 0.012, accent);
      sash.position.set(0, 0.0, 0.126);
      sash.rotation.z = 0.55;
      g.add(sash);
    }
  }
  if (num === 8) {
    const v = mesh(new THREE.ConeGeometry(0.045, 0.060, 3), toon('#22304a'));
    v.rotation.x = Math.PI;
    v.rotation.z = Math.PI;
    v.position.set(0, 0.110, 0.120);
    v.scale.z = 0.1;
    g.add(v);
  }
  return g;
}

function buildBottom(variant, colors, dims) {
  const g = new THREE.Group();
  const num = Number(String(variant).replace(/\D/g, '')) || 1;
  const mat = toon(colors.bottomColor);
  const accent = toon('#f7f9fc');
  const dark = toon(shade(colors.bottomColor, -0.25));
  const isSkirt = num === 4 || num === 9;
  const isPants = num === 5 || num === 6;

  const waist = cylinder(0.132 * dims.waist, 0.140 * dims.waist, 0.055, dark);
  waist.position.y = 0.0;
  waist.scale.z = dims.depth;
  g.add(waist);

  const length = isPants ? 0.40 : (num === 2 ? 0.175 : 0.115);
  for (const s of [-1, 1]) {
    const leg = cylinder(0.078 * dims.arm, 0.066 * dims.arm, length, mat, 12);
    leg.scale.z = dims.depth;
    leg.position.set(s * 0.062 * dims.waist, -length / 2 - 0.020, 0);
    g.add(leg);
    const cuff = cylinder(0.068 * dims.arm, 0.066 * dims.arm, 0.022, num % 2 ? accent : dark, 12);
    cuff.scale.z = dims.depth;
    cuff.position.set(s * 0.062 * dims.waist, -length - 0.020, 0);
    g.add(cuff);
  }

  if (isSkirt) {
    const geo = new THREE.CylinderGeometry(0.145 * dims.waist, 0.245 * dims.waist, num === 9 ? 0.20 : 0.15, 20, 1, true);
    const skirt = mesh(geo, new THREE.MeshToonMaterial({
      color: new THREE.Color(colors.bottomColor), gradientMap: gradientMap(), side: THREE.DoubleSide,
    }));
    skirt.scale.z = dims.depth;
    skirt.position.y = -0.09;
    g.add(skirt);
    const hemLine = torus(0.245 * dims.waist, 0.006, accent, Math.PI * 2, 6, 24);
    hemLine.rotation.x = Math.PI / 2;
    hemLine.scale.z = dims.depth;
    hemLine.position.y = -0.165;
    g.add(hemLine);
  }
  if (num === 3 || num === 7) {
    for (const s of [-1, 1]) {
      const stripe = box(0.012, length + 0.060, 0.150 * dims.depth, accent);
      stripe.position.set(s * 0.104 * dims.waist, -length / 2 - 0.010, 0);
      g.add(stripe);
    }
  }
  if (num === 10) {
    const band = torus(0.134 * dims.waist, 0.010, accent, Math.PI * 2, 8, 20);
    band.rotation.x = Math.PI / 2;
    band.scale.z = dims.depth;
    band.position.y = 0.012;
    g.add(band);
  }
  return g;
}

function buildShoe(variant, colors) {
  const g = new THREE.Group();
  const num = Number(String(variant).replace(/\D/g, '')) || 1;
  const mat = toon(colors.shoeColor);
  const accent = toon(num % 3 === 0 ? '#ffd23f' : (num % 3 === 1 ? '#4fc3f7' : '#ff5c8a'));
  const sole = toon('#f2f4f8');

  const foot = box(0.075, 0.058, 0.185, mat, 0.026);
  foot.position.set(0, -0.028, 0.038);
  g.add(foot);

  const toe = ball(0.042, mat, 12, 10);
  toe.scale.set(0.85, 0.60, 1.15);
  toe.position.set(0, -0.030, 0.118);
  g.add(toe);

  const base = box(0.080, 0.020, 0.195, sole, 0.009);
  base.position.set(0, -0.060, 0.040);
  g.add(base);

  if (num === 1 || num === 5 || num === 9) {
    const collar = cylinder(0.046, 0.046, 0.045, mat, 12);
    collar.position.set(0, 0.010, -0.020);
    g.add(collar);
  }
  if (num === 2 || num === 6 || num === 10) {
    for (let i = 0; i < 3; i += 1) {
      const stripe = box(0.082, 0.006, 0.014, accent);
      stripe.position.set(0, 0.002 - i * 0.014, -0.008 + i * 0.010);
      g.add(stripe);
    }
  }
  if (num === 3 || num === 4 || num === 7 || num === 8) {
    const swoosh = box(0.010, 0.014, 0.105, accent, 0.005);
    swoosh.position.set(0.040, -0.016, 0.040);
    swoosh.rotation.z = -0.18;
    g.add(swoosh);
  }
  return g;
}

function buildRacket(type, colors) {
  const g = new THREE.Group();
  const spec = {
    Beginner: { color: '#e9f2ff', grip: '#22304a', head: 1.0, flex: -0.15 },
    Control: { color: '#f2f6ff', grip: '#3f6bd8', head: 1.0, flex: -0.05 },
    Attack: { color: '#ff5c8a', grip: '#22304a', head: 1.06, flex: -0.22 },
    Speed: { color: '#4fc3f7', grip: '#12324a', head: 0.94, flex: 0.05 },
    Professional: { color: '#ffd23f', grip: '#111827', head: 1.03, flex: -0.10 },
  }[type] || { color: '#e9f2ff', grip: '#22304a', head: 1.0, flex: -0.1 };

  const grip = cylinder(0.011, 0.013, 0.115, toon(spec.grip), 10);
  grip.position.y = 0.0;
  g.add(grip);
  const cap = ball(0.014, toon(spec.grip), 10, 8);
  cap.position.y = -0.060;
  g.add(cap);
  const shaft = cylinder(0.006, 0.008, 0.150, toon(spec.color), 8);
  shaft.position.y = 0.128;
  g.add(shaft);

  const headR = 0.072 * spec.head;
  const head = torus(headR, 0.0055, toon(spec.color), Math.PI * 2, 7, 22);
  head.scale.set(1.0, 1.18, 1.0);
  head.position.y = 0.285;
  head.rotation.x = 0.06;
  g.add(head);

  // ストリングス
  const stringMat = new THREE.LineBasicMaterial({ color: 0xdfe7f2, transparent: true, opacity: 0.55 });
  const pts = [];
  for (let i = -2; i <= 2; i += 1) {
    const x = i * (headR / 2.6);
    const h = Math.sqrt(Math.max(0, headR * headR - x * x)) * 1.18;
    pts.push(new THREE.Vector3(x, 0.285 - h, 0.001), new THREE.Vector3(x, 0.285 + h, 0.001));
  }
  for (let i = -2; i <= 2; i += 1) {
    const y = i * (headR * 0.45);
    const w = Math.sqrt(Math.max(0, headR * headR - (y / 1.18) * (y / 1.18)));
    pts.push(new THREE.Vector3(-w, 0.285 + y, 0.001), new THREE.Vector3(w, 0.285 + y, 0.001));
  }
  const stringGeo = new THREE.BufferGeometry().setFromPoints(pts);
  g.add(new THREE.LineSegments(stringGeo, stringMat));

  // フレームのアクセント
  const accent = torus(headR, 0.0025, toon(spec.grip), Math.PI * 2, 7, 22);
  accent.scale.set(1.0, 1.18, 1.0);
  accent.position.set(0, 0.285, 0.0055);
  g.add(accent);

  return g;
}

/* ------------------------------------------------------------------ */
/* 色操作                                                              */
/* ------------------------------------------------------------------ */
function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * (1 + Math.abs(amount) * 0.2)), Math.max(0.02, Math.min(0.98, hsl.l + amount * 0.5)));
  return `#${c.getHexString()}`;
}

/* ------------------------------------------------------------------ */
/* 組み立て                                                            */
/* ------------------------------------------------------------------ */
export function buildAvatarModel(input, opts = {}) {
  const av = normalizeAvatar(input);
  const dims = bodyDims(av);
  const skinHex = (SKIN_HEX[av.skinTone] || SKIN_HEX.Tone02).base;
  const skin = toon(skinHex);
  const skinShade = toon((SKIN_HEX[av.skinTone] || SKIN_HEX.Tone02).shade);

  const root = new THREE.Group();
  root.name = 'avatar';
  const scale = avatarMeterScale(av);
  root.scale.setScalar(scale);

  const rig = { root, scale };

  // 骨盤
  const hips = group(root, 0, 0.905, 0);
  rig.hips = hips;

  // 胴（上半身）
  const spine = group(hips, 0, 0.0, 0);
  rig.spine = spine;
  const chest = group(spine, 0, 0.230, 0);
  rig.chest = chest;

  const top = buildTop(av.uniform.top, av.uniform, dims);
  top.position.y = 0.0;
  chest.add(top);

  // 肩・腕
  const armLength = 0.255;
  const foreLength = 0.235;
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'L' : 'R';
    const sh = group(chest, side * 0.163 * dims.shoulder, 0.120, 0);
    rig[`sh${key}`] = sh;
    const upper = capsule(0.040 * dims.arm, armLength - 0.06, skin, 10);
    upper.position.y = -armLength / 2;
    sh.add(upper);
    // 袖（肩側）
    const sleeve = capsule(0.045 * dims.arm, 0.075, toon(av.uniform.topColor), 10);
    sleeve.position.y = -0.035;
    sh.add(sleeve);

    const el = group(sh, 0, -armLength, 0);
    rig[`el${key}`] = el;
    const fore = capsule(0.036 * dims.arm, foreLength - 0.055, skin, 10);
    fore.position.y = -foreLength / 2;
    el.add(fore);

    const hand = group(el, 0, -foreLength, 0);
    rig[`hand${key}`] = hand;
    const palm = ball(0.034 * dims.arm, skin, 12, 10);
    palm.scale.set(1, 1.05, 0.75);
    palm.position.y = -0.018;
    hand.add(palm);
  }

  // 脚
  const thighLen = 0.415;
  const shinLen = 0.410;
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'L' : 'R';
    const hip = group(hips, side * 0.072 * dims.waist, -0.035, 0);
    rig[`hip${key}`] = hip;
    const thigh = capsule(0.058 * dims.leg, thighLen - 0.075, skin, 10);
    thigh.position.y = -thighLen / 2;
    hip.add(thigh);
    // ショートパンツの裾
    const shortLeg = capsule(0.062 * dims.leg, 0.070, toon(av.uniform.bottomColor), 10);
    shortLeg.position.y = -0.055;
    hip.add(shortLeg);

    const knee = group(hip, 0, -thighLen, 0);
    rig[`knee${key}`] = knee;
    const shin = capsule(0.046 * dims.leg, shinLen - 0.070, skin, 10);
    shin.position.y = -shinLen / 2;
    knee.add(shin);

    const ankle = group(knee, 0, -shinLen, 0);
    rig[`ankle${key}`] = ankle;
    const shoe = buildShoe(av.uniform.shoes, av.uniform);
    shoe.position.set(0, 0.020, 0);
    ankle.add(shoe);

    // ソックス
    const sock = cylinder(0.048 * dims.leg, 0.046 * dims.leg, 0.115, toon('#f7f9fc'), 12);
    sock.position.y = 0.075;
    ankle.add(sock);
  }

  // 首・頭
  const neck = group(chest, 0, 0.155, 0);
  rig.neck = neck;
  const neckMesh = cylinder(0.040, 0.046, 0.070, skinShade, 12);
  neckMesh.position.y = 0.020;
  neck.add(neckMesh);

  const headPivot = group(neck, 0, 0.055, 0);
  rig.head = headPivot;
  const head = buildHead(av, skin);
  headPivot.add(head);
  headPivot.scale.setScalar(1.08);   // アニメ調の頭身

  const hair = buildHair(av, FACE_SPEC[av.faceType] || FACE_SPEC.Face01);
  headPivot.add(hair);
  rig.hair = hair;

  // ラケット（利き手）
  const handKey = av.handedness === 'left' ? 'L' : 'R';
  const racket = buildRacket(av.racket, av.uniform);
  racket.position.set(0, -0.020, 0.010);
  racket.rotation.set(-0.75, 0, 0.12);
  rig[`hand${handKey}`].add(racket);
  rig.racket = racket;

  // 輪郭線（プレビュー時のみ）
  if (opts.outline) {
    const outlineMat = new THREE.MeshBasicMaterial({ color: 0x101826, side: THREE.BackSide, transparent: true, opacity: 0.85 });
    root.traverse((o) => {
      if (!o.isMesh || o.material === outlineMat) return;
      if (o.material && o.material.transparent) return;
      const clone = new THREE.Mesh(o.geometry, outlineMat);
      clone.scale.multiplyScalar(1.035);
      o.add(clone);
      o.userData.outline = clone;
    });
  }

  return { root, rig, avatar: av, dims };
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.isMesh || o.isLineSegments) {
      if (o.geometry && ![...GEO_CACHE.values()].includes(o.geometry)) o.geometry.dispose?.();
    }
  });
}
