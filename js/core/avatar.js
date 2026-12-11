/**
 * アバター設定（v1.4.0）
 * ------------------------------------------------------------------
 * DOM / Three.js 非依存の純粋ロジック。localStorage の profile と一緒に保存される。
 *
 *   playerName  1..12 文字
 *   faceType    Face01..Face10
 *   eyeType     Round / Sharp / Sporty / Gentle / Energetic / Cool / Focused / Calm / Bold / Classic
 *   hairStyle   Short01..Simple01（15種）
 *   hairColor   Black / Brown / Dark Brown / Blonde / Silver / White / Blue / Green / Red / Purple
 *   skinTone    Tone01..Tone05
 *   height      160..200 cm（1cm 単位）
 *   bodyType    Slim / Normal / Power / Athletic
 *   uniform     { top, bottom, shoes, topColor, bottomColor, shoeColor }
 *   racket      Beginner / Control / Attack / Speed / Professional
 *   handedness  right / left（settings.handedness と同期）
 */

export const FACE_TYPES = [
  'Face01', 'Face02', 'Face03', 'Face04', 'Face05',
  'Face06', 'Face07', 'Face08', 'Face09', 'Face10',
];

export const EYE_TYPES = [
  'Round', 'Sharp', 'Sporty', 'Gentle', 'Energetic',
  'Cool', 'Focused', 'Calm', 'Bold', 'Classic',
];

export const HAIR_STYLES = [
  'Short01', 'Short02',
  'Medium01', 'Medium02',
  'Long01', 'Long02',
  'Ponytail01', 'Ponytail02',
  'Sporty01', 'Sporty02',
  'Layer01', 'Layer02',
  'Wave01', 'Wave02',
  'Simple01',
];

export const HAIR_COLORS = [
  'Black', 'Brown', 'Dark Brown', 'Blonde', 'Silver',
  'White', 'Blue', 'Green', 'Red', 'Purple',
];

export const SKIN_TONES = ['Tone01', 'Tone02', 'Tone03', 'Tone04', 'Tone05'];

export const BODY_TYPES = ['Slim', 'Normal', 'Power', 'Athletic'];

export const UNIFORM_TOPS = ['Top01', 'Top02', 'Top03', 'Top04', 'Top05', 'Top06', 'Top07', 'Top08', 'Top09', 'Top10'];
export const UNIFORM_BOTTOMS = ['Bottom01', 'Bottom02', 'Bottom03', 'Bottom04', 'Bottom05', 'Bottom06', 'Bottom07', 'Bottom08', 'Bottom09', 'Bottom10'];
export const UNIFORM_SHOES = ['Shoe01', 'Shoe02', 'Shoe03', 'Shoe04', 'Shoe05', 'Shoe06', 'Shoe07', 'Shoe08', 'Shoe09', 'Shoe10'];

export const RACKETS = ['Beginner', 'Control', 'Attack', 'Speed', 'Professional'];

/** 髪色パレット（base=根本 / hi=ハイライト / tip=毛先） */
export const HAIR_COLOR_HEX = {
  Black: { base: '#23242e', hi: '#3c3e55', tip: '#4b4d68' },
  Brown: { base: '#6b4630', hi: '#8d6042', tip: '#a87855' },
  'Dark Brown': { base: '#3f2a20', hi: '#583b2c', tip: '#6c4a37' },
  Blonde: { base: '#e3bd63', hi: '#f5da93', tip: '#fbeab8' },
  Silver: { base: '#b8c2cf', hi: '#d8e0ea', tip: '#eef3f8' },
  White: { base: '#eef1f6', hi: '#ffffff', tip: '#ffffff' },
  Blue: { base: '#3f6bd8', hi: '#6f95f0', tip: '#9dbaff' },
  Green: { base: '#3d9b6a', hi: '#63c58d', tip: '#93e0b2' },
  Red: { base: '#c8452f', hi: '#e8735c', tip: '#f79b86' },
  Purple: { base: '#7a55c8', hi: '#a284e6', tip: '#c4b0f7' },
};

/** 肌色 5 段階 */
export const SKIN_HEX = {
  Tone01: { base: '#ffe6d2', shade: '#f2c4a6' },
  Tone02: { base: '#ffd9bd', shade: '#eeb491' },
  Tone03: { base: '#f0c3a0', shade: '#d9a17c' },
  Tone04: { base: '#d8a078', shade: '#b97e58' },
  Tone05: { base: '#a87550', shade: '#8a5a3a' },
};

