/**
 * キャラクター設定 UI（v1.6.2）
 * ------------------------------------------------------------------
 * 項目は「タイプ / 利き手 / 髪色 / ユニフォームカラー」のみ。
 * 3D プレビューは ChibiStage（実際の試合と同じリグ）で、
 * Ready・フットワーク・各ショットのアニメをそのまま確認できる。
 *
 * 体形の詳細編集・顔の造形は v1.6.2 の対象外（Blue Stamp Avatar Studio 側）。
 */
import { ChibiStage, PREVIEW_CLIPS } from '../render/chibi/stage.js';
import {
  normalizeAvatar, CHAR_TYPES, TYPE_LABEL, HAIR_COLORS, HAIR_COLOR_HEX,
  CLOTH_COLORS,
} from '../core/avatar.js';
import { skeletonMetrics } from '../render/chibi/skeleton.js';

const SECTIONS = [
  { id: 'ready', label: '基本', clips: ['ready', 'move', 'lunge'] },
  { id: 'shots', label: 'ショット', clips: ['forehand', 'backhand', 'clear', 'drop'] },
  { id: 'power', label: 'パワー', clips: ['drive', 'smash', 'serve'] },
];

export class AvatarCreator {
  constructor({ profile, storage, hud, canvas, onApply } = {}) {
    this.profile = profile;
    this.storage = storage;
    this.hud = hud;
    this.onApply = onApply;
    this.draft = normalizeAvatar(profile.avatar);
    this.stage = null;
    this.canvas = canvas;
    this.section = 'ready';
    this.clip = 'ready';
    this.metrics = skeletonMetrics();
    this._built = false;
  }

