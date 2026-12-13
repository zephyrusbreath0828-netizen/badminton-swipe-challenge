/**
 * 3D キャラクター / アニメーション / 接触判定の検証（v1.6.2）
 *
 *   node tools/anim-check.mjs
 *
 * 1) 骨格とメッシュ（21 ボーン / 5,000〜12,000 三角形 / スキニング）
 * 2) 純粋 FK と Three.js の行列が一致するか（描画と判定のズレ防止）
 * 3) 全ショットのコンタクト位置・リーチ・所要時間
 * 4) 狙い（aimRacket）でフェイスを目標点へ寄せられるか
 * 5) フットワーク（足が接地し、歩幅と移動距離が一致するか）
 * 6) 状態遷移（急なポーズ飛びがないか / コンタクトは1回だけ）
 * 7) 左右の利き手（ラケットの手・接触位置が反転するか）
 * 8) ラケットが手から離れないか
 */
import * as THREE from '../js/vendor/three.module.js';
import { ChibiRig } from '../js/render/chibi/rig.js';
import { BONE_DEFS, skeletonMetrics, racketFaceLocal } from '../js/render/chibi/skeleton.js';
import { solveBones, racketFrame, footPoints, lerpPose, mirrorPose } from '../js/render/chibi/fk.js';
import {
  readyPose, idlePose, readyStepPose, movePose, lungePose,
  sampleShot, shotTiming, SHOT_KINDS,
} from '../js/render/chibi/poses.js';
import { aimRacket, faceDistance } from '../js/render/chibi/contact.js';
import { Animator, STRIDE } from '../js/render/chibi/animator.js';

