/**
 * Avatar Creator（v1.4.0）
 * ------------------------------------------------------------------
 * Character ボタンから開く 3D アバター編集画面。
 *  - 上部: Three.js のリアルタイム 3D プレビュー（ドラッグ / ピンチ / ダブルタップ）
 *  - 中段: アニメーション 13 種 + カテゴリタブ（顔 / 目 / 髪 / 肌 / 体 / ウェア / ラケット / 育成）
 *  - 下段: 名前 + 保存（localStorage）
 * すべての選択は draft に反映 → 3D モデルを即時再構築して保存時に確定する。
 */
import {
  FACE_TYPES, EYE_TYPES, HAIR_STYLES, HAIR_COLORS, SKIN_TONES, BODY_TYPES,
  UNIFORM_TOPS, UNIFORM_BOTTOMS, UNIFORM_SHOES, RACKETS, CLOTH_COLORS,
  HAIR_COLOR_HEX, SKIN_HEX, BODY_LABEL,
  normalizeAvatar, sanitizeName, cycle, avatarAdjustedStats, avatarBonusNotes,
  AVATAR_LIMITS, AVATAR_DEFAULTS,
} from '../core/avatar.js';
import { AvatarStage, CLIPS, CLIP_LABEL } from '../render/avatar3d.js';

const TABS = [
  { id: 'face', label: '顔' },
  { id: 'eye', label: '目' },
  { id: 'hair', label: '髪' },
  { id: 'skin', label: '肌' },
  { id: 'body', label: '体' },
  { id: 'wear', label: 'ウェア' },
  { id: 'racket', label: 'ラケット' },
  { id: 'growth', label: '育成' },
];

const RACKET_INFO = {
  Beginner: { tag: 'やさしい', desc: '広いスイートスポットで扱いやすい' },
  Control: { tag: '安定', desc: '狙ったコースへ決めやすい' },
  Attack: { tag: '攻撃', desc: 'スマッシュの威力が伸びる' },
  Speed: { tag: '軽快', desc: '振り抜きが速く速球向き' },
  Professional: { tag: '万能', desc: 'バランス型。上級者向け' },
};

const $ = (id) => document.getElementById(id);

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}

export class AvatarCreator {
  constructor({ profile, storage, hud, canvas, onApply, renderStats }) {
    this.profile = profile;
    this.storage = storage;
    this.hud = hud;
    this.onApply = onApply || (() => {});
    this.renderStats = renderStats || (() => {});
    this.draft = normalizeAvatar(profile.avatar);
    this.tab = 'face';
    this.stage = canvas ? new AvatarStage(canvas) : null;
    this.pose = 'idle';
    this._pending = false;
    this.build();
    if (this.stage && this.stage.ok) {
      this.stage.setAvatar(this.draft);
      this.stage.setPose('idle');
      this.syncAll();
      requestAnimationFrame(() => {
        this.stage.resize();
        this.stage.start();
      });
    } else {
      const host = $('avatar-stage');
      if (host) {
        const msg = document.createElement('div');
        msg.className = 'ac__stage-loading';
        msg.textContent = 'この端末では 3D プレビューを利用できません（編集と保存は可能です）';
        host.appendChild(msg);
      }
      this.syncAll();
    }
  }

  /* ---------------- 構築 ---------------- */
  build() {
    this.bindTabs();
    this.bindPoses();
    this.buildPanel();
    this.bindStage();
    this.bindFoot();
    this.syncAll();
  }

