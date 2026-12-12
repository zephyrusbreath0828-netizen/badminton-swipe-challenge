/**
 * 頭部・顔・目・髪の入口（v1.5.0）
 * ------------------------------------------------------------------
 * 球体ではなく、断面リングの積層で「額 → 頬骨 → 顎 → 顎先」まで
 * 立体形状を彫り込む。目は 6 レイヤー構成のアニメ調。
 */
import * as THREE from '../../vendor/three.module.js';
import { ringLathe, shapeMesh } from './geo.js';
import { cel, flat } from './mat.js';
import { SKIN_HEX, HAIR_COLOR_HEX } from '../../core/avatar.js';

/* ------------------------------------------------------------------ */
/* 顔タイプ（10 種）                                                    */
/* ------------------------------------------------------------------ */
export const FACE_SPEC = {
  Face01: { w: 1.00, jaw: 0.98, chin: 1.00, depth: 1.00, cheek: 1.00, eyeGap: 1.00, brow: 1.00, mouth: 0.55, nose: 1.00, lid: 1.00 },
  Face02: { w: 1.03, jaw: 1.06, chin: 0.98, depth: 1.02, cheek: 1.04, eyeGap: 1.02, brow: 1.08, mouth: 0.45, nose: 1.05, lid: 1.02 },
  Face03: { w: 0.97, jaw: 0.92, chin: 1.03, depth: 0.98, cheek: 0.96, eyeGap: 0.98, brow: 0.95, mouth: 0.70, nose: 0.95, lid: 0.98 },
  Face04: { w: 1.01, jaw: 1.02, chin: 1.01, depth: 1.00, cheek: 1.06, eyeGap: 1.00, brow: 1.02, mouth: 0.60, nose: 1.00, lid: 1.04 },
  Face05: { w: 0.99, jaw: 0.95, chin: 1.00, depth: 0.99, cheek: 0.98, eyeGap: 1.04, brow: 0.98, mouth: 0.50, nose: 0.98, lid: 0.96 },
  Face06: { w: 1.02, jaw: 1.00, chin: 1.04, depth: 1.01, cheek: 1.02, eyeGap: 0.96, brow: 1.05, mouth: 0.40, nose: 1.02, lid: 1.00 },
  Face07: { w: 0.96, jaw: 0.94, chin: 0.99, depth: 0.97, cheek: 0.95, eyeGap: 1.00, brow: 0.92, mouth: 0.75, nose: 0.94, lid: 0.94 },
  Face08: { w: 1.04, jaw: 1.08, chin: 0.97, depth: 1.03, cheek: 1.05, eyeGap: 1.03, brow: 1.10, mouth: 0.48, nose: 1.06, lid: 1.03 },
  Face09: { w: 1.00, jaw: 0.99, chin: 1.02, depth: 1.00, cheek: 1.00, eyeGap: 0.99, brow: 1.00, mouth: 0.65, nose: 1.00, lid: 1.00 },
  Face10: { w: 1.01, jaw: 1.03, chin: 0.96, depth: 1.02, cheek: 1.03, eyeGap: 1.01, brow: 1.06, mouth: 0.58, nose: 1.03, lid: 1.01 },
};

/* ------------------------------------------------------------------ */
/* 目タイプ（10 種）                                                    */
/* ------------------------------------------------------------------ */
export const EYE_SPEC = {
  Round: { w: 0.0500, h: 0.0420, tilt: 0.09, iris: 0.0152, lash: 1.00, lower: 0.62, brow: 0.95, open: 1.00 },
  Sharp: { w: 0.0525, h: 0.0350, tilt: 0.22, iris: 0.0136, lash: 1.30, lower: 0.38, brow: 1.05, open: 0.94 },
  Sporty: { w: 0.0495, h: 0.0385, tilt: 0.16, iris: 0.0146, lash: 1.12, lower: 0.50, brow: 1.14, open: 0.98 },
  Gentle: { w: 0.0500, h: 0.0405, tilt: 0.01, iris: 0.0154, lash: 0.84, lower: 0.72, brow: 0.86, open: 1.00 },
  Energetic: { w: 0.0520, h: 0.0445, tilt: 0.18, iris: 0.0160, lash: 1.16, lower: 0.58, brow: 1.22, open: 1.00 },
  Cool: { w: 0.0515, h: 0.0335, tilt: 0.21, iris: 0.0134, lash: 1.34, lower: 0.32, brow: 1.02, open: 0.90 },
  Focused: { w: 0.0505, h: 0.0360, tilt: 0.14, iris: 0.0142, lash: 1.22, lower: 0.44, brow: 1.18, open: 0.93 },
  Calm: { w: 0.0490, h: 0.0380, tilt: 0.05, iris: 0.0146, lash: 0.94, lower: 0.56, brow: 0.90, open: 0.97 },
  Bold: { w: 0.0545, h: 0.0425, tilt: 0.20, iris: 0.0156, lash: 1.38, lower: 0.60, brow: 1.28, open: 1.00 },
  Classic: { w: 0.0500, h: 0.0390, tilt: 0.10, iris: 0.0148, lash: 1.06, lower: 0.60, brow: 0.96, open: 1.00 },
};

