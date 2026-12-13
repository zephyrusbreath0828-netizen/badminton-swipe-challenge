/**
 * 体形パラメータ（v1.6.1）
 * ------------------------------------------------------------------
 * 添付 GLB は Morph Target もボーン（スキン）も持たない静的メッシュ。
 * そのため「モーフで変形」は原理的に不可能で、以下の 2 方式のみ実装する。
 *
 *   1) 身長        … モデル全体の一様スケール（仕様で暫定対応として許可）
 *   2) 肩幅/胸囲/ウエスト/ヒップ … 頂点座標の帯域ワープ
 *      高さ方向のガウス窓 × 体幹半径マスクで、該当部位の断面だけを
 *      独立に拡縮する（全体スケールではない）。
 *
 * 筋肉量 / 腕の長さ / 脚の長さ は関節を伴う変形でボーンが必要なため
 * 「モデル側の対応が必要」として UI で明示する（ダミーのスライダーは作らない）。
 */

export const SHAPE_KEY = 'bsc.modelShape.v1';

/** スライダー定義（% は基準形状からの増減率） */
export const SHAPE_FIELDS = [
  { id: 'height', label: '身長', unit: 'cm', min: 150, max: 200, step: 1, def: 178, supported: true, method: 'uniform-scale' },
  { id: 'shoulder', label: '肩幅', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: true, method: 'band-x' },
  { id: 'chest', label: '胸囲', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: true, method: 'band-xz' },
  { id: 'waist', label: 'ウエスト', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: true, method: 'band-xz' },
  { id: 'hips', label: 'ヒップ', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: true, method: 'band-xz' },
  {
    id: 'muscle', label: '筋肉量', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: false,
    reason: 'GLB にボーン／Morph Target が無く、部位別の筋ボリューム制御ができないため',
  },
  {
    id: 'armLength', label: '腕の長さ', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: false,
    reason: '肩・肘・手首の関節変形が必要で、スキン（ボーン）が無いモデルでは破綻するため',
  },
  {
    id: 'legLength', label: '脚の長さ', unit: '%', min: -12, max: 12, step: 1, def: 0, supported: false,
    reason: '股関節・膝・足首の関節変形が必要で、スキン（ボーン）が無いモデルでは破綻するため',
  },
];

/**
 * 帯域の基準位置（体格の解剖学的な高さ / 身長比）。
 * 添付 GLB を断面計測して求めた肩・胸・腰・股関節の高さに合わせている。
 */
export const SHAPE_BANDS = {
  shoulder: { at: 0.79, sigma: 0.045 }, // 肩峰 141cm / 178cm
  chest: { at: 0.70, sigma: 0.050 },    // 胸囲 125cm
  waist: { at: 0.60, sigma: 0.048 },    // ウエスト 107cm
  hips: { at: 0.53, sigma: 0.050 },     // ヒップ 94cm
};

/** 体幹の半径マスク（m）: これより内側は完全に、外側は腕として除外 */
/** スライダー % を帯域ワープの実効倍率へ変換する係数（UI には実測 cm を表示） */
const WARP_GAIN = 2.4;

const RADIUS_FULL = 0.21;
const RADIUS_ZERO = 0.30;

export function defaultShape() {
  const out = {};
  SHAPE_FIELDS.forEach((f) => { out[f.id] = f.def; });
  return out;
}

export function clampField(field, value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return field.def;
  return Math.max(field.min, Math.min(field.max, Math.round(v)));
}

export function normalizeShape(raw) {
  const base = defaultShape();
  if (!raw || typeof raw !== 'object') return base;
  SHAPE_FIELDS.forEach((f) => { base[f.id] = clampField(f, raw[f.id]); });
  return base;
}

export function loadShape(storage) {
  try {
    const src = storage && typeof storage.getItem === 'function' ? storage : globalThis.localStorage;
    const raw = src ? src.getItem(SHAPE_KEY) : null;
    if (!raw) return defaultShape();
    return normalizeShape(JSON.parse(raw));
  } catch (e) {
    return defaultShape();
  }
}

export function saveShape(shape, storage) {
  const clean = normalizeShape(shape);
  try {
    const dst = storage && typeof storage.setItem === 'function' ? storage : globalThis.localStorage;
    if (dst) dst.setItem(SHAPE_KEY, JSON.stringify(clean));
  } catch (e) { /* 容量超過などは無視（表示は継続） */ }
  return clean;
}