/** ユニフォームの色プリセット（色変更 UI 用） */
export const CLOTH_COLORS = [
  '#ff7a45', '#ff5c8a', '#ffd23f', '#4fc3f7', '#3f6bd8',
  '#7c5cff', '#3d9b6a', '#20c997', '#f7f9fc', '#22304a',
  '#111827', '#c8452f',
];

export const AVATAR_LIMITS = {
  nameMin: 1,
  nameMax: 12,
  heightMin: 160,
  heightMax: 200,
  heightDefault: 172,
};

export const AVATAR_DEFAULTS = {
  playerName: 'Player1',
  faceType: 'Face01',
  eyeType: 'Round',
  hairStyle: 'Short01',
  hairColor: 'Black',
  skinTone: 'Tone02',
  handedness: 'right',
  height: AVATAR_LIMITS.heightDefault,
  bodyType: 'Normal',
  uniform: {
    top: 'Top01',
    bottom: 'Bottom01',
    shoes: 'Shoe01',
    topColor: '#ff7a45',
    bottomColor: '#22304a',
    shoeColor: '#f7f9fc',
  },
  racket: 'Control',
};

/** v1.3.0 までの選択肢 → 新スタイル名（セーブデータ移行） */
const STYLE_MIGRATION = {
  Short: 'Short01',
  Medium: 'Medium01',
  Long: 'Long01',
  Ponytail: 'Ponytail01',
  Sporty: 'Sporty01',
  Simple: 'Simple01',
};

export const AVATAR_FIELDS = [
  'playerName', 'faceType', 'eyeType', 'hairStyle', 'hairColor',
  'skinTone', 'height', 'bodyType', 'uniform', 'racket', 'handedness',
];