  bindTabs() {
    const nav = $('avatar-tabs');
    if (!nav) return;
    nav.innerHTML = TABS.map((t) => (
      `<button class="ac__tab${t.id === this.tab ? ' is-active' : ''}" data-tab="${t.id}" type="button" role="tab">${t.label}</button>`
    )).join('');
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      this.setTab(btn.dataset.tab);
    });
  }

  setTab(id) {
    if (!TABS.some((t) => t.id === id)) return;
    this.tab = id;
    document.querySelectorAll('#avatar-tabs [data-tab]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tab === id);
    });
    document.querySelectorAll('#avatar-panel [data-panel]').forEach((p) => {
      p.hidden = p.dataset.panel !== id;
    });
    const panel = $('avatar-panel');
    if (panel) panel.scrollTop = 0;
  }

  bindPoses() {
    const box = $('avatar-poses');
    if (!box) return;
    box.innerHTML = CLIPS.map((c, i) => (
      `<button class="ac__pose${i === 0 ? ' is-active' : ''}" data-pose="${c}" type="button">${CLIP_LABEL[c]}</button>`
    )).join('');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pose]');
      if (!b) return;
      this.setPose(b.dataset.pose);
    });
  }

  setPose(name) {
    if (CLIPS.indexOf(name) < 0) return;
    this.pose = name;
    document.querySelectorAll('#avatar-poses [data-pose]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.pose === name);
    });
    if (this.stage) this.stage.setPose(name);
  }

  /* ---------------- パネル ---------------- */
  buildPanel() {
    const panel = $('avatar-panel');
    if (!panel) return;
    panel.innerHTML = `
      <section class="ac__group" data-panel="face" ${this.tab === 'face' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>顔タイプ</h3><span>${FACE_TYPES.length} TYPES</span></div>
        <div class="ac__grid ac__grid--5" id="grid-face"></div>
      </section>

      <section class="ac__group" data-panel="eye" ${this.tab === 'eye' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>目</h3><span>${EYE_TYPES.length} TYPES</span></div>
        <div class="ac__grid ac__grid--3" id="grid-eye"></div>
      </section>

      <section class="ac__group" data-panel="hair" ${this.tab === 'hair' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>髪型</h3><span>${HAIR_STYLES.length} STYLES</span></div>
        <div class="ac__grid ac__grid--3" id="grid-hair"></div>
        <div class="ac__sub-head"><h4>髪色</h4><span id="hair-color-name">Black</span></div>
        <div class="ac__swatches ac__swatches--10" id="grid-haircolor"></div>
      </section>

      <section class="ac__group" data-panel="skin" ${this.tab === 'skin' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>肌の色</h3><span>5 TONES</span></div>
        <div class="ac__tones" id="grid-skin"></div>
      </section>

      <section class="ac__group" data-panel="body" ${this.tab === 'body' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>身長と体格</h3><span>BODY</span></div>
        <div class="ac__height">
          <div class="ac__height-row">
            <span>身長</span><b id="avatar-tab-height">172cm</b>
          </div>
          <input class="ac__range" id="avatar-height" type="range" min="${AVATAR_LIMITS.heightMin}"
                 max="${AVATAR_LIMITS.heightMax}" step="1" value="${AVATAR_LIMITS.heightDefault}" aria-label="身長" />
          <div class="ac__range-scale"><span>160</span><span>180</span><span>200</span></div>
        </div>
        <div class="ac__grid ac__grid--2" id="grid-body"></div>
        <div class="ac__group-head ac__group-head--tight"><h3>利き手</h3><span>HAND</span></div>
        <div class="ac__seg" id="avatar-hand">
          <button data-hand="right" type="button">右利き</button>
          <button data-hand="left" type="button">左利き</button>
        </div>
        <div class="ac__ability">
          <div class="ac__ability-head"><span>能力プレビュー</span><em id="avatar-bonus-note">補正なし</em></div>
          <ul class="avatar-ability__list" id="avatar-ability-list"></ul>
        </div>
      </section>

      <section class="ac__group" data-panel="wear" ${this.tab === 'wear' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>ユニフォーム</h3><span>WEAR</span></div>
        <div class="ac__sub-head"><h4>上着</h4><span id="top-name">Top01</span></div>
        <div class="ac__grid ac__grid--5" id="grid-top"></div>
        <div class="ac__sub-head"><h4>パンツ</h4><span id="bottom-name">Bottom01</span></div>
        <div class="ac__grid ac__grid--5" id="grid-bottom"></div>
        <div class="ac__sub-head"><h4>シューズ</h4><span id="shoe-name">Shoe01</span></div>
        <div class="ac__grid ac__grid--5" id="grid-shoes"></div>
        <div class="ac__sub-head"><h4>カラー</h4><span>COLOR</span></div>
        <div class="ac__colors" id="grid-colors"></div>
      </section>

      <section class="ac__group" data-panel="racket" ${this.tab === 'racket' ? '' : 'hidden'}>
        <div class="ac__group-head"><h3>ラケット</h3><span>5 MODELS</span></div>
        <div class="ac__rackets" id="grid-racket"></div>
      </section>

      <section class="ac__group" data-panel="growth" ${this.tab === 'growth' ? '' : 'hidden'}>
        <div class="ac__growth">
          <div class="ac__lv">
            <span class="ac__lv-badge" id="char-level">1</span>
            <div class="ac__lv-body">
              <div class="ac__lv-top"><b id="char-exp-text">0 / 40</b><span><b id="char-points">0</b> pt</span></div>
              <div class="char-exp__bar"><i id="char-exp-fill"></i></div>
            </div>
          </div>
          <div class="ac__lv-sub"><span>能力合計</span><b id="char-sum">200 / 400</b></div>
        </div>
        <div class="stat-list" id="stat-list"></div>
        <p class="ac__note">＋をタップすると 1 ポイント消費して能力が +1 されます（最大100）。</p>
      </section>`;

    // 顔
    $('grid-face').innerHTML = FACE_TYPES.map((f, i) => (
      `<button class="ac__tile" data-face="${f}" type="button">
        <span class="ac__tile-idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="ac__tile-name">${f}</span>
      </button>`
    )).join('');

    // 目
    $('grid-eye').innerHTML = EYE_TYPES.map((e) => (
      `<button class="ac__tile ac__tile--wide" data-eye="${e}" type="button">
        <span class="ac__eye-glyph ac__eye-glyph--${e.toLowerCase()}"></span>
        <span class="ac__tile-name">${e}</span>
      </button>`
    )).join('');

    // 髪型
    $('grid-hair').innerHTML = HAIR_STYLES.map((h) => (
      `<button class="ac__tile ac__tile--wide" data-hair="${h}" type="button">
        <span class="ac__tile-name">${h.replace(/(\d+)$/, ' <em>$1</em>')}</span>
      </button>`
    )).join('');

    // 髪色
    $('grid-haircolor').innerHTML = HAIR_COLORS.map((c) => {
      const hex = HAIR_COLOR_HEX[c].base;
      return `<button class="ac__swatch" data-haircolor="${c}" type="button" title="${c}" aria-label="${c}"
        style="--sw:${hex}"><i></i><span>${c}</span></button>`;
    }).join('');

    // 肌
    $('grid-skin').innerHTML = SKIN_TONES.map((t, i) => (
      `<button class="ac__tone" data-skin="${t}" type="button" aria-label="${t}">
        <i style="--sw:${SKIN_HEX[t].base}"></i><span>Tone0${i + 1}</span>
      </button>`
    )).join('');

    // 体格
    $('grid-body').innerHTML = BODY_TYPES.map((b) => {
      const bonus = {
        Slim: 'Speed +10 / Smash -5',
        Normal: 'バランス型',
        Power: 'Speed -5 / Smash +10',
        Athletic: 'Speed +5 / Stamina +5',
      }[b];
      return `<button class="ac__body-card" data-body="${b}" type="button">
        <span class="ac__body-fig ac__body-fig--${b.toLowerCase()}"></span>
        <span class="ac__body-name">${b}</span>
        <span class="ac__body-desc">${BODY_LABEL[b]} ・ ${bonus}</span>
      </button>`;
    }).join('');

    // ユニフォーム
    const tile = (kind, list) => list.map((v) => (
      `<button class="ac__tile ac__tile--wear" data-${kind}="${v}" type="button">
        <span class="ac__wear-fig ac__wear-fig--${kind} ac__wear-fig--${v.toLowerCase()}"></span>
        <span class="ac__tile-name">${v.replace(/^[A-Za-z]+/, '')}</span>
      </button>`
    )).join('');
    $('grid-top').innerHTML = tile('top', UNIFORM_TOPS);
    $('grid-bottom').innerHTML = tile('bottom', UNIFORM_BOTTOMS);
    $('grid-shoes').innerHTML = tile('shoes', UNIFORM_SHOES);

    $('grid-colors').innerHTML = `
      <div class="ac__color-row"><span>上着</span><div class="ac__swatches" data-color="topColor"></div></div>
      <div class="ac__color-row"><span>パンツ</span><div class="ac__swatches" data-color="bottomColor"></div></div>
      <div class="ac__color-row"><span>シューズ</span><div class="ac__swatches" data-color="shoeColor"></div></div>`;
    document.querySelectorAll('#grid-colors [data-color]').forEach((box) => {
      const key = box.dataset.color;
      box.innerHTML = CLOTH_COLORS.map((hex) => (
        `<button class="ac__dot" data-cloth="${key}" data-hex="${hex}" type="button"
          style="--sw:${hex}" aria-label="${hex}"></button>`
      )).join('');
    });

    // ラケット
    $('grid-racket').innerHTML = RACKETS.map((r) => (
      `<button class="ac__racket" data-racket="${r}" type="button">
        <span class="ac__racket-bar"></span>
        <span class="ac__racket-body">
          <b>${r}</b>
          <em>${RACKET_INFO[r].tag}</em>
          <small>${RACKET_INFO[r].desc}</small>
        </span>
      </button>`
    )).join('');

    panel.addEventListener('click', (e) => this.onPanelClick(e));
    const range = $('avatar-height');
    if (range) {
      range.addEventListener('input', () => {
        this.draft.height = Number(range.value);
        const label = $('avatar-tab-height');
        if (label) label.textContent = `${range.value}cm`;
        this.refresh();
      });
    }
    const hand = $('avatar-hand');
    if (hand) {
      hand.addEventListener('click', (e) => {
        const b = e.target.closest('[data-hand]');
        if (!b) return;
        this.draft.handedness = b.dataset.hand === 'left' ? 'left' : 'right';
        this.refresh();
      });
    }
  }

  onPanelClick(e) {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.face) this.draft.faceType = d.face;
    else if (d.eye) this.draft.eyeType = d.eye;
    else if (d.hair) this.draft.hairStyle = d.hair;
    else if (d.haircolor) this.draft.hairColor = d.haircolor;
    else if (d.skin) this.draft.skinTone = d.skin;
    else if (d.body) this.draft.bodyType = d.body;
    else if (d.top) this.draft.uniform.top = d.top;
    else if (d.bottom) this.draft.uniform.bottom = d.bottom;
    else if (d.shoes) this.draft.uniform.shoes = d.shoes;
    else if (d.cloth) this.draft.uniform[d.cloth] = d.hex;
    else if (d.racket) this.draft.racket = d.racket;
    else return;
    this.refresh();
  }

  /* ---------------- ステージ操作 ---------------- */
  bindStage() {
    const stage = $('avatar-stage');
    if (!stage || !this.stage || !this.stage.ok) return;
    const pointers = new Map();
    let drag = null;
    let pinch = 0;
    let lastTap = 0;
    let lastTapAt = { x: 0, y: 0 };

    stage.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, yaw: this.stage.yaw, pitch: this.stage.pitch, moved: 0 };
        const now = performance.now();
        const far = Math.hypot(e.clientX - lastTapAt.x, e.clientY - lastTapAt.y);
        if (now - lastTap < 320 && far < 36) {
          this.stage.setView(0, 0.06, 1);
          if (this.hud) this.hud.pushToast('正面に戻しました', 'good');
          lastTap = 0;
        } else {
          lastTap = now;
          lastTapAt = { x: e.clientX, y: e.clientY };
        }
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        pinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        drag = null;
      }
      if (this.stage) this.stage.autoRotate = false;
    });

    stage.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinch > 0) this.stage.setView(undefined, undefined, this.stage.zoom * (d / pinch));
        pinch = d;
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      this.stage.setView(drag.yaw - dx * 0.012, drag.pitch + dy * 0.006, undefined);
    }, { passive: true });

    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (pointers.size === 0) {
        drag = null;
        setTimeout(() => { if (this.stage) this.stage.autoRotate = true; }, 4000);
      }
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('dblclick', () => this.stage.setView(0, 0.06, 1));
    if (this.stage) this.stage.autoRotate = true;
  }

  bindFoot() {
    const name = $('avatar-name');
    if (name) {
      name.addEventListener('input', () => {
        this.draft.playerName = name.value.slice(0, AVATAR_LIMITS.nameMax);
      });
      name.addEventListener('blur', () => {
        this.draft.playerName = sanitizeName(name.value);
        name.value = this.draft.playerName;
      });
    }
    const save = $('btn-avatar-save');
    if (save) save.addEventListener('click', () => this.save());

    const reset = $('btn-avatar-reset');
    if (reset) {
      reset.addEventListener('click', () => {
        this.draft = normalizeAvatar({ ...AVATAR_DEFAULTS, playerName: this.draft.playerName });
        const n = $('avatar-name');
        if (n) n.value = this.draft.playerName;
        this.refresh();
        if (this.hud) this.hud.pushToast('見た目を初期化しました', 'good');
      });
    }
  }

  /* ---------------- 同期 ---------------- */
  refresh() {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => {
      this._pending = false;
      this.syncAll();
    });
  }

  syncAll() {
    const d = this.draft;
    const mark = (sel, attr, value) => {
      document.querySelectorAll(sel).forEach((b) => b.classList.toggle('is-active', b.dataset[attr] === value));
    };
    mark('[data-face]', 'face', d.faceType);
    mark('[data-eye]', 'eye', d.eyeType);
    mark('[data-hair]', 'hair', d.hairStyle);
    mark('[data-haircolor]', 'haircolor', d.hairColor);
    mark('[data-skin]', 'skin', d.skinTone);
    mark('[data-body]', 'body', d.bodyType);
    mark('[data-top]', 'top', d.uniform.top);
    mark('[data-bottom]', 'bottom', d.uniform.bottom);
    mark('[data-shoes]', 'shoes', d.uniform.shoes);
    mark('[data-racket]', 'racket', d.racket);
    mark('[data-hand]', 'hand', d.handedness);
    document.querySelectorAll('[data-cloth]').forEach((b) => {
      b.classList.toggle('is-active', d.uniform[b.dataset.cloth] === b.dataset.hex);
    });

    const setTxt = (id, v) => { const n = $(id); if (n) n.textContent = v; };
    setTxt('avatar-tab-height', `${d.height}cm`);
    setTxt('avatar-height-badge', `${d.height}cm`);
    setTxt('avatar-body-badge', BODY_LABEL[d.bodyType]);
    setTxt('avatar-hand-badge', d.handedness === 'left' ? '左利き' : '右利き');
    setTxt('hair-color-name', d.hairColor);
    setTxt('top-name', d.uniform.top);
    setTxt('bottom-name', d.uniform.bottom);
    setTxt('shoe-name', d.uniform.shoes);

    const name = $('avatar-name');
    if (name && document.activeElement !== name) name.value = d.playerName;
    const range = $('avatar-height');
    if (range && document.activeElement !== range) range.value = String(d.height);

    // 能力プレビュー
    const list = $('avatar-ability-list');
    if (list) {
      const eff = avatarAdjustedStats(this.profile.stats, d);
      const labels = { speed: 'Speed', stamina: 'Stamina', accuracy: 'Shot Accuracy', smash: 'Smash Power' };
      list.innerHTML = Object.keys(labels).map((k) => {
        const base = this.profile.stats[k];
        const diff = eff[k] - base;
        return `<li class="avatar-ability__row">
          <span class="avatar-ability__name">${labels[k]}</span>
          <span class="avatar-ability__bar"><i style="width:${eff[k]}%"></i></span>
          <span class="avatar-ability__val">${eff[k]}${diff ? `<em class="avatar-ability__diff ${diff > 0 ? 'is-up' : 'is-down'}">${diff > 0 ? '+' : ''}${diff}</em>` : ''}</span>
        </li>`;
      }).join('');
    }
    const note = $('avatar-bonus-note');
    if (note) {
      const notes = avatarBonusNotes(d);
      note.textContent = notes.length ? notes.join(' / ') : '補正なし';
    }

    if (this.stage && this.stage.ok) this.stage.setAvatar(d);
  }

  /* ---------------- 保存 ---------------- */
  save() {
    const av = normalizeAvatar(this.draft);
    this.draft = av;
    this.profile.avatar = av;
    this.storage.saveProfile(this.profile.toJSON());
    try { this.storage.setSetting('handedness', av.handedness); } catch (e) { /* noop */ }
    this.onApply();
    this.syncAll();
    if (this.hud) this.hud.pushToast('アバターを保存しました', 'good');
    try { console.log('Avatar saved', av); } catch (e) { /* noop */ }
    return av;
  }

  /* 画面表示時 */
  show() {
    if (this.stage && this.stage.ok) {
      this.stage.resize();
      this.stage.start();
    }
    this.syncAll();
  }

  hide() {
    if (this.stage) this.stage.stop();
  }

  /** v1.6.0: 表示切替（3Dモデルプレビュー表示中はアバター描画を止める） */
  setActive(on) {
    if (!this.stage || !this.stage.ok) return;
    if (on) {
      this.stage.resize();
      this.stage.start();
    } else {
      this.stage.stop();
    }
  }
}