/* 頭部の基準断面（顎先 0.000 → 頭頂 0.238） */
const HEAD_PROFILE = [
  [0.002, 0.006, 0.008, 0.010],
  [0.010, 0.026, 0.030, 0.010],
  [0.020, 0.040, 0.044, 0.008],
  [0.034, 0.050, 0.052, 0.005],
  [0.050, 0.058, 0.058, 0.003],
  [0.066, 0.065, 0.063, 0.001],
  [0.082, 0.070, 0.067, 0.000],
  [0.098, 0.073, 0.070, 0.000],
  [0.114, 0.075, 0.072, 0.000],
  [0.132, 0.076, 0.074, -0.001],
  [0.150, 0.077, 0.075, -0.002],
  [0.170, 0.076, 0.075, -0.003],
  [0.190, 0.073, 0.073, -0.004],
  [0.208, 0.066, 0.068, -0.005],
  [0.224, 0.052, 0.056, -0.005],
  [0.233, 0.030, 0.034, -0.005],
  [0.238, 0.004, 0.006, -0.005],
];

const CHIN_Y = 0.03;

/* ------------------------------------------------------------------ */
/* 虹彩テクスチャ                                                      */
/* ------------------------------------------------------------------ */
const IRIS_CACHE = new Map();
function irisTexture(hex) {
  if (IRIS_CACHE.has(hex)) return IRIS_CACHE.get(hex);
  const S = 160;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const base = new THREE.Color(hex);
  const dark = base.clone().multiplyScalar(0.32);
  const bright = base.clone().lerp(new THREE.Color(0xffffff), 0.55);

  const grad = g.createRadialGradient(S / 2, S * 0.56, S * 0.04, S / 2, S / 2, S * 0.5);
  grad.addColorStop(0, '#0b0a12');
  grad.addColorStop(0.26, `#${dark.getHexString()}`);
  grad.addColorStop(0.42, `#${base.getHexString()}`);
  grad.addColorStop(0.74, `#${bright.getHexString()}`);
  grad.addColorStop(0.94, `#${dark.getHexString()}`);
  grad.addColorStop(1, '#1a1520');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  g.fill('evenodd');

  // 瞳孔
  g.fillStyle = 'rgba(10,8,16,0.92)';
  g.beginPath();
  g.arc(S / 2, S * 0.52, S * 0.15, 0, Math.PI * 2);
  g.fill();

  // 下部の反射光
  const glow = g.createLinearGradient(0, S * 0.55, 0, S);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(1, 'rgba(255,255,255,0.42)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  IRIS_CACHE.set(hex, tex);
  return tex;
}

/* ------------------------------------------------------------------ */
/* 目                                                                  */
/* ------------------------------------------------------------------ */
function eyeShape(w, h) {
  const s = new THREE.Shape();
  s.moveTo(-w * 0.5, h * 0.02);
  s.bezierCurveTo(-w * 0.30, h * 0.66, w * 0.16, h * 0.70, w * 0.5, h * 0.10);
  s.bezierCurveTo(w * 0.34, -h * 0.52, -w * 0.20, -h * 0.60, -w * 0.5, h * 0.02);
  return s;
}

function lashShape(w, h, thick) {
  const s = new THREE.Shape();
  s.moveTo(-w * 0.53, h * 0.02);
  s.bezierCurveTo(-w * 0.32, h * 0.74, w * 0.18, h * 0.78, w * 0.56, h * 0.12);
  s.lineTo(w * 0.66, h * 0.03);
  s.lineTo(w * 0.54, h * 0.07);
  s.bezierCurveTo(w * 0.16, h * 0.60, -w * 0.30, h * 0.56, -w * 0.50, h * 0.02 - thick);
  return s;
}

function buildEye(side, eye, irisHex, lashHex) {
  const g = new THREE.Group();
  const w = eye.w;
  const h = eye.h;
  const iris = new THREE.Mesh(
    new THREE.CircleGeometry(eye.iris, 26),
    new THREE.MeshBasicMaterial({ map: irisTexture(irisHex) }),
  );
  iris.position.set(0, h * 0.08, 0.0062);
  iris.userData.noOutline = true;

  // 1) 白目
  const sclera = new THREE.Mesh(shapeMesh(eyeShape(w, h), 0.004, 0.0016), flat('#f3f6ff'));
  sclera.userData.noOutline = true;
  g.add(sclera);

  // 2) 虹彩（奥）
  const back = iris.clone();
  back.position.z = 0.0050;
  back.scale.setScalar(1.12);
  back.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2a2438) });
  back.userData.noOutline = true;
  g.add(back);

  // 3) 虹彩
  g.add(iris);

  // 4) 瞳孔の締め
  const pupil = new THREE.Mesh(
    new THREE.CircleGeometry(eye.iris * 0.34, 18),
    flat('#0a0812'),
  );
  pupil.position.set(0, h * 0.08 + eye.iris * 0.05, 0.0068);
  pupil.userData.noOutline = true;
  g.add(pupil);

  // 5) ハイライト 2 点
  const hl1 = new THREE.Mesh(new THREE.CircleGeometry(eye.iris * 0.30, 16), flat('#ffffff'));
  hl1.position.set(-eye.iris * 0.38, h * 0.12 + eye.iris * 0.42, 0.0076);
  hl1.userData.noOutline = true;
  g.add(hl1);
  const hl2 = new THREE.Mesh(new THREE.CircleGeometry(eye.iris * 0.16, 12), flat('#ffffff'));
  hl2.position.set(eye.iris * 0.42, h * 0.12 - eye.iris * 0.40, 0.0076);
  hl2.userData.noOutline = true;
  g.add(hl2);

  // 6) 上まつ毛（厚み + 目尻の跳ね）
  const lash = new THREE.Mesh(shapeMesh(lashShape(w, h, 0.0016 * eye.lash), 0.005, 0.0009), flat(lashHex));
  lash.position.z = 0.0046;
  lash.userData.noOutline = true;
  g.add(lash);

  // 7) 下まつ毛
  const low = new THREE.Mesh(shapeMesh(lashShape(w * 0.92, h * 0.72, 0.0012), 0.004, 0.0007), flat(lashHex));
  low.scale.y = -1;
  low.position.set(0, h * 0.10, 0.0042);
  low.userData.noOutline = true;
  if (eye.lower > 0.45) g.add(low);

  // 8) まぶたの陰（上端）
  const crease = new THREE.Mesh(
    new THREE.TorusGeometry(w * 0.42, 0.0012, 4, 18, Math.PI * 0.9),
    flat('#d9b8a6'),
  );
  crease.position.set(0, h * 0.16, 0.0035);
  crease.rotation.z = Math.PI * 0.06;
  crease.userData.noOutline = true;
  g.add(crease);

  g.scale.set(side, 1, 1);
  return g;
}

