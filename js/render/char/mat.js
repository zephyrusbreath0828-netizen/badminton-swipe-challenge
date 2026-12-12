/**
 * アニメ調セルシェーディング素材（v1.5.0）
 * ------------------------------------------------------------------
 *  - 3 バンドのセルシェーディング（影色は青紫寄り、境界は硬め）
 *  - リムライト + アニメ調スペキュラ
 *  - 髪は「根元 → 毛先」グラデーション（aTip 属性）
 *  - 輪郭線は法線方向へ押し出す反転ハル（画面内で一定幅）
 */
import * as THREE from '../../vendor/three.module.js';

const KEY_DIR = new THREE.Vector3(-0.48, 0.80, 0.62).normalize();

const VERT = /* glsl */`
  varying vec3 vN;
  varying vec3 vV;
  #ifdef USE_TIP
  attribute float aTip;
  varying float vTip;
  #endif
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec4 mv = viewMatrix * wp;
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    #ifdef USE_TIP
    vTip = aTip;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uBase;
  uniform vec3 uShade;
  uniform vec3 uHi;
  uniform vec3 uRim;
  uniform vec3 uKey;
  uniform float uSpec;
  uniform float uRimPow;
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vV;
  #ifdef USE_TIP
  varying float vTip;
  #endif
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    vec3 L = normalize((viewMatrix * vec4(uKey, 0.0)).xyz);

    float ndl = dot(N, L) * 0.5 + 0.5;
    float b1 = smoothstep(0.45, 0.50, ndl);
    float b2 = smoothstep(0.62, 0.67, ndl);
    float b3 = smoothstep(0.84, 0.89, ndl);

    vec3 base = uBase;
    #ifdef USE_TIP
    base = mix(uBase, uHi, smoothstep(0.35, 1.0, vTip) * 0.65);
    #endif

    vec3 col = mix(uShade, base * 0.90, b1);
    col = mix(col, base, b2);
    col = mix(col, base * 1.08, b3 * 0.6);

    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPow);
    col += uRim * rim * 0.55;

    vec3 H = normalize(L + V);
    float sp = pow(max(dot(N, H), 0.0), 42.0);
    col += vec3(1.0) * smoothstep(0.30, 0.46, sp) * uSpec;

    col = pow(max(col, vec3(0.0)), vec3(0.4545));
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const CACHE = new Map();
const HAIR_CACHE = new Map();

function shadeOf(base) {
  const c = base.clone().multiplyScalar(0.58);
  c.lerp(new THREE.Color(0x46527a), 0.30);
  return c;
}

export function cel(hex, opts = {}) {
  const key = `${hex}|${opts.rim || ''}|${opts.spec ?? 0.06}|${opts.rimPow ?? 2.6}|${opts.shade || ''}`;
  if (CACHE.has(key)) return CACHE.get(key);
  const base = new THREE.Color(hex);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: base },
      uShade: { value: opts.shade ? new THREE.Color(opts.shade) : shadeOf(base) },
      uHi: { value: new THREE.Color(0xffffff) },
      uRim: { value: new THREE.Color(opts.rim || 0x8fd8ff) },
      uKey: { value: KEY_DIR },
      uSpec: { value: opts.spec ?? 0.06 },
      uRimPow: { value: opts.rimPow ?? 2.6 },
      uOpacity: { value: opts.opacity ?? 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: (opts.opacity ?? 1) < 1,
    side: THREE.DoubleSide,
  });
  CACHE.set(key, mat);
  return mat;
}

/** 髪（根元 → ハイライト → 毛先の 3 トーン） */
export function hairCel(baseHex, hiHex, tipHex) {
  const key = `${baseHex}|${hiHex}|${tipHex}`;
  if (HAIR_CACHE.has(key)) return HAIR_CACHE.get(key);
  const base = new THREE.Color(baseHex);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: base },
      uShade: { value: shadeOf(base) },
      uHi: { value: new THREE.Color(hiHex) },
      uTip: { value: new THREE.Color(tipHex) },
      uRim: { value: new THREE.Color(0xbfe6ff) },
      uKey: { value: KEY_DIR },
      uSpec: { value: 0.22 },
      uRimPow: { value: 1.9 },
      uOpacity: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG.replace('base = mix(uBase, uHi, smoothstep(0.35, 1.0, vTip) * 0.65);',
      'base = mix(uBase, uHi, smoothstep(0.30, 0.95, vTip) * 0.85);\n    base = mix(base, uTip, smoothstep(0.72, 1.0, vTip));'),
    defines: { USE_TIP: '' },
    side: THREE.DoubleSide,
  });
  HAIR_CACHE.set(key, mat);
  return mat;
}

/** 目・ハイライト用の無光沢マテリアル */
const FLAT = new Map();
export function flat(hex, map = null) {
  const key = map ? `map:${map.uuid}` : hex;
  if (!map && FLAT.has(key)) return FLAT.get(key);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), map, transparent: false });
  if (!map) FLAT.set(key, m);
  return m;
}

/* ------------------------------------------------------------------ */
/* 輪郭線                                                              */
/* ------------------------------------------------------------------ */
const OUT_VERT = /* glsl */`
  uniform float uWidth;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    float d = max(-mv.z, 0.2);
    mv.xyz += n * uWidth * clamp(d * 0.25, 0.5, 2.2);
    gl_Position = projectionMatrix * mv;
  }
`;
const OUT_FRAG = /* glsl */`
  uniform vec3 uColor;
  void main() { gl_FragColor = vec4(uColor, 1.0); }
`;

const OUTLINE_MATS = new Map();
export function outlineMat(width = 0.0035, color = 0x1b2230) {
  const key = `${width}|${color}`;
  if (OUTLINE_MATS.has(key)) return OUTLINE_MATS.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: { uWidth: { value: width }, uColor: { value: new THREE.Color(color) } },
    vertexShader: OUT_VERT,
    fragmentShader: OUT_FRAG,
    side: THREE.BackSide,
  });
  OUTLINE_MATS.set(key, m);
  return m;
}

/** メッシュ群に輪郭線を付ける（transparent と髪の極小パーツは除外） */
export function attachOutlines(root, width = 0.0034) {
  const mat = outlineMat(width);
  const targets = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noOutline) return;
    if (o.material && o.material.transparent) return;
    if (o.material && o.material.side === THREE.BackSide) return;
    targets.push(o);
  });
  for (const o of targets) {
    const clone = new THREE.Mesh(o.geometry, mat);
    clone.userData.noOutline = true;
    clone.renderOrder = -1;
    o.add(clone);
  }
}
