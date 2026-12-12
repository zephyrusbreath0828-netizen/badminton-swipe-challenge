/**
 * 身体・ユニフォーム・シューズ・ラケット（v1.5.0）
 * ------------------------------------------------------------------
 * カプセルの寄せ集めではなく、断面リングの積層で
 * 「三角筋 → 上腕二頭筋 → 肘 → 前腕 → 手」までシルエットを作る。
 * 7.5 頭身 / 肩幅・胸厚・脚長は体格パラメータで変化。
 */
import * as THREE from '../../vendor/three.module.js';
import { ringLathe, taperedTube } from './geo.js';
import { cel, flat } from './mat.js';
import { SKIN_HEX } from '../../core/avatar.js';

function tone(hex, k) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}
function mixHex(a, b, t) {
  const c = new THREE.Color(a).lerp(new THREE.Color(b), t);
  return `#${c.getHexString()}`;
}
function mesh(parent, geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.userData.noOutline = false;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
export function buildBody(av, rig, dims) {
  const w = dims.shoulder;
  const wa = dims.waist;
  const dp = dims.depth;
  const skinHex = (SKIN_HEX[av.skinTone] || SKIN_HEX.Tone02).base;
  const skin = cel(skinHex, { spec: 0.05, rim: 0xffcbb0, rimPow: 3.1 });
  const u = av.uniform;
  const topMat = cel(u.topColor, { spec: 0.07 });
  const topDark = cel(tone(u.topColor, 0.72), { spec: 0.05 });
  const botMat = cel(u.bottomColor, { spec: 0.07 });
  const botDark = cel(tone(u.bottomColor, 0.72), { spec: 0.05 });
  const white = cel('#f4f7fc', { spec: 0.10 });
  const accent = cel(mixHex(u.topColor, '#ffffff', 0.55), { spec: 0.08 });
  const shoeMat = cel(u.shoeColor, { spec: 0.12 });
  const shoeAccent = cel(mixHex(u.shoeColor, u.topColor, 0.75), { spec: 0.08 });
  const soleMat = cel(tone(u.shoeColor, 0.85), { spec: 0.02 });
  const sockMat = cel('#f7f9fd', { spec: 0.05 });

  const topIdx = Number(String(u.top).replace(/\D/g, '') || 1);
  const botIdx = Number(String(u.bottom).replace(/\D/g, '') || 1);
  const shoeIdx = Number(String(u.shoes).replace(/\D/g, '') || 1);
  const sleeveLen = [0.070, 0.090, 0.120, 0.150, 0.055, 0.100, 0.135, 0.165, 0.080, 0.110][(topIdx - 1) % 10];
  const collarType = topIdx % 3;              // 0 crew / 1 V / 2 polo
  const stripe = topIdx % 2 === 0;
  const shortsLen = [0.19, 0.20, 0.17, 0.21, 0.18, 0.22, 0.16, 0.20, 0.19, 0.21][(botIdx - 1) % 10];
  const shortsStripe = botIdx % 2 === 0;
  const highTop = shoeIdx % 3 === 2;

  /* ---- 首 ---- */
  const neckRings = [
    { y: -0.02, rx: 0.049, rz: 0.046 },
    { y: 0.03, rx: 0.046, rz: 0.044 },
    { y: 0.075, rx: 0.043, rz: 0.042 },
  ];
  mesh(rig.neck, ringLathe(neckRings, 20, { e: 2.2 }), skin);

  /* ---- 胴（腹部 / 胸部の 2 パーツで胸の回転に追従） ---- */
  const abdRings = [
    { y: -0.075, rx: 0.118 * wa, rz: 0.090 * dp },
    { y: -0.020, rx: 0.110 * wa, rz: 0.086 * dp },
    { y: 0.035, rx: 0.104 * wa, rz: 0.085 * dp },
    { y: 0.095, rx: 0.110 * wa, rz: 0.087 * dp },
    { y: 0.155, rx: 0.122 * wa, rz: 0.092 * dp },
    { y: 0.200, rx: 0.130 * wa, rz: 0.094 * dp },
  ];
  mesh(rig.spine, ringLathe(abdRings, 34, { e: 2.5, front: 0.96 }), topMat);

  const torsoW = 0.55 * wa + 0.45 * w;
  const chestRings = [
    { y: -0.060, rx: 0.118 * torsoW, rz: 0.088 * dp },
    { y: -0.010, rx: 0.130 * torsoW, rz: 0.094 * dp },
    { y: 0.040, rx: 0.144 * torsoW, rz: 0.100 * dp },
    { y: 0.095, rx: 0.154 * torsoW, rz: 0.104 * dp },
    { y: 0.145, rx: 0.159 * torsoW, rz: 0.104 * dp },
    { y: 0.195, rx: 0.152 * torsoW, rz: 0.098 * dp },
    { y: 0.235, rx: 0.132 * torsoW, rz: 0.092 * dp },
    { y: 0.268, rx: 0.103 * torsoW, rz: 0.086 * dp },
    { y: 0.290, rx: 0.072 * torsoW, rz: 0.074 * dp },
  ];
  mesh(rig.chest, ringLathe(chestRings, 36, { e: 2.5, front: 0.97 }), topMat);

  // 襟
  if (collarType === 0) {
    const collar = mesh(rig.chest, new THREE.TorusGeometry(0.062 * torsoW, 0.010, 6, 22), accent);
    collar.position.y = 0.288;
    collar.rotation.x = Math.PI / 2;
  } else if (collarType === 1) {
    const v = mesh(rig.chest, new THREE.TorusGeometry(0.063 * torsoW, 0.009, 6, 22, Math.PI * 1.15), accent);
    v.position.y = 0.284;
    v.rotation.set(Math.PI / 2, 0, -0.2);
  } else {
    const collar = mesh(rig.chest, new THREE.TorusGeometry(0.060 * torsoW, 0.009, 6, 20), accent);
    collar.position.y = 0.288;
    collar.rotation.x = Math.PI / 2;
    const flap = mesh(rig.chest, new THREE.BoxGeometry(0.030, 0.034, 0.010), accent);
    flap.position.set(0.036, 0.276, 0.062 * dp);
    flap.rotation.z = -0.35;
    const flap2 = flap.clone();
    flap2.position.x = -0.036;
    flap2.rotation.z = 0.35;
    rig.chest.add(flap2);
  }
  if (stripe) {
    for (const s of [-1, 1]) {
      const line = mesh(rig.chest, new THREE.BoxGeometry(0.012, 0.230, 0.014), accent);
      line.position.set(s * 0.128 * torsoW, 0.115, 0.070 * dp);
      line.rotation.z = s * 0.06;
    }
  }

  /* ---- 肩・腕 ---- */
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'L' : 'R';
    const sh = rig[`sh${key}`];
    const el = rig[`el${key}`];
    const hand = rig[`hand${key}`];

    // 袖（肩グループに追従）
    const sleeveRings = [
      { y: 0.040, rx: 0.064, rz: 0.062 },
      { y: 0.000, rx: 0.070, rz: 0.067 },
      { y: -sleeveLen * 0.55, rx: 0.064, rz: 0.061 },
      { y: -sleeveLen, rx: 0.058, rz: 0.056 },
    ];
    mesh(sh, ringLathe(sleeveRings, 22, { e: 2.3 }), topMat);
    const cuff = mesh(sh, new THREE.TorusGeometry(0.058, 0.007, 5, 18), accent);
    cuff.position.y = -sleeveLen;
    cuff.rotation.x = Math.PI / 2;

    // 上腕
    const upperRings = [
      { y: 0.045, rx: 0.059, rz: 0.057 },
      { y: 0.010, rx: 0.061, rz: 0.058 },
      { y: -0.055, rx: 0.058, rz: 0.055 },
      { y: -0.115, rx: 0.054, rz: 0.051 },
      { y: -0.190, rx: 0.046, rz: 0.044 },
      { y: -0.255, rx: 0.041, rz: 0.039 },
      { y: -0.300, rx: 0.038, rz: 0.037 },
    ];
    mesh(sh, ringLathe(upperRings, 20, { e: 2.2 }), skin);

    // 前腕
    const foreRings = [
      { y: 0.020, rx: 0.040, rz: 0.038 },
      { y: -0.050, rx: 0.046, rz: 0.043 },
      { y: -0.115, rx: 0.041, rz: 0.038 },
      { y: -0.190, rx: 0.033, rz: 0.031 },
      { y: -0.255, rx: 0.026, rz: 0.025 },
      { y: -0.272, rx: 0.024, rz: 0.023 },
    ];
    mesh(el, ringLathe(foreRings, 18, { e: 2.2 }), skin);

    // 手のひら
    const palmRings = [
      { y: 0.005, rx: 0.026, rz: 0.017 },
      { y: -0.020, rx: 0.029, rz: 0.016 },
      { y: -0.052, rx: 0.030, rz: 0.015 },
      { y: -0.072, rx: 0.027, rz: 0.014 },
    ];
    const palm = mesh(hand, ringLathe(palmRings, 16, { e: 2.6, front: 0.85 }), skin);
    palm.userData.noOutline = true;

    // 指（4 本 + 親指）
    for (let f = 0; f < 4; f++) {
      const x = (f - 1.5) * 0.0145;
      const len = [0.042, 0.048, 0.046, 0.038][f];
      const p0 = new THREE.Vector3(x, -0.066, 0.002);
      const p1 = new THREE.Vector3(x * 1.05, -0.066 - len * 0.45, 0.006);
      const p2 = new THREE.Vector3(x * 1.08, -0.066 - len * 0.85, 0.014);
      const finger = mesh(hand, taperedTube([p0, p1, p2], (t) => 0.0072 * (1 - t * 0.35), { ts: 5, rs: 5 }), skin);
      finger.userData.noOutline = true;
    }
    const thumb = mesh(hand, taperedTube([
      new THREE.Vector3(-side * 0.022, -0.030, 0.008),
      new THREE.Vector3(-side * 0.034, -0.050, 0.014),
      new THREE.Vector3(-side * 0.030, -0.066, 0.020),
    ], (t) => 0.0085 * (1 - t * 0.3), { ts: 5, rs: 5 }), skin);
    thumb.userData.noOutline = true;
  }

  /* ---- パンツ ---- */
  const shortsRings = [
    { y: 0.125, rx: 0.126 * wa, rz: 0.097 * dp },
    { y: 0.070, rx: 0.134 * wa, rz: 0.101 * dp },
    { y: 0.010, rx: 0.141 * wa, rz: 0.104 * dp },
    { y: -0.050, rx: 0.145 * wa, rz: 0.107 * dp },
    { y: -0.095, rx: 0.146 * wa, rz: 0.108 * dp },
  ];
  mesh(rig.hips, ringLathe(shortsRings, 30, { e: 2.5 }), botMat);
  const band = mesh(rig.hips, ringLathe([
    { y: 0.100, rx: 0.130 * wa, rz: 0.100 * dp },
    { y: 0.130, rx: 0.132 * wa, rz: 0.101 * dp },
  ], 28, { e: 2.5 }), botDark);
  band.userData.noOutline = true;

  for (const side of [-1, 1]) {
    const key = side < 0 ? 'L' : 'R';
    const hip = rig[`hip${key}`];
    const legRings = [
      { y: 0.030, rx: 0.080 * dims.leg, rz: 0.078 * dims.leg, cx: side * 0.004 },
      { y: -0.035, rx: 0.083 * dims.leg, rz: 0.080 * dims.leg, cx: side * 0.006 },
      { y: -shortsLen * 0.5, rx: 0.081 * dims.leg, rz: 0.078 * dims.leg, cx: side * 0.008 },
      { y: -shortsLen, rx: 0.077 * dims.leg, rz: 0.075 * dims.leg, cx: side * 0.009 },
    ];
    mesh(hip, ringLathe(legRings, 22, { e: 2.4 }), botMat);
    if (shortsStripe) {
      const st = mesh(hip, new THREE.BoxGeometry(0.010, shortsLen * 0.85, 0.012), accent);
      st.position.set(side * (0.075 * dims.leg), -shortsLen * 0.5, 0.004);
      st.rotation.z = side * 0.03;
    }

    // 太もも（大腿四頭筋の膨らみ）
    const thighRings = [
      { y: 0.020, rx: 0.083 * dims.leg, rz: 0.080 * dims.leg },
      { y: -0.060, rx: 0.085 * dims.leg, rz: 0.082 * dims.leg },
      { y: -0.140, rx: 0.080 * dims.leg, rz: 0.078 * dims.leg },
      { y: -0.230, rx: 0.071 * dims.leg, rz: 0.070 * dims.leg },
      { y: -0.320, rx: 0.062 * dims.leg, rz: 0.061 * dims.leg },
      { y: -0.395, rx: 0.055 * dims.leg, rz: 0.055 * dims.leg },
      { y: -0.420, rx: 0.052 * dims.leg, rz: 0.053 * dims.leg },
    ];
    mesh(hip, ringLathe(thighRings, 20, { e: 2.2 }), skin);

    // すね（腓腹筋）
    const shinRings = [
      { y: 0.015, rx: 0.052 * dims.leg, rz: 0.053 * dims.leg },
      { y: -0.045, rx: 0.056 * dims.leg, rz: 0.058 * dims.leg },
      { y: -0.105, rx: 0.053 * dims.leg, rz: 0.055 * dims.leg },
      { y: -0.180, rx: 0.043 * dims.leg, rz: 0.044 * dims.leg },
      { y: -0.265, rx: 0.034 * dims.leg, rz: 0.035 * dims.leg },
      { y: -0.340, rx: 0.029 * dims.leg, rz: 0.030 * dims.leg },
      { y: -0.375, rx: 0.027 * dims.leg, rz: 0.028 * dims.leg },
    ];
    mesh(rig[`knee${key}`], ringLathe(shinRings, 18, { e: 2.2 }), skin);

    // ソックス
    const sockTop = highTop ? -0.14 : -0.235;
    const sock = ringLathe([
      { y: sockTop, rx: 0.041 * dims.leg, rz: 0.042 * dims.leg },
      { y: -0.300, rx: 0.036 * dims.leg, rz: 0.037 * dims.leg },
      { y: -0.375, rx: 0.031 * dims.leg, rz: 0.032 * dims.leg },
    ], 18, { e: 2.2 });
    mesh(rig[`knee${key}`], sock, sockMat);
    const sockLine = mesh(rig[`knee${key}`], new THREE.TorusGeometry(0.040 * dims.leg, 0.005, 4, 16), shoeAccent);
    sockLine.position.y = sockTop;
    sockLine.rotation.x = Math.PI / 2;

    // シューズ
    buildShoe(rig[`ankle${key}`], shoeMat, soleMat, shoeAccent, white, shoeIdx, side);
  }

  /* ---- ラケット ---- */
  const handKey = av.handedness === 'left' ? 'L' : 'R';
  const racket = buildRacket(av.racket, u);
  racket.position.set(0, -0.055, 0.010);
  racket.rotation.set(0.55, 0.0, handKey === 'R' ? -0.28 : 0.28);
  rig[`hand${handKey}`].add(racket);
  rig.racket = racket;

  return { skin, topMat, botMat };
}

