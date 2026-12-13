/**
 * キャラクター設定（v1.6.2）
 * ------------------------------------------------------------------
 * v1.6.2 で設定項目を「タイプ / 利き手 / 髪色 / ユニフォーム色」に簡略化。
 * 旧セーブ（faceType / hairStyle / bodyType / height など）は読み捨てず保持し、
 * 新項目へは移行して読む（localStorage の既存データは削除しない）。
 *
 * 見た目と能力値は完全に分離する（体格・身長による補正は行わない）。
 */

export const CHAR_TYPES = ['male', 'female'];
export const TYPE_LABEL = { male: '男性型', female: '女性型' };

export const HAIR_COLORS = ['Black', 'Brown', 'Blonde', 'Blue', 'Red', 'Silver'];
export const HANDEDNESS = ['right', 'left'];

/** 髪色パレット */
export const HAIR_COLOR_HEX = {
  Black: '#292a36',
  Brown: '#6b4630',
  Blonde: '#e8c76a',
  Blue: '#3f6bd8',
  Red: '#c8452f',
  Silver: '#c2ccd8',
};

/** ユニフォーム色プリセット */
export const CLOTH_COLORS = [
  '#ff7a45', '#ff5c8a', '#ffd23f', '#4fc3f7',
  '#3f6bd8', '#7c5cff', '#3d9b6a', '#f2f5fa',
];

export const AVATAR_LIMITS = { nameMin: 1, nameMax: 12 };

export const AVATAR_DEFAULTS = {
  playerName: 'Player1',
  type: 'male',
  handedness: 'right',
  hairColor: 'Black',
  uniformColor: '#ff7a45',
};

export const AVATAR_FIELDS = ['playerName', 'type', 'handedness', 'hairColor', 'uniformColor'];

function pick(list, value, fallback) {
  return list.indexOf(value) >= 0 ? value : fallback;
}

function color(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

export function sanitizeName(name) {
  const raw = typeof name === 'string' ? name : '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, AVATAR_LIMITS.nameMax);
  return cleaned || AVATAR_DEFAULTS.playerName;
}

/** 旧バージョンのアバター設定を新形式へ移行しつつ正規化する */
export function normalizeAvatar(data) {
  const d = data && typeof data === 'object' ? data : {};
  const u = d.uniform && typeof d.uniform === 'object' ? d.uniform : {};

  // タイプ: 旧 bodyType（Slim/Athletic=女性型寄り）から推定
  let type = pick(CHAR_TYPES, d.type, null);
  if (!type) type = d.bodyType === 'Slim' ? 'female' : 'male';

  // 髪色: 旧名称を新パレットへ寄せる
  let hairColor = d.hairColor;
  if (hairColor === 'White' || hairColor === 'Dark Brown') hairColor = 'Black';
  if (hairColor === 'Green' || hairColor === 'Purple') hairColor = 'Blue';

  return {
    playerName: sanitizeName(d.playerName),
    type,
    handedness: d.handedness === 'left' ? 'left' : 'right',
    hairColor: pick(HAIR_COLORS, hairColor, AVATAR_DEFAULTS.hairColor),
    uniformColor: color(d.uniformColor, color(u.topColor, AVATAR_DEFAULTS.uniformColor)),
    // 旧項目は保存互換のため保持（UI では使わない）
    legacy: {
      faceType: d.faceType,
      hairStyle: d.hairStyle,
      skinTone: d.skinTone,
      bodyType: d.bodyType,
      height: d.height,
      uniform: d.uniform,
      racket: d.racket,
    },
  };
}

/** 3D 生成用のキー */
export function avatarKey(input) {
  const a = normalizeAvatar(input);
  return [a.type, a.handedness, a.hairColor, a.uniformColor].join('|');
}

/** ◀ ▶ 用 */
export function cycle(list, value, step) {
  const i = Math.max(0, list.indexOf(value));
  const n = list.length;
  return list[((i + step) % n + n) % n];
}

/* ------------------------------------------------------------------ */
/* 育成システム連携                                                     */
/* ------------------------------------------------------------------ */

/**
 * 見た目と能力は分離（v1.6.2）。
 * 体格・身長による能力補正は行わないため、素の値をそのまま返す。
 */
export function avatarAdjustedStats(stats = {}) {
  return {
    speed: Number(stats.speed) || 0,
    stamina: Number(stats.stamina) || 0,
    accuracy: Number(stats.accuracy) || 0,
    smash: Number(stats.smash) || 0,
  };
}

/** 見た目による打点補正は行わない */
export function avatarReachBonus() {
  return 0;
}

export function avatarBonusNotes() {
  return [];
}

/** 試合用の 3D スケール（デフォルメ選手は全員 1.62m で統一） */
export function avatarMeterScale() {
  return 1;
}
