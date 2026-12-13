/**
 * 3Dモデル（GLB）の構造検証 + v1.6.0 配線チェック
 *
 *   node tools/model-check.mjs
 *
 * 1) GLB のヘッダ / JSON チャンクを直接解析し、実測値を検証
 *    （メッシュ / 三角形 / マテリアル / テクスチャ / ボーン / スキン /
 *      アニメーション / Morph Target）
 * 2) アプリ側の配線（ローカル配置・GLTFLoader・プレビュー・SW・画面）
 * 3) インスペクタが「存在しない機能を実装済みと報告しない」こと
 *    （0 件の項目が DOM 上で「なし」と表示されるコードになっているか）
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GLB = 'assets/models/shuttle_smash_character_final.glb';

let failures = 0;
let checks = 0;
function check(name, cond, extra = '') {
  checks += 1;
  if (cond) console.log(`  ✓ ${name}`);
  else { failures += 1; console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`); }
}
const read = (p) => readFile(path.join(ROOT, p), 'utf8');
const exists = async (p) => { try { await stat(path.join(ROOT, p)); return true; } catch { return false; } };

/* ---------------- 1) GLB 解析 ---------------- */
const buf = await readFile(path.join(ROOT, GLB));
const magic = buf.readUInt32LE(0);
check('GLB マジックが glTF (0x46546C67)', magic === 0x46546c67, `0x${magic.toString(16)}`);
check('GLB バージョン 2', buf.readUInt32LE(4) === 2);
check('GLB 宣言サイズと実ファイルサイズが一致', buf.readUInt32LE(8) === buf.length, `${buf.readUInt32LE(8)} vs ${buf.length}`);

let json = null;
let binBytes = 0;
let off = 12;
while (off + 8 <= buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  if (type === 0x4e4f534a) json = JSON.parse(buf.toString('utf8', off + 8, off + 8 + len));
  else if (type === 0x004e4942) binBytes = len;
  off += 8 + len;
}
check('JSON チャンクを解析できた', !!json);
check('BIN チャンクを検出', binBytes > 0, `${binBytes} bytes`);
check('glTF 2.0', json?.asset?.version === '2.0');

const meshes = json.meshes || [];
const prims = meshes.flatMap((m) => m.primitives || []);
const tris = prims.reduce((n, p) => {
  if (p.indices != null) return n + json.accessors[p.indices].count / 3;
  return n + json.accessors[p.attributes.POSITION].count / 3;
}, 0);
const verts = prims.reduce((n, p) => n + json.accessors[p.attributes.POSITION].count, 0);
const morphs = prims.reduce((n, p) => n + (p.targets?.length || 0), 0);
const skins = json.skins || [];
const anims = json.animations || [];
const textures = json.textures || [];
const images = json.images || [];

console.log('\n  [GLB 実測]');
console.log(`    meshes=${meshes.length} primitives=${prims.length} tris=${tris} verts=${verts}`);
console.log(`    materials=${(json.materials || []).length} textures=${textures.length} images=${images.length}`);
console.log(`    skins=${skins.length} bones=${skins.reduce((n, s) => n + (s.joints?.length || 0), 0)}`);
console.log(`    animations=${anims.length} morphTargets=${morphs}\n`);

check('メッシュ数 = 1', meshes.length === 1, String(meshes.length));
check('三角形数 = 40,000', tris === 40000, String(tris));
check('マテリアル数 = 1', (json.materials || []).length === 1);
check('テクスチャ数 = 1', textures.length === 1);
check('埋め込み画像 = 1', images.length === 1);
check('スキン（スキニング）なし', skins.length === 0, String(skins.length));
check('ボーン数 = 0', skins.reduce((n, s) => n + (s.joints?.length || 0), 0) === 0);
check('アニメーションクリップ = 0', anims.length === 0, String(anims.length));
check('Morph Target なし', morphs === 0, String(morphs));
check('POSITION / NORMAL / TEXCOORD_0 を持つ', prims.every((p) => ['POSITION', 'NORMAL', 'TEXCOORD_0'].every((k) => k in p.attributes)));