/* ------------------------------------------------------------------ */
function buildShoe(parent, shoeMat, soleMat, accent, white, idx, side) {
  const g = new THREE.Group();
  const long = idx % 2 === 0 ? 1.05 : 1.0;
  const sole = new THREE.Mesh(ringLathe([
    { y: -0.085, rx: 0.041, rz: 0.118 * long, cz: 0.030 },
    { y: -0.060, rx: 0.046, rz: 0.126 * long, cz: 0.032 },
    { y: -0.040, rx: 0.047, rz: 0.124 * long, cz: 0.030 },
  ], 22, { e: 2.6, front: 1.0 }), soleMat);
  g.add(sole);

  const upper = new THREE.Mesh(ringLathe([
    { y: -0.042, rx: 0.046, rz: 0.122 * long, cz: 0.030 },
    { y: -0.015, rx: 0.045, rz: 0.116 * long, cz: 0.028 },
    { y: 0.008, rx: 0.041, rz: 0.100 * long, cz: 0.022 },
    { y: 0.028, rx: 0.036, rz: 0.078, cz: 0.012 },
    { y: 0.042, rx: 0.034, rz: 0.058, cz: 0.004 },
  ], 20, { e: 2.5 }), shoeMat);
  g.add(upper);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 5, 16), accent);
  collar.position.set(0, 0.044, 0.002);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);

  const toe = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), accent);
  toe.scale.set(0.036, 0.012, 0.030);
  toe.position.set(0, -0.030, 0.140 * long);
  g.add(toe);

  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.004, 0.006), white);
    lace.position.set(0, 0.016 + i * 0.012, 0.048 + i * 0.014);
    lace.userData.noOutline = true;
    g.add(lace);
  }
  parent.add(g);
  return g;
}