/* ------------------------------------------------------------------ */
/* 頭部組み立て                                                        */
/* ------------------------------------------------------------------ */
export function buildHead(av) {
  const spec = FACE_SPEC[av.faceType] || FACE_SPEC.Face01;
  const eye = EYE_SPEC[av.eyeType] || EYE_SPEC.Round;
  const skinHex = (SKIN_HEX[av.skinTone] || SKIN_HEX.Tone02).base;
  const skin = cel(skinHex, { spec: 0.04, rim: 0xffd0b8, rimPow: 3.0 });
  const hair = HAIR_COLOR_HEX[av.hairColor] || HAIR_COLOR_HEX.Black;
  const lashHex = '#241c24';
  const irisHex = new THREE.Color(hair.base).lerp(new THREE.Color('#63c8ff'), 0.55).getHexString();

  const group = new THREE.Group();
  group.name = 'head';

  const rings = HEAD_PROFILE.map(([y, rx, rz, cz]) => {
    const t = Math.min(1, y / 0.105);
    const jaw = 1 + (spec.jaw - 1) * Math.pow(1 - t, 1.5) * 0.55;
    const cheek = 1 + (spec.cheek - 1) * Math.exp(-Math.pow((y - 0.072) / 0.032, 2));
    return {
      y: CHIN_Y + y * spec.chin,
      rx: rx * spec.w * jaw * cheek,
      rz: rz * spec.depth,
      cz,
    };
  });

  const skull = new THREE.Mesh(
    ringLathe(rings, 40, { e: 2.25, front: 0.93, back: 1.03 }),
    skin,
  );
  group.add(skull);

  // 鼻（ブリッジ → 小鼻）
  const noseRings = [
    { y: CHIN_Y + 0.052, rx: 0.006, rz: 0.006, cz: 0.065 },
    { y: CHIN_Y + 0.070, rx: 0.011, rz: 0.010, cz: 0.065 },
    { y: CHIN_Y + 0.086, rx: 0.013, rz: 0.011, cz: 0.063 },
    { y: CHIN_Y + 0.100, rx: 0.008, rz: 0.006, cz: 0.057 },
    { y: CHIN_Y + 0.108, rx: 0.003, rz: 0.003, cz: 0.053 },
  ].map((r) => ({ ...r, rx: r.rx * spec.nose, rz: r.rz * spec.nose }));
  const nose = new THREE.Mesh(ringLathe(noseRings, 16, { e: 2.4 }), skin);
  group.add(nose);

  // 耳
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), skin);
    ear.scale.set(0.009, 0.021, 0.013);
    ear.position.set(side * 0.076 * spec.w, CHIN_Y + 0.104, -0.006);
    ear.rotation.y = side * 0.30;
    group.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), cel('#c98d74', { spec: 0 }));
    inner.scale.set(0.0045, 0.012, 0.006);
    inner.position.set(side * 0.081 * spec.w, CHIN_Y + 0.103, -0.004);
    inner.userData.noOutline = true;
    group.add(inner);
  }

  // 目
  const eyeY = CHIN_Y + 0.108 * spec.chin;
  const eyeX = 0.0375 * spec.w * spec.eyeGap;
  for (const side of [-1, 1]) {
    const e = buildEye(side, eye, `#${irisHex}`, lashHex);
    e.position.set(side * eyeX, eyeY, 0.0672);
    e.rotation.y = side * 0.40;
    e.rotation.z = side * eye.tilt * 0.5;
    group.add(e);

    // 眉（髪色寄り）
    const browShape = new THREE.Shape();
    const bw = 0.046 * spec.brow;
    browShape.moveTo(-bw / 2, 0);
    browShape.quadraticCurveTo(0, 0.0075, bw / 2, -0.0015);
    browShape.quadraticCurveTo(0, 0.0035, -bw / 2, -0.0028);
    const brow = new THREE.Mesh(shapeMesh(browShape, 0.004, 0.0008), flat(hair.tip));
    brow.position.set(side * eyeX, eyeY + 0.029 * spec.brow, 0.0722);
    brow.rotation.y = side * 0.40;
    brow.rotation.z = side * (0.06 + eye.tilt * 0.4);
    brow.userData.noOutline = true;
    group.add(brow);
  }

  // 口
  const mw = 0.030;
  const mShape = new THREE.Shape();
  mShape.moveTo(-mw / 2, 0);
  mShape.quadraticCurveTo(0, spec.mouth * 0.016, mw / 2, 0);
  mShape.quadraticCurveTo(0, spec.mouth * 0.006 - 0.0042, -mw / 2, 0);
  const mouth = new THREE.Mesh(shapeMesh(mShape, 0.003, 0.0006), flat('#a8564e'));
  mouth.position.set(0, CHIN_Y + 0.047, 0.0615);
  mouth.userData.noOutline = true;
  group.add(mouth);

  // 頬の陰（任意・立体感）
  const blush = new THREE.Mesh(new THREE.CircleGeometry(0.014, 16), flat('#f0a89a'));
  blush.material = new THREE.MeshBasicMaterial({ color: 0xf0a89a, transparent: true, opacity: 0.20 });
  blush.position.set(-0.052, CHIN_Y + 0.070, 0.0570);
  blush.rotation.y = -0.5;
  blush.userData.noOutline = true;
  group.add(blush);
  const blush2 = blush.clone();
  blush2.position.x = 0.052;
  blush2.rotation.y = 0.5;
  group.add(blush2);

  return { group, spec, eye, skinHex, hairHex: hair };
}

export { CHIN_Y };
