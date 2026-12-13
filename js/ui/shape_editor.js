/**
 * 体形編集 UI（v1.6.1）
 * ------------------------------------------------------------------
 * GLB 側にモーフ／ボーンがある項目だけをスライダーで動かす。
 * 無い項目は danmmy スライダーを作らず「モデル側の対応が必要」と明示する。
 */
import {
  SHAPE_FIELDS, SHAPE_BANDS, saveShape, normalizeShape, clampField,
} from '../render/model_shape.js';

const $ = (id) => document.getElementById(id);

export class ShapeEditor {
  constructor({ root, preview, summaryEl, storage, onApply }) {
    this.root = root;
    this.preview = preview;
    this.summaryEl = summaryEl;
    this.storage = storage || null;
    this.onApply = onApply || null;
    this.shape = preview ? preview.shape : normalizeShape(null);
    this.build();
    this.sync();
  }

  /** モデルの基準寸法（cm） */
  get baseCm() {
    return this.preview && this.preview.baseHeightCm ? this.preview.baseHeightCm : 178;
  }

  build() {
    if (!this.root) return;
    this.root.innerHTML = SHAPE_FIELDS.map((f) => {
      if (!f.supported) {
        return `
        <div class="shp is-unsupported" data-shape-row="${f.id}">
          <div class="shp__top">
            <span class="shp__label">${f.label}</span>
            <span class="shp__badge">モデル側の対応が必要</span>
          </div>
          <p class="shp__reason">${f.reason || ''}</p>
        </div>`;
      }
      const value = this.shape[f.id];
      return `
      <div class="shp" data-shape-row="${f.id}">
        <div class="shp__top">
          <span class="shp__label">${f.label}</span>
          <span class="shp__val" data-shape-val="${f.id}"></span>
        </div>
        <input class="shp__range" type="range" data-shape="${f.id}"
          min="${f.min}" max="${f.max}" step="${f.step}" value="${value}"
          aria-label="${f.label}" />
        <p class="shp__read" data-shape-read="${f.id}"></p>
      </div>`;
    }).join('');

    this.root.addEventListener('input', (e) => {
      const id = e.target.dataset && e.target.dataset.shape;
      if (!id) return;
      const field = SHAPE_FIELDS.find((f) => f.id === id);
      if (!field) return;
      this.apply({ ...this.shape, [id]: clampField(field, e.target.value) });
    });
    this.root.addEventListener('change', (e) => {
      const id = e.target.dataset && e.target.dataset.shape;
      if (!id) return;
      this.persist();
    });
  }

  apply(next) {
    this.shape = normalizeShape(next);
    if (this.preview) this.preview.setShape(this.shape);
    this.sync();
    if (this.onApply) this.onApply(this.shape);
    return this.shape;
  }

  persist() {
    this.shape = saveShape(this.shape, this.storage);
    return this.shape;
  }

  sync() {
    if (!this.root) return;
    SHAPE_FIELDS.forEach((f) => {
      if (!f.supported) return;
      const input = this.root.querySelector(`[data-shape="${f.id}"]`);
      if (input && String(input.value) !== String(this.shape[f.id])) input.value = this.shape[f.id];
      const val = this.root.querySelector(`[data-shape-val="${f.id}"]`);
      const read = this.root.querySelector(`[data-shape-read="${f.id}"]`);
      if (f.id === 'height') {
        const ratio = this.shape.height / this.baseCm;
        if (val) val.textContent = `${Math.round(this.shape.height)}cm`;
        if (read) {
          read.textContent = `基準寸法 ${this.baseCm.toFixed(1)}cm → 倍率 ×${ratio.toFixed(3)}（全体スケール／他の体形は不変）`;
        }
      } else {
        const v = this.shape[f.id];
        if (val) val.textContent = `${v > 0 ? '+' : ''}${v}%`;
        const m = this.preview && this.preview.measureBandCm ? this.preview.measureBandCm(f.id) : null;
        if (read) {
          if (!m) {
            read.textContent = '';
            return;
          }
          const num = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '—');
          const torso = Number.isFinite(m.torsoWidthCm) ? m.torsoWidthCm : m.widthCm;
          if (f.id === 'shoulder') {
            read.textContent = `実測 肩幅 ${num(m.widthCm, 1)}cm（この帯の X のみ拡縮）`;
          } else {
            read.textContent = `実測 胴幅 ${num(torso, 1)}cm`
              + (Number.isFinite(m.coreGirthCm) ? ` / 胴囲(推定) ${num(m.coreGirthCm, 1)}cm` : '')
              + '（この帯だけ変形）';
          }
        }
      }
    });
    if (this.summaryEl) {
      const active = SHAPE_FIELDS.filter((f) => f.supported && Number(this.shape[f.id]) !== f.def);
      this.summaryEl.textContent = active.length ? `${active.length} 項目を変更中` : '基準形状';
    }
  }

  /** 保存値を再読込（テスト・画面復帰用） */
  reload(shape) {
    this.shape = normalizeShape(shape);
    if (this.preview) this.preview.setShape(this.shape);
    this.sync();
    return this.shape;
  }
}