/* ------------------------------------------------------------------ */
function buildRacket(type, uniform) {
  const g = new THREE.Group();
  const spec = {
    Beginner: { head: 0.098, shaft: 0.30, color: '#4fc3f7', grip: '#20304a' },
    Control: { head: 0.094, shaft: 0.30, color: '#7c5cff', grip: '#1b2333' },
    Attack: { head: 0.090, shaft: 0.31, color: '#ff5c8a', grip: '#2a1420' },
    Speed: { head: 0.092, shaft: 0.29, color: '#20c997', grip: '#14261f' },
    Professional: { head: 0.096, shaft: 0.31, color: '#ffd23f', grip: '#2b2410' },
  }[type] || { head: 0.094, shaft: 0.30, color: '#7c5cff', grip: '#1b2333' };

  const frameMat = cel(spec.color, { spec: 0.16 });
  const gripMat = cel(spec.grip, { spec: 0.05 });
  const stringMat = flat('#eef3fb');

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.115, 12), gripMat);
  grip.position.y = 0.058;
  g.add(grip);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, spec.shaft, 10), frameMat);
  shaft.position.y = 0.115 + spec.shaft / 2;
  g.add(shaft);

  const frame = new THREE.Mesh(new THREE.TorusGeometry(spec.head, 0.0075, 6, 26), frameMat);
  frame.scale.set(0.74, 1.0, 1.0);
  frame.position.y = 0.115 + spec.shaft + spec.head * 0.86;
  g.add(frame);

  const strings = new THREE.Group();
  for (let i = -2; i <= 2; i++) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.0016, spec.head * 1.5, 0.0016), stringMat);
    v.position.set(i * spec.head * 0.26, frame.position.y, 0);
    strings.add(v);
  }
  for (let i = -3; i <= 3; i++) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(spec.head * 1.1, 0.0016, 0.0016), stringMat);
    h.position.set(0, frame.position.y + i * spec.head * 0.22, 0);
    strings.add(h);
  }
  strings.traverse((o) => { o.userData.noOutline = true; });
  g.add(strings);

  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