  /* ------------------------------------------------------------------ */
  build() {
    if (this._built) return;
    this._built = true;
    const tabs = document.getElementById('avatar-tabs');
    const panel = document.getElementById('avatar-panel');
    const poses = document.getElementById('avatar-poses');
    if (!tabs || !panel || !poses) return;

    tabs.innerHTML = SECTIONS.map((s) => (
      `<button class="cc-tab${s.id === this.section ? ' is-active' : ''}" type="button" data-section="${s.id}">${s.label}</button>`
    )).join('');

    panel.innerHTML = `
      <div class="cc-row">
        <span class="cc-label">タイプ<small>TYPE</small></span>
        <div class="cc-opts" id="cc-type">
          ${CHAR_TYPES.map((t) => `<button class="cc-opt${t === this.draft.type ? ' is-active' : ''}" type="button" data-type="${t}">${TYPE_LABEL[t]}</button>`).join('')}
        </div>
      </div>
      <div class="cc-row">
        <span class="cc-label">利き手<small>HAND</small></span>
        <div class="cc-opts" id="cc-hand">
          <button class="cc-opt${this.draft.handedness === 'right' ? ' is-active' : ''}" type="button" data-hand="right">右利き</button>
          <button class="cc-opt${this.draft.handedness === 'left' ? ' is-active' : ''}" type="button" data-hand="left">左利き</button>
        </div>
      </div>
      <div class="cc-row">
        <span class="cc-label">髪色<small>HAIR</small></span>
        <div class="cc-swatches" id="cc-hair">
          ${HAIR_COLORS.map((c) => `<button class="cc-swatch${c === this.draft.hairColor ? ' is-active' : ''}" type="button" data-hair="${c}" title="${c}" style="--c:${HAIR_COLOR_HEX[c]}"></button>`).join('')}
        </div>
      </div>
      <div class="cc-row">
        <span class="cc-label">ユニフォーム<small>KIT</small></span>
        <div class="cc-swatches" id="cc-kit">
          ${CLOTH_COLORS.map((c) => `<button class="cc-swatch${c === this.draft.uniformColor ? ' is-active' : ''}" type="button" data-kit="${c}" title="${c}" style="--c:${c}"></button>`).join('')}
        </div>
      </div>
      <p class="cc-note">見た目は能力に影響しません（全タイプ同性能）。体形・顔の詳細編集は対象外です。</p>
    `;

    panel.addEventListener('click', (e) => this._onPanel(e));
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-section]');
      if (!b) return;
      this.section = b.dataset.section;
      tabs.querySelectorAll('[data-section]').forEach((x) => {
        x.classList.toggle('is-active', x.dataset.section === this.section);
      });
      this.renderPoses();
    });
    poses.addEventListener('click', (e) => {
      const b = e.target.closest('[data-clip]');
      if (!b) return;
      this.clip = b.dataset.clip;
      this.stage && this.stage.setClip(this.clip);
      this.stage && this.stage.showContact(this.clip !== 'ready' && this.clip !== 'move' && this.clip !== 'lunge');
      poses.querySelectorAll('[data-clip]').forEach((x) => {
        x.classList.toggle('is-active', x.dataset.clip === this.clip);
      });
    });

    const saveBtn = document.getElementById('btn-avatar-save');
    if (saveBtn) saveBtn.addEventListener('click', () => this.save());
    const resetBtn = document.getElementById('btn-avatar-reset');
    if (resetBtn) resetBtn.addEventListener('click', () => this.reset());

    this.renderPoses();
    this.renderChips();
  }

  renderPoses() {
    const poses = document.getElementById('avatar-poses');
    if (!poses) return;
    const sec = SECTIONS.find((s) => s.id === this.section) || SECTIONS[0];
    poses.innerHTML = sec.clips.map((id) => {
      const meta = PREVIEW_CLIPS.find((c) => c.id === id) || { label: id };
      return `<button class="cc-pose${id === this.clip ? ' is-active' : ''}" type="button" data-clip="${id}">${meta.label}</button>`;
    }).join('');
  }

  renderChips() {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('avatar-height-badge', `${Math.round(this.metrics.height * 100)}cm`);
    set('avatar-body-badge', TYPE_LABEL[this.draft.type]);
    set('avatar-hand-badge', this.draft.handedness === 'left' ? '左利き' : '右利き');
  }

  _onPanel(e) {
    const t = e.target.closest('button');
    if (!t) return;
    let changed = false;
    if (t.dataset.type) { this.draft.type = t.dataset.type; changed = true; }
    if (t.dataset.hand) { this.draft.handedness = t.dataset.hand; changed = true; }
    if (t.dataset.hair) { this.draft.hairColor = t.dataset.hair; changed = true; }
    if (t.dataset.kit) { this.draft.uniformColor = t.dataset.kit; changed = true; }
    if (!changed) return;
    this._markActive();
    this.renderChips();
    this.applyPreview();
  }

  _markActive() {
    const on = (sel, key, val) => {
      document.querySelectorAll(sel).forEach((b) => {
        b.classList.toggle('is-active', b.dataset[key] === val);
      });
    };
    on('#cc-type [data-type]', 'type', this.draft.type);
    on('#cc-hand [data-hand]', 'hand', this.draft.handedness);
    on('#cc-hair [data-hair]', 'hair', this.draft.hairColor);
    on('#cc-kit [data-kit]', 'kit', this.draft.uniformColor);
  }

  applyPreview() {
    if (this.stage && this.stage.ok) this.stage.setCharacter(this.draft);
  }

  show() {
    this.build();
    if (!this.stage && this.canvas) {
      const stage = new ChibiStage(this.canvas);
      this.stage = stage;
      if (stage.ok) {
        stage.setCharacter(this.draft);
        stage.setClip(this.clip);
      }
    }
    if (this.stage) {
      this.stage.resize();
      this.stage.start();
    }
    this.syncAll();
  }

  hide() {
    if (this.stage) this.stage.stop();
  }

  /** v1.6.2: 表示切替タブは廃止（互換のため残す） */
  setActive(on) {
    if (on) this.show();
    else this.hide();
  }

  syncAll() {
    this.draft = normalizeAvatar(this.profile.avatar);
    this.build();
    this._markActive();
    this.renderChips();
    this.applyPreview();
    const name = document.getElementById('avatar-name');
    if (name) name.value = this.draft.playerName;
  }

  save() {
    const nameEl = document.getElementById('avatar-name');
    const next = normalizeAvatar({
      ...this.profile.avatar,
      ...this.draft,
      playerName: nameEl ? nameEl.value : this.draft.playerName,
    });
    this.profile.avatar = next;
    this.draft = next;
    if (this.storage) this.storage.saveProfile(this.profile.toJSON());
    if (this.hud) this.hud.pushToast('キャラクターを保存しました', 'good');
    if (this.onApply) this.onApply();
  }

  reset() {
    this.draft = normalizeAvatar({
      playerName: this.draft.playerName,
      type: 'male',
      handedness: 'right',
      hairColor: 'Black',
      uniformColor: '#ff7a45',
    });
    this._markActive();
    this.renderChips();
    this.applyPreview();
    if (this.hud) this.hud.pushToast('初期設定に戻しました（未保存）', 'normal');
  }
}