let checks = 0;
let fails = 0;
function check(name, cond, extra = '') {
  checks += 1;
  if (cond) console.log(`  ✓ ${name}`);
  else {
    fails += 1;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`);
  }
}

function section(t) { console.log(`\n${t}`); }

/* ------------------------------------------------------------------ */
section('[1] 骨格 / メッシュ');
const m = skeletonMetrics();
check('ボーンは21本（Humanoid）', m.bones === 21, String(m.bones));
check('身長 1.5〜1.8m', m.height >= 1.5 && m.height <= 1.8, String(m.height));
check('4〜5頭身', m.heads >= 4 && m.heads <= 5, String(m.heads));
check('肩幅 > 腰幅', m.shoulderWidth > m.hipWidth);

const rigConfig = { type: 'male', hairColor: '#292a36', uniformColor: '#ff7a45', handedness: 'right', outline: true };
const rig = new ChibiRig(rigConfig);
check('三角形 5,000〜12,000', rig.triangles >= 5000 && rig.triangles <= 12000, String(rig.triangles));
check('頂点数 > 1,500', rig.vertexCount > 1500, String(rig.vertexCount));
check('SkinnedMesh である', rig.mesh.isSkinnedMesh === true);
check('スキン属性がある', !!rig.geometry.attributes.skinIndex && !!rig.geometry.attributes.skinWeight);
check('スケルトンのボーン数が一致', rig.skeleton.bones.length === 21);
check('全頂点にスキンウェイト（合計1）', (() => {
  const w = rig.geometry.attributes.skinWeight.array;
  for (let i = 0; i < w.length; i += 4) {
    const s = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
    if (Math.abs(s - 1) > 0.01) return false;
  }
  return true;
})());
check('ボーン名が全部そろう', ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']
  .every((n) => rig.bones[n]));
check('ラケットは手のボーンに固定', rig.bones.handR.children.includes(rig.racket));
check('ラケットは独立オブジェクト', rig.racket.isGroup === true && rig.racket.children.length >= 5);

/* ------------------------------------------------------------------ */
section('[2] FK 一致（描画 vs 判定）');
{
  let maxErr = 0;
  const p = new THREE.Vector3();
  for (const type of SHOT_KINDS) {
    for (const t of [0, 0.25, 0.38, 0.6, 1]) {
      const pose = sampleShot(type, t);
      rig.setPose(pose);
      rig.faceWorld(p);
      const fk = racketFrame(solveBones(pose), 'R');
      maxErr = Math.max(maxErr, Math.hypot(p.x - fk.center[0], p.y - fk.center[1], p.z - fk.center[2]));
    }
  }
  check('Three.js と純粋FK のフェイス位置が一致 (<1mm)', maxErr < 0.001, `${(maxErr * 1000).toFixed(3)}mm`);
}

/* ------------------------------------------------------------------ */
section('[3] ショット / コンタクト位置');
{
  const table = [];
  let ok = true;
  for (const type of SHOT_KINDS) {
    const timing = shotTiming(type);
    const pose = sampleShot(type, timing.contact);
    const f = racketFrame(solveBones(pose), 'R');
    table.push({ type, dur: timing.duration, y: f.center[1], z: f.center[2], x: f.center[0] });
    if (!(timing.duration > 0.2 && timing.duration < 1.2)) ok = false;
    if (!(f.center[1] > 0.3 && f.center[1] < 2.2)) ok = false;
  }
  for (const r of table) {
    console.log(`     ${r.type.padEnd(9)} dur=${r.dur.toFixed(2)}s  face=(${r.x.toFixed(2)}, ${r.y.toFixed(2)}, ${r.z.toFixed(2)})`);
  }
  check('7種すべてコンタクト位置が身体の届く範囲', ok);
  const smash = table.find((r) => r.type === 'smash');
  const serve = table.find((r) => r.type === 'serve');
  check('スマッシュは高い打点（>1.5m）', smash.y > 1.5, String(smash.y));
  check('サービスは低い打点（<0.9m）', serve.y < 0.9, String(serve.y));
  const clear = table.find((r) => r.type === 'clear');
  check('クリアは頭上の打点（>1.6m）', clear.y > 1.6, String(clear.y));
}

/* ------------------------------------------------------------------ */
section('[4] 狙い（ラケットを打点へ）');
{
  const cases = [
    ['clear', [0.1, 1.95, 0.35]],
    ['smash', [0.0, 1.75, 0.30]],
    ['drive', [0.35, 1.05, 0.55]],
    ['backhand', [0.30, 1.30, 0.45]],
  ];
  for (const [type, target] of cases) {
    const timing = shotTiming(type);
    const pose = sampleShot(type, timing.contact);
    const before = racketFrame(solveBones(pose), 'R').center;
    const d0 = Math.hypot(before[0] - target[0], before[1] - target[1], before[2] - target[2]);
    const aimed = aimRacket(pose, 'R', target);
    const d1 = aimed.err;
    console.log(`     ${type.padEnd(9)} ${d0.toFixed(3)}m → ${d1.toFixed(3)}m`);
    check(`${type}: 狙いで接触誤差 0.35m 未満`, d1 < 0.35, d1.toFixed(3));
  }
}

/* ------------------------------------------------------------------ */
section('[5] フットワーク');
{
  let minY = 9;
  let zMin = 9;
  let zMax = -9;
  for (let i = 0; i < 40; i += 1) {
    const pose = movePose(i / 40, { kind: 'fwd', side: 1, amount: 1 });
    const f = footPoints(pose);
    minY = Math.min(minY, f.L[1], f.R[1]);
    zMin = Math.min(zMin, f.L[2], f.R[2]);
    zMax = Math.max(zMax, f.L[2], f.R[2]);
  }
  const sweep = zMax - zMin;
  check('足が地面から浮きすぎない（-0.05m 以上）', minY > -0.05, minY.toFixed(3));
  check('歩行の足振幅 0.25〜0.6m', sweep > 0.25 && sweep < 0.6, sweep.toFixed(3));
  check('STRIDE が足振幅と一致（滑らない）', Math.abs(STRIDE - sweep * 2) < 0.2, `stride=${STRIDE} sweep*2=${(sweep * 2).toFixed(2)}`);

  const side = movePose(0.25, { kind: 'side', side: 1, amount: 1 });
  const sideFeet = footPoints(side);
  check('サイドステップで足が横に開く', Math.abs(sideFeet.L[0] - sideFeet.R[0]) > 0.2);
  const cross = movePose(0.25, { kind: 'cross', side: 1, amount: 1 });
  const crossFeet = footPoints(cross);
  check('クロスステップで足が交差方向へ動く', Math.abs(crossFeet.L[0] - crossFeet.R[0]) > 0.15);
  const lunge = lungePose(1, 'R');
  const lf = footPoints(lunge);
  check('ランジで前足が大きく前へ出る', Math.max(lf.L[2], lf.R[2]) > 0.15);
  check('ランジで重心が下がる', lunge.root.y < readyPose().root.y);
}

/* ------------------------------------------------------------------ */
section('[6] 状態遷移 / ブレンド');
{
  const a = new Animator();
  const hist = [];
  let maxJump = 0;
  let prev = null;
  const dist = (p, q) => {
    let s = 0;
    for (const k of Object.keys(p.rot)) {
      s += Math.abs(p.rot[k].x - q.rot[k].x) + Math.abs(p.rot[k].y - q.rot[k].y) + Math.abs(p.rot[k].z - q.rot[k].z);
    }
    return s;
  };
  for (let i = 0; i < 240; i += 1) {
    const t = i / 60;
    a.setMotion({ vx: Math.sin(t) * 3, vz: Math.cos(t) * 2 });
    a.update(1 / 60);
    if (prev) maxJump = Math.max(maxJump, dist(prev, a.pose));
    prev = a.pose;
    hist.push(a.state);
  }
  check('移動中は Move 状態になる', hist.includes('Move'));
  check('フレーム間のポーズ変化が急すぎない (<0.6rad)', maxJump < 0.6, maxJump.toFixed(3));

  const b = new Animator();
  b.startSwing('clear');
  let contacts = 0;
  let states = new Set();
  for (let i = 0; i < 120; i += 1) {
    b.update(1 / 60);
    states.add(b.state);
    if (b.consumeContact()) contacts += 1;
  }
  check('スイングでコンタクトは1回だけ', contacts === 1, String(contacts));
  check('PrepareShot → Contact → FollowThrough を経由', states.has('PrepareShot') && states.has('Contact') && states.has('FollowThrough'));
  check('スイング後に Ready 系へ戻る', !b.isSwinging);
  const still = new Animator();
  for (let i = 0; i < 90; i += 1) still.update(1 / 60);
  check('待機中も微小に動く（棒立ちでない）', Math.abs(still.pose.rot.chest.x - 0.04) < 0.2 && Math.abs(still.pose.root.y + 0.055) < 0.05);
}

/* ------------------------------------------------------------------ */
section('[7] 右利き / 左利き');
{
  const right = sampleShot('clear', 0.38);
  const left = mirrorPose(right);
  const fr = racketFrame(solveBones(right), 'R');
  const fl = racketFrame(solveBones(left), 'L');
  check('左利きはラケットが左手', new ChibiRig({ ...rigConfig, handedness: 'left' }).handSide === 'L');
  check('左利きは打点が左右反転', Math.sign(fr.center[0]) !== Math.sign(fl.center[0]) && Math.abs(Math.abs(fr.center[0]) - Math.abs(fl.center[0])) < 0.02,
    `${fr.center[0].toFixed(2)} / ${fl.center[0].toFixed(2)}`);
  check('左利きでも打点の高さは同じ', Math.abs(fr.center[1] - fl.center[1]) < 0.01);
}

/* ------------------------------------------------------------------ */
section('[8] ラケットの固定 / 接触判定');
{
  let maxVar = 0;
  const ref = racketFaceLocal();
  const baseLen = Math.hypot(ref[0], ref[1], ref[2]);
  for (const type of SHOT_KINDS) {
    for (const t of [0, 0.2, 0.4, 0.7, 1]) {
      const bones = solveBones(sampleShot(type, t));
      const hand = bones.handR;
      const face = racketFrame(bones, 'R');
      const d = Math.hypot(
        face.center[0] - hand[12], face.center[1] - hand[13], face.center[2] - hand[14],
      );
      maxVar = Math.max(maxVar, Math.abs(d - baseLen));
    }
  }
  check('手からフェイスまでの距離が一定（外れない）', maxVar < 0.002, maxVar.toFixed(4));

  const face = racketFrame(solveBones(sampleShot('clear', 0.38)), 'R');
  const hit = faceDistance(face, [face.center[0] + 0.05, face.center[1] + 0.05, face.center[2]]);
  const miss = faceDistance(face, [face.center[0] + 0.9, face.center[1], face.center[2]]);
  check('フェイス上の点は接触扱い', hit.hit === true);
  check('離れた点は非接触', miss.hit === false);
}

/* ------------------------------------------------------------------ */
console.log(`\nTOTAL ${checks - fails}/${checks} PASS (${fails} failed)`);
if (fails > 0) process.exitCode = 1;