/* ------------------------------------------------------------------ */
/* 幾何計測                                                             */
/* ------------------------------------------------------------------ */
export function measureHeightCm(geometry) {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  return (bb.max.y - bb.min.y) * 100;
}

/** 指定高さ±half の帯の幅（X）と奥行（Z）を cm で返す（実測） */
export function measureBand(geometry, yCm, halfCm) {
  const pos = geometry.attributes.position;
  const y = yCm / 100;
  const half = halfCm / 100;
  let xmin = Infinity; let xmax = -Infinity; let zmin = Infinity; let zmax = -Infinity; let n = 0;
  // 体幹リング（腕を除いた胴の実測値）
  let txmin = Infinity; let txmax = -Infinity; let rsum = 0; let rn = 0;
  let coreSum = 0; let coreN = 0;
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    if (vy < y - half || vy > y + half) continue;
    const vx = pos.getX(i); const vz = pos.getZ(i);
    if (vx < xmin) xmin = vx;
    if (vx > xmax) xmax = vx;
    if (vz < zmin) zmin = vz;
    if (vz > zmax) zmax = vz;
    n += 1;
    const r = Math.hypot(vx, vz);
    if (r < 0.24) {
      if (vx < txmin) txmin = vx;
      if (vx > txmax) txmax = vx;
      rsum += r; rn += 1;
    }
    if (r < 0.22) { coreSum += r; coreN += 1; }
  }
  if (!n) return { widthCm: 0, depthCm: 0, torsoWidthCm: 0, meanRadiusCm: 0, girthCm: 0, coreGirthCm: 0, count: 0 };
  return {
    widthCm: (xmax - xmin) * 100,
    depthCm: (zmax - zmin) * 100,
    torsoWidthCm: rn ? (txmax - txmin) * 100 : 0,
    meanRadiusCm: rn ? (rsum / rn) * 100 : 0,
    girthCm: rn ? 2 * Math.PI * (rsum / rn) * 100 : 0,
    coreGirthCm: coreN ? 2 * Math.PI * (coreSum / coreN) * 100 : 0,
    count: n,
  };
}

function gauss(d, sigma) {
  return Math.exp(-0.5 * (d / sigma) * (d / sigma));
}

/**
 * 基準座標 base から shape を適用した座標を geometry に書き戻す。
 * base は mount 時に取得した無変形の座標（Float32Array）。
 */
export function applyShapeToGeometry(geometry, base, shape, baseHeightCm, heightCm) {
  const clean = normalizeShape(shape);
  const pos = geometry.attributes.position;
  const h = (heightCm || clean.height) / 100 / (baseHeightCm / 100); // 身長比（帯の位置は基準寸法で計算）

  const amp = {
    shoulder: clean.shoulder / 100,
    chest: clean.chest / 100,
    waist: clean.waist / 100,
    hips: clean.hips / 100,
  };
  const baseH = baseHeightCm / 100;

  for (let i = 0; i < pos.count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const bz = base[i * 3 + 2];

    const yr = by / baseH; // 0..1
    const radius = Math.hypot(bx, bz);
    // 体幹マスク: 内側 1 → 外側 0（腕・手を巻き込まない）
    const mask = 1 - smoothstep(RADIUS_FULL, RADIUS_ZERO, radius);

    // 肩幅: X のみ（腕も一緒に外へ広がる＝肩幅として自然）
    const wSh = amp.shoulder ? gauss((yr - SHAPE_BANDS.shoulder.at) / 1, SHAPE_BANDS.shoulder.sigma / 1) : 0;
    const sx = 1 + amp.shoulder * wSh * WARP_GAIN;

    // 胸囲 / ウエスト / ヒップ: XZ の放射スケール（体幹のみ）
    let sz = 1;
    ['chest', 'waist', 'hips'].forEach((key) => {
      if (!amp[key]) return;
      const band = SHAPE_BANDS[key];
      const w = gauss(yr - band.at, band.sigma) * mask;
      sz += amp[key] * w * WARP_GAIN;
    });

    // 身長スケール（高さ方向のみ・帯位置は基準寸法で評価済み）
    pos.setXYZ(i, bx * sx, by * h, bz * sz);
  }
  pos.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.computeVertexNormals();
  return geometry;
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** UI 表示用の要約 */
export function describeShapeSupport() {
  return SHAPE_FIELDS.map((f) => ({
    id: f.id,
    label: f.label,
    supported: f.supported,
    method: f.method || null,
    reason: f.reason || null,
  }));
}