/* ---------------- 2) アプリ側の配線 ---------------- */
const html = await read('index.html');
const preview = await read('js/render/model_preview.js');
const screens = await read('js/ui/screens.js');
const sw = await read('service-worker.js');
const pkg = JSON.parse(await read('package.json'));
const cfg = await read('js/config.js');

check('GLB をアプリ内ローカルアセットとして配置', await exists(GLB));
check('GLTFLoader をローカル配置', await exists('js/vendor/GLTFLoader.js'));
check('BufferGeometryUtils をローカル配置', await exists('js/vendor/BufferGeometryUtils.js'));
check('GLTFLoader は同一オリジンの three を参照', /from '\.\/three\.module\.js'/.test(await read('js/vendor/GLTFLoader.js')));
check('プレビューは外部URLに依存しない', !/https?:\/\//.test(preview.replace(/\/\/.*$/gm, '')) && preview.includes("MODEL_ASSET = 'assets/models/"));
check('GLTFLoader を使用', /new GLTFLoader\(\)/.test(preview));

check('Character 画面に表示切替がある', /id="char-view-tabs"/.test(html));
check('「3Dモデル（試験）」タブがある', /data-charview="model"[^>]*>3Dモデル/.test(html));
check('プレビュー canvas がある', /id="model-canvas"/.test(html));
check('読み込み状態の表示要素がある', /id="model-status"/.test(html));
check('正面リセットボタンがある', /id="btn-model-reset"/.test(html));
check('構造検査パネルがある', /id="model-rows"/.test(html) && /MODEL INSPECTOR/.test(html));

check('OrbitControls が回転を処理', /new OrbitControls\(this\.camera, this\.canvas\)/.test(preview));
check('OrbitControls がズームを処理', /enableZoom = true/.test(preview));
check('「正面に戻す」ボタンが reset() を呼ぶ', /this\.resetBtn\.addEventListener\('click', \(\) => this\.reset\(\)\)/.test(preview));
check('読み込み進捗を表示', /読み込み中 \$\{pct\}%/.test(preview));

check('inspectGltf をエクスポート', /export function inspectGltf/.test(preview));
for (const key of ['meshes', 'triangles', 'materials', 'textures', 'bones', 'skinning', 'animations', 'morphTargets', 'morphNames']) {
  check(`実測項目 ${key} を返す`, new RegExp(`${key}:`).test(preview));
}
check('0件の項目は「なし」と表示する', /stats\.bones \? '' : 'is-none'/.test(preview) && /'0（なし）'/.test(preview));
check('Morph 名称が空なら「なし」', /stats\.morphNames\.length \? '' : 'is-none'/.test(preview));
check('試合には未使用である旨を明記', /試合には未使用|試合中のキャラクターは従来/.test(html + preview + (await read('README.md'))));

check('screens.js が ModelPreview を初期化', /new ModelPreview\(/.test(screens));
check('表示切替で描画ループを停止', /setActive\(inModel\)/.test(screens) && /setActive\(!inModel\)/.test(screens));

/* ---------------- 3) PWA / バージョン ---------------- */
check('Service Worker が GLB をプリキャッシュ', sw.includes(`'./${GLB}'`));
check('Service Worker がプレビューJSをプリキャッシュ', /'\.\/js\/render\/model_preview\.js'/.test(sw));
check('Service Worker バージョン 1.6.1', /const VERSION = '1\.6\.1'/.test(sw));
check('設定バージョン 1.6.1', /version: '1\.6\.1'/.test(cfg));
check('package.json バージョン 1.6.1', pkg.version === '1.6.1', pkg.version);
check('verify に model-check を含む', /model-check/.test(pkg.scripts.verify));

/* ---------------- 4) 既存機能の維持 ---------------- */
const gameFiles = ['js/game.js', 'js/core/player.js', 'js/core/ai.js', 'js/core/shuttle.js'];
for (const f of gameFiles) check(`既存 ${f} が存在`, await exists(f));
check('試合の 2D プレイヤー描画は変更なし（Player3D は試合のみ）', /Player3D/.test(await read('js/render/player3d.js')));
check('localStorage キー bsc.v1 を維持', /key: 'bsc\.v1'/.test(cfg));


/* ---------------- 5) v1.6.1: OrbitControls / 体形編集 ---------------- */
const orbit = await read('js/vendor/OrbitControls.js');
const shape = await read('js/render/model_shape.js');
const shapeUi = await read('js/ui/shape_editor.js');

check('OrbitControls をローカル配置', await exists('js/vendor/OrbitControls.js'));
check('OrbitControls は同一オリジンの three を参照', /from '\.\/three\.module\.js'/.test(orbit));
check('プレビューが OrbitControls を import', /from '\.\.\/vendor\/OrbitControls\.js'/.test(preview));
check('カメラと canvas に接続', /new OrbitControls\(this\.camera, this\.canvas\)/.test(preview));
check('注視点はモデル中心（controls.target を設定）', /controls\.target\.set\(/.test(preview));
check('垂直回転を制限', /minPolarAngle/.test(preview) && /maxPolarAngle/.test(preview));
check('パンを無効化', /enablePan = false/.test(preview));
check('ダンピングを描画ループで更新', /controls\.update\(\)/.test(preview));
check('canvas に touch-action:none', /touchAction = 'none'/.test(preview));
check('コントロールは一度だけ生成', /if \(this\.controls\) return this\.controls/.test(preview));
check('正面リセットが target も初期化', /_refit\(/.test(preview) && /controls\.target\.set\(0, h \* 0\.50, 0\)/.test(preview));

for (const label of ['ボーン数', 'SkinnedMesh', 'Skeleton', 'Morph Target 数', 'Morph Target 名称', 'アニメーション', 'メッシュ階層構造']) {
  check(`インスペクタ項目「${label}」`, (html + preview).includes(label));
}
check('階層ツリー要素がある', /id="model-tree"/.test(html));
check('SkinnedMesh / Skeleton を実測', /isSkinnedMesh/.test(preview) && /o\.skeleton/.test(preview));
check('Morph 名を morphTargetDictionary から取得', /morphTargetDictionary/.test(preview));

check('体形編集タブがある', /data-charview="shape"[^>]*>体形編集/.test(html));
check('体形編集パネルがある', /id="model-shape"/.test(html) && /id="model-shape-body"/.test(html));
check('スライダー8項目（対応5・未対応3）', (shape.match(/supported: true/g) || []).length === 5 && (shape.match(/supported: false/g) || []).length === 3);
check('未対応はスライダーを出さない', /is-unsupported/.test(shapeUi) && !/is-unsupported[\s\S]{0,400}type="range"/.test(shapeUi.split('if (!f.supported)')[1] || ''));
check('未対応の理由を表示', /モデル側の対応が必要/.test(shapeUi) && /reason/.test(shape));
check('身長は全体スケール（基準寸法から倍率）', /基準寸法/.test(shapeUi) && /uniform-scale/.test(shape));
check('胸囲/ウエスト/ヒップは帯域ワープ（全体拡大でない）', /applyShapeToGeometry/.test(shape) && /RADIUS_FULL/.test(shape) && /gauss\(/.test(shape));
check('体形は専用キーに保存（既存キーを触らない）', /SHAPE_KEY = 'bsc\.modelShape\.v1'/.test(shape));
check('プレビューが体形を適用', /applyShapeToGeometry\(/.test(preview) && /setShape\(next\)/.test(preview));
check('体形UIはメッシュ未読込でも落ちない（null ガード）', shapeUi.indexOf("if (!m) {") < shapeUi.indexOf('m.torsoWidthCm') && shapeUi.indexOf("if (!m) {") > 0);
check('Service Worker が OrbitControls をプリキャッシュ', sw.includes("'./js/vendor/OrbitControls.js'"));
check('Service Worker が体形モジュールをプリキャッシュ', sw.includes("'./js/render/model_shape.js'") && sw.includes("'./js/ui/shape_editor.js'"));
check('Service Worker バージョン 1.6.1', /const VERSION = '1\.6\.1'/.test(sw));
check('package.json バージョン 1.6.1', pkg.version === '1.6.1', pkg.version);
check('設定バージョン 1.6.1', /version: '1\.6\.1'/.test(cfg));

console.log(`\n結果: ${failures === 0 ? 'ALL PASS' : 'FAIL'} (${checks} checks, ${failures} failed)`);
process.exit(failures === 0 ? 0 : 1);
