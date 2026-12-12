# 1.5.0 — アバター品質刷新（7.5 頭身 / 彫刻フェイス / 毛束ヘア）

- 球体頭部・カプセル四肢を全面廃止。断面リングの積層で頭部・胴・四肢を造形（7.5 頭身）。
- 顔: 額 / 頬骨 / 顎 / 顎先の立体形状、鼻、耳、唇、眉。
- 目: 白目 / 虹彩（プロシージャルテクスチャ）/ 瞳孔 / ハイライト2 / 上まつ毛 / 下まつ毛 / 二重の 7 レイヤー。
- 髪: 15 種すべて毛束（テーパーチューブ）生成。根元→毛先の 3 トーン。
- 体: 三角筋・上腕二頭筋・腓腹筋のシルエット、5 本指、立体シューズ。
- シェーダー: 3 バンドのセルシェーディング + リムライト + 法線押し出し輪郭線。
- ユニフォーム: 襟 / 袖 / サイドストライプ / 裾の立体形状（上着10・パンツ10・シューズ10）。
- アニメーション: Idle / Walk / Run / Ready / Serve / Forehand / Backhand / Drive / Drop / Clear / Smash / Victory / Defeat。

# CHANGELOG

## 1.6.0 — 2026-12-12

### 3Dアバター試験導入・モデル構造検査
- Genspark Media Studio 生成の `shuttle_smash_character_final.glb`（1,054,396 bytes）を **ローカルアセット**として同梱（`assets/models/`）。外部URLに依存しない。
- `GLTFLoader` / `BufferGeometryUtils` を `js/vendor/` にローカル配置（`from 'three'` → `'./three.module.js'` に書き換え）。
- Character 画面に「アバター編集 / 3Dモデル（試験）」の表示切替を追加。切替時は不要な方の WebGL 描画ループを停止。
- 新モジュール `js/render/model_preview.js`
  - 3D表示・ドラッグで360°回転・ピンチ／ホイールでズーム・ダブルタップ／ボタンで正面リセット
  - 読み込み進捗（%）と成否のステータス表示、WebGL 不可端末向けのフォールバック文言
  - `inspectGltf()` で構造を実測：メッシュ数 / 三角形数 / 頂点数 / マテリアル数 / テクスチャ数 / ボーン数 / スキニング / アニメーション数 / Morph Target と名称
  - 結果を Character 画面内の開発者向けパネル（MODEL INSPECTOR）に表示
- 実測結果（添付GLB）: メッシュ 1 / 三角形 40,000 / マテリアル 1 / テクスチャ 1 / ボーン 0 / スキニングなし / アニメーション 0 / Morph Target なし
- **試合中のキャラクターは従来の3Dアバターのまま**。プレイヤー表示・スイング・シャトル物理・AI対戦は無変更。
- localStorage は既存キーをそのまま使用（削除・初期化なし）。
- Service Worker を 1.6.0 に更新。GLB と新規JSをプリキャッシュし、旧キャッシュは activate で削除。
- 追加検証: `tools/model-check.mjs`（GLB実測値・配線・PWA登録の静的検証）。

## [1.4.0] - 2026-12-11

### Added
- Three.js による実 3D アバタークリエイター（Character 画面を全面刷新）
- 顔10種 / 目10種 / 髪型15種 / 髪色10色 / 肌5段階 / 体格4種 / ユニフォーム10×10×10（色変更可）/ ラケット5種
- 360° プレビュー（ドラッグ・ピンチ・ダブルタップ・自動回転）
- アニメーション13種（Idle / Walk / Run / Ready / Forehand / Backhand / Serve / Drive / Drop / Clear / Smash / Victory / Defeat）
- 身長 160〜200cm の反映と体格補正（Athletic を追加）
- 試合中（Play / Training）の選手を 3D 描画（WebGL 不可時は 2D フォールバック）
- `?screen=character` ディープリンク

### Changed
- アバター保存形式を拡張（eyeType / skinTone / uniform / racket）。旧 v1.3.0 セーブは自動移行
- サービスワーカーのキャッシュを v1.4.0 に更新（three.js をプリキャッシュ）

### Fixed
- 3D プレビューの初期化メッセージが描画に重なる問題

## [1.3.0]

- アバター編集（Canvas 2D の簡易プレビュー）、体格・身長の能力補正
