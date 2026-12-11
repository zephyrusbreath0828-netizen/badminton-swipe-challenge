# CHANGELOG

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