function pick(list, value, fallback) {
  return list.indexOf(value) >= 0 ? value : fallback;
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function color(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

/** 名前を安全な1行テキストへ */
export function sanitizeName(name) {
  const raw = typeof name === 'string' ? name : '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, AVATAR_LIMITS.nameMax);
  return cleaned || AVATAR_DEFAULTS.playerName;
}

/** どんな入力でも有効なアバター設定に正規化する */
export function normalizeAvatar(data) {
  const d = data && typeof data === 'object' ? data : {};
  const rawHair = d.hairStyle;
  const hairStyle = pick(
    HAIR_STYLES,
    HAIR_STYLES.indexOf(rawHair) >= 0 ? rawHair : STYLE_MIGRATION[rawHair],
    AVATAR_DEFAULTS.hairStyle,
  );
  const u = d.uniform && typeof d.uniform === 'object' ? d.uniform : {};
  return {
    playerName: sanitizeName(d.playerName),
    faceType: pick(FACE_TYPES, d.faceType, AVATAR_DEFAULTS.faceType),
    eyeType: pick(EYE_TYPES, d.eyeType, AVATAR_DEFAULTS.eyeType),
    hairStyle,
    hairColor: pick(HAIR_COLORS, d.hairColor, AVATAR_DEFAULTS.hairColor),
    skinTone: pick(SKIN_TONES, d.skinTone, AVATAR_DEFAULTS.skinTone),
    handedness: d.handedness === 'left' ? 'left' : 'right',
    height: clampNum(d.height, AVATAR_LIMITS.heightMin, AVATAR_LIMITS.heightMax, AVATAR_DEFAULTS.height),
    bodyType: pick(BODY_TYPES, d.bodyType, AVATAR_DEFAULTS.bodyType),
    uniform: {
      top: pick(UNIFORM_TOPS, u.top, AVATAR_DEFAULTS.uniform.top),
      bottom: pick(UNIFORM_BOTTOMS, u.bottom, AVATAR_DEFAULTS.uniform.bottom),
      shoes: pick(UNIFORM_SHOES, u.shoes, AVATAR_DEFAULTS.uniform.shoes),
      topColor: color(u.topColor, AVATAR_DEFAULTS.uniform.topColor),
      bottomColor: color(u.bottomColor, AVATAR_DEFAULTS.uniform.bottomColor),
      shoeColor: color(u.shoeColor, AVATAR_DEFAULTS.uniform.shoeColor),
    },
    racket: pick(RACKETS, d.racket, AVATAR_DEFAULTS.racket),
  };
}

/** 描画キャッシュ用の短いキー */
export function avatarKey(input) {
  const a = normalizeAvatar(input);
  return [
    a.faceType, a.eyeType, a.hairStyle, a.hairColor, a.skinTone,
    a.height, a.bodyType, a.handedness, a.racket,
    a.uniform.top, a.uniform.bottom, a.uniform.shoes,
    a.uniform.topColor, a.uniform.bottomColor, a.uniform.shoeColor,
  ].join('|');
}

/** 次の値（◀ ▶ 用） */
export function cycle(list, value, step) {
  const i = Math.max(0, list.indexOf(value));
  const n = list.length;
  return list[((i + step) % n + n) % n];
}

/* ------------------------------------------------------------------ */
/* 育成システム連携（能力補正）                                          */
/* ------------------------------------------------------------------ */
export const BODY_BONUS = {
  Slim: { speed: 10, smash: -5 },
  Normal: {},
  Power: { speed: -5, smash: 10 },
  Athletic: { speed: 5, stamina: 5 },
};

export const BODY_LABEL = {
  Slim: 'スリム',
  Normal: '標準',
  Power: 'パワー',
  Athletic: 'アスリート',
};

/**
 * 体格・身長による補正を加えた「実効ステータス」を返す（0..100）
 *   Slim     : Speed +10 / Smash -5
 *   Power    : Speed -5  / Smash +10
 *   Athletic : Speed +5  / Stamina +5
 *   ~169cm   : Speed +3（移動速度補正）
 */
export function avatarAdjustedStats(stats = {}, avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  const out = {
    speed: Number(stats.speed) || 0,
    stamina: Number(stats.stamina) || 0,
    accuracy: Number(stats.accuracy) || 0,
    smash: Number(stats.smash) || 0,
  };
  const bonus = BODY_BONUS[av.bodyType] || {};
  out.speed += bonus.speed || 0;
  out.smash += bonus.smash || 0;
  out.stamina += bonus.stamina || 0;
  if (av.height < 170) out.speed += 3;

  for (const k of Object.keys(out)) {
    out[k] = Math.max(0, Math.min(100, Math.round(out[k])));
  }
  return out;
}

/** 180cm 以上は打点（リーチ）+5% */
export function avatarReachBonus(avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  return av.height >= 180 ? 0.05 : 0;
}

/** UI 表示用の補正内訳 */
export function avatarBonusNotes(avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  const notes = [];
  const bonus = BODY_BONUS[av.bodyType] || {};
  if (bonus.speed) notes.push(`Speed ${bonus.speed > 0 ? '+' : ''}${bonus.speed}`);
  if (bonus.smash) notes.push(`Smash ${bonus.smash > 0 ? '+' : ''}${bonus.smash}`);
  if (bonus.stamina) notes.push(`Stamina +${bonus.stamina}`);
  if (av.height >= 180) notes.push('打点 +5%');
  if (av.height < 170) notes.push('Speed +3');
  return notes;
}

/** 体格 → 体の寸法（3D 生成と 2D フォールバック共通） */
export const BODY_DIMS = {
  Slim: { shoulder: 0.90, arm: 0.86, waist: 0.84, leg: 1.05, depth: 0.9 },
  Normal: { shoulder: 1.00, arm: 1.00, waist: 1.00, leg: 1.00, depth: 1.0 },
  Power: { shoulder: 1.16, arm: 1.18, waist: 1.14, leg: 0.99, depth: 1.12 },
  Athletic: { shoulder: 1.06, arm: 0.96, waist: 0.92, leg: 1.03, depth: 1.0 },
};

export function bodyDims(avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  return BODY_DIMS[av.bodyType] || BODY_DIMS.Normal;
}

/** 体格 → 描画スケール（横幅） */
export function bodyWidthScale(avatarInput = null) {
  return bodyDims(avatarInput).shoulder;
}

/** 身長 → 描画スケール（縦） */
export function bodyHeightScale(avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  const t = (av.height - AVATAR_LIMITS.heightMin) / (AVATAR_LIMITS.heightMax - AVATAR_LIMITS.heightMin);
  return 0.94 + t * 0.12;      // 160cm -> 0.94 / 200cm -> 1.06
}

/** 3D モデルの実寸スケール（基準 1.72m） */
export function avatarMeterScale(avatarInput = null) {
  const av = normalizeAvatar(avatarInput);
  return av.height / 100 / 1.72;
}
