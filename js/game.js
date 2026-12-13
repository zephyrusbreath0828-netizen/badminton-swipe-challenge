/**
 * ゲーム本体（状態機械 / ラリー進行 / スコア） v1.6.2
 * ------------------------------------------------------------------
 * v1.6.2: スイングはアニメーションのコンタクトフレームで判定する。
 *   スワイプ → スイング開始（シャトルの到達点にラケットを合わせる）
 *   → コンタクトフレームでラケットフェイスとシャトルの距離を実測
 *   → 接触していればフェイス位置から打球、離れていれば空振り
 * 描画と判定は同じ FK なので、アニメと打球判定がズレない。
 */
import { CONFIG } from './config.js';
import { Camera } from './core/camera.js';
import { Shuttle } from './core/shuttle.js';
import { Player } from './core/player.js';
import { AI } from './core/ai.js';
import { Effects } from './core/effects.js';
import { resolveServe, resolvePlayerShot } from './core/shot.js';
import { clamp, rand, chance } from './core/math.js';
import { deriveAbilities, effectiveModifiers, BASE_ABILITIES } from './core/training.js';
import { shotTiming } from './render/chibi/poses.js';

const COURT = CONFIG.court;

/** ラケットのフェイスとシャトルの接触許容距離（m） */
export const CONTACT_REACH = 0.85;
/** 打点として狙える最大高さ（リグの物理リーチ） */
export const CONTACT_MAX_Y = 2.12;

/** プレイヤーが立ってよい横方向の限界（シングルスサイドライン 2.59m の内側） */
const COURT_HALF_X = 1.85;

export class Game {
  constructor({ settings, audio, storage } = {}) {
    this.camera = new Camera();
    this.shuttle = new Shuttle();
    this.player = new Player(settings?.handedness || 'right');
    this.ai = new AI(settings?.difficulty || 'normal');
    this.effects = new Effects();
    this.audio = audio || null;
    this.storage = storage || null;

    this.abilities = BASE_ABILITIES;
    this.mods = effectiveModifiers(0, BASE_ABILITIES);
    this.training = false;

    this.phase = 'home';
    this.paused = false;
    this.demo = true;
    this.phaseTimer = 0;
    this.pending = null;
    this.time = 0;
    this.hitCooldown = 0;
    this.canHit = false;
    this.result = null;
    this.lastShot = null;
    this.lastShotAt = 0;
    this.swipeTrail = [];
    this.shake = { x: 0, y: 0 };

    this.pendingHit = null;     // スイング進行中
    this.pendingStart = null;   // スイング開始待ち（打点まで時間を合わせる）
    this.pendingServe = null;
    this.pendingAIShot = null;
    this.lastContact = null;    // 直近の接触情報（検証・UI 用）

    this.listeners = {};
    this.resetRun();
  }

  on(evt, fn) {
    (this.listeners[evt] ||= []).push(fn);
    return this;
  }

  emit(evt, data) {
    const list = this.listeners[evt];
    if (!list) return;
    for (const fn of list) {
      try { fn(data); } catch (e) { /* UIエラーでゲームを止めない */ }
    }
  }

  setAbilities(abilities) {
    this.abilities = abilities || BASE_ABILITIES;
    this.refreshMods();
    return this.abilities;
  }

  refreshMods() {
    this.mods = effectiveModifiers(this.rally, this.abilities);
    this.player.setAbilities({ speedMul: this.mods.speedMul, reachMul: this.mods.reachMul });
    this.player.setFatigue(this.mods.fatigue);
    return this.mods;
  }

  setSettings(settings) {
    if (!settings) return;
    if (settings.handedness) this.player.setHandedness(settings.handedness);
    if (settings.difficulty) this.ai.setDifficulty(settings.difficulty);
    this.ai.handedness = settings.handedness === 'right' ? 'left' : 'right';
  }

  /* ------------------------------------------------------------------ */
  /* 進行                                                                */
  /* ------------------------------------------------------------------ */
  resetRun() {
    this.score = 0;
    this.level = 1;
    this.rally = 0;
    this.maxRally = 0;
    this.smashes = 0;
    this.returns = 0;
    this.winners = 0;
    this.hitCooldown = 0;
    this.pendingHit = null;
    this.pendingStart = null;
    this.pendingServe = null;
    this.pendingAIShot = null;
    this.lastContact = null;
    this.effects.clear();
    this.player.reset();
    this.ai.reset(1);
    this.shuttle.reset();
    this.result = null;
    this.lastShot = null;
  }

  startDemo() {
    this.resetRun();
    this.demo = true;
    this.paused = false;
    this.phase = 'home';
    this.phaseTimer = 0;
    this.beginServe();
  }

  startRun() {
    this.resetRun();
    this.training = false;
    this.demo = false;
    this.paused = false;
    this.result = null;
    this.phase = 'serve';
    this.phaseTimer = 0;
    this.beginServe();
    this.emit('state', { phase: this.phase, demo: false });
  }

  startTraining() {
    this.resetRun();
    this.demo = false;
    this.training = true;
    this.paused = false;
    this.result = null;
    this.phase = 'serve';
    this.phaseTimer = 0;
    this.beginServe();
    this.emit('state', { phase: this.phase, demo: false, training: true });
  }

  goHome() {
    this.training = false;
    this.startDemo();
    this.emit('state', { phase: 'home', demo: true });
  }

  pause() {
    if (this.phase === 'home' || this.phase === 'result' || this.demo) return;
    this.paused = true;
    this.emit('state', { phase: this.phase, paused: true, demo: false });
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.emit('state', { phase: this.phase, paused: false, demo: false });
  }

  retry() {
    this.startRun();
  }

  get speedScale() {
    return Math.min(1 + (this.level - 1) * 0.04, 1.4);
  }

  get isPlaying() {
    return !this.demo && (this.phase === 'serve' || this.phase === 'rally' || this.phase === 'freeze');
  }

  beginServe() {
    this.phase = 'serve';
    this.phaseTimer = 0;
    this.rally = 0;
    this.pendingHit = null;
    this.pendingStart = null;
    this.pendingServe = null;
    this.player.setTarget(this.player.x * 0.6, CONFIG.player.homeZ);
    this.player.facing = 0;
    const hold = this.player.handHold();
    this.shuttle.hold(hold[0], Math.max(hold[1], 0.95), hold[2]);
    this.hitCooldown = 0;
    if (!this.demo) this.emit('state', { phase: 'serve', demo: false, training: this.training });
    this.emit('serve', {});
  }

  /* ------------------------------------------------------------------ */
  /* スワイプ入力                                                        */
  /* ------------------------------------------------------------------ */
  pushTrail(point) {
    this.swipeTrail.push({ ...point, t: this.time });
    if (this.swipeTrail.length > 40) this.swipeTrail.shift();
  }

  clearTrail() {
    this.swipeTrail.length = 0;
  }

  onSwipe(swipe) {
    if (this.paused || !swipe || !swipe.valid) return;
    if (this.phase === 'serve') {
      this.tryServe(swipe);
      return;
    }
    if (this.phase !== 'rally') return;
    this.tryHit(swipe);
  }

  /** サーブ: スワイプ → サービスモーション → コンタクトで打つ */
  tryServe(swipe) {
    const shot = resolveServe({
      swipe,
      playerX: this.player.x,
      handedness: this.player.handedness,
      speedScale: this.speedScale,
      level: this.level,
    });
    if (shot.invalid) {
      this.emit('toast', { text: shot.reason, tone: 'warn' });
      return;
    }
    if (this.pendingServe || this.player.swingActive) return;

    const yaw = 0;
    const target = [0, 0.95, 0.55];
    this.player.startSwing('serve', target, yaw);
    this.pendingServe = { shot, fired: false };
    if (this.audio) this.audio.swing();
  }

  /**
   * スワイプ → スイング開始（シャトルの到達点にラケットを合わせる）
   */
  tryHit(swipe) {
    if (this.hitCooldown > 0) return;
    if (this.pendingHit || this.player.swingActive) return;
    const s = this.shuttle;
    if (!s.inFlight || s.lastHitter === 'player') return;

    if (!this.player.canReach(s)) {
      this.player.startSwing('forehand');
      this.hitCooldown = CONFIG.input.whiffCooldown;
      if (this.audio) this.audio.swing();
      this.emit('toast', { text: '空振り…', tone: 'warn' });
      return;
    }

    const mods = this.mods || BASE_ABILITIES;
    const shot = resolvePlayerShot({
      swipe,
      contactY: s.pos.y,
      contactX: s.pos.x,
      playerX: this.player.x,
      handedness: this.player.handedness,
      speedScale: this.speedScale,
      level: this.level,
      accuracyMul: mods.accuracyMul,
      fatigue: mods.fatigue,
    });

    if (shot.type === 'smash') shot.flight *= (mods.smashFlightMul || 1);

    // 打点の高さに合わせてスイング開始を遅らせる（高いシャトルは降りてくるのを待つ）
    const timing = shotTiming(shot.type);
    const delay = timing.duration * timing.contact;
    const reach = s.predictAtHeight(1.9, 3.2);
    const wait = reach.found ? Math.max(0, reach.t - delay) : 0;
    this.hitCooldown = CONFIG.input.cooldown;
    if (wait > 0.03) {
      this.pendingStart = { shot, wait: Math.min(wait, 0.75) };
    } else {
      this.beginSwingAt(shot);
    }
    if (this.audio) this.audio.swing();
  }

  /** 予測した打点へラケットを合わせてスイング開始 */
  beginSwingAt(shot) {
    const timing = shotTiming(shot.type);
    const delay = timing.duration * timing.contact;
    const pred = this.shuttle.predictAt(delay);
    const aimY = Math.min(pred.y, CONTACT_MAX_Y);
    const dx = pred.x - this.player.x;
    const dz = pred.z - this.player.z;
    const yaw = Math.atan2(dx, dz) * 0.55;
    const localTarget = rotateY([dx, aimY, dz], -yaw);
    if (!this.player.startSwing(shot.type, localTarget, yaw)) return;
    this.pendingHit = { shot, fired: false, aim: localTarget, pred };
    this.emit('swing', { type: shot.type, aim: localTarget, yaw });
  }

  /* ------------------------------------------------------------------ */
  /* コンタクト処理                                                      */
  /* ------------------------------------------------------------------ */
  /** プレイヤーのコンタクトフレーム */
  resolvePlayerContact() {
    const ph = this.pendingHit;
    if (!ph) return;
    const frame = this.player.contactFrame();
    const s = this.shuttle;
    const d = Math.hypot(
      frame.world[0] - s.pos.x,
      frame.world[1] - s.pos.y,
      frame.world[2] - s.pos.z,
    );
    this.lastContact = {
      owner: 'player', type: ph.shot.type,
      distance: +d.toFixed(3),
      racket: frame.world.map((v) => +v.toFixed(2)),
      shuttle: [s.pos.x, s.pos.y, s.pos.z].map((v) => +v.toFixed(2)),
      time: +this.time.toFixed(2),
    };
    this.emit('contact', this.lastContact);

    if (d > CONTACT_REACH) {
      // ラケットが届いていない → 空振り
      this.pendingHit = null;
      if (this.audio) this.audio.miss();
      this.emit('toast', { text: '空振り…', tone: 'warn' });
      return;
    }

    const shot = ph.shot;
    const from = {
      x: clamp(frame.world[0], -COURT.playHalfWidth, COURT.playHalfWidth),
      y: Math.max(frame.world[1], 0.5),
      z: clamp(frame.world[2], 0.2, COURT.length - 0.2),
    };
    this.player.onHit();
    this.pendingHit = null;

    if (shot.fault) {
      this.launchShot(
        { ...shot, target: { x: s.pos.x * 0.4, z: COURT.netZ - 0.5 }, flight: 0.5 },
        from, 'player', { avoidNet: false },
      );
      if (this.audio) this.audio.miss();
      this.emit('toast', { text: shot.faultMessage, tone: 'bad' });
      return;
    }

    this.launchShot(shot, from, 'player');

    this.rally += 1;
    this.maxRally = Math.max(this.maxRally, this.rally);
    this.returns += 1;

    if (shot.type === 'smash') {
      this.smashes += 1;
      const mods = this.mods || BASE_ABILITIES;
      const smashPts = Math.round(
        (CONFIG.scoring.returnPoints + CONFIG.scoring.smashBonus) * (mods.smashScoreMul || 1),
      );
      this.addScore(smashPts, { label: 'スマッシュ成功', sub: `+${smashPts}`, tone: 'smash' });
      this.effects.addShake(1);
      if (this.audio) this.audio.hit('smash');
    } else {
      this.addScore(CONFIG.scoring.returnPoints, {
        label: shot.label, sub: `+${CONFIG.scoring.returnPoints}`, tone: 'normal',
      });
      if (this.audio) this.audio.hit(shot.type);
    }

    this.emit('shot', { ...shot, owner: 'player' });
    this.emit('rally', { rally: this.rally, maxRally: this.maxRally });
    if (this.audio) this.audio.point();
  }

  /** サーブのコンタクトフレーム */
  resolveServeContact() {
    const ps = this.pendingServe;
    if (!ps) return;
    const frame = this.player.contactFrame();
    const shot = ps.shot;
    const from = {
      x: frame.world[0],
      y: Math.max(frame.world[1], 0.55),
      z: frame.world[2],
    };
    this.pendingServe = null;
    this.player.onHit();
    this.shuttle.launch(from, { x: shot.target.x, z: shot.target.z, y: 0.06 }, shot.flight, {
      owner: 'player', type: 'serve', avoidNet: true,
    });
    this.phase = 'rally';
    this.phaseTimer = 0;
    this.rally = 0;
    this.lastContact = {
      owner: 'player', type: 'serve',
      racket: frame.world.map((v) => +v.toFixed(2)),
      shutter: 'serve',
    };
    this.emit('contact', this.lastContact);
    if (!this.demo) this.emit('state', { phase: 'rally', demo: false, training: this.training });
    this.emit('shot', { ...shot, owner: 'player', isServe: true });
    if (this.audio) this.audio.hit('serve');
  }

  launchShot(shot, from, owner, opts = {}) {
    this.effects.onShot(shot.type, from);
    this.effects.onHit(from, shot.type === 'smash');
    this.shuttle.launch(from, { x: shot.target.x, z: shot.target.z, y: 0.06 }, shot.flight, {
      owner, type: shot.type, avoidNet: opts.avoidNet !== false,
    });
    this.lastShot = shot;
    this.lastShotAt = this.time;
    this.canHit = false;
  }

  /* ------------------------------------------------------------------ */
  /* AI                                                                  */
  /* ------------------------------------------------------------------ */
  performAIShot(action) {
    this.pendingAIShot = { action, fired: false };
  }

  resolveAIContact() {
    const p = this.pendingAIShot;
    if (!p) return;
    const action = p.action;
    const frame = this.ai.contactFrame();
    const dist = Math.hypot(
      frame.world[0] - this.shuttle.pos.x,
      frame.world[1] - this.shuttle.pos.y,
      frame.world[2] - this.shuttle.pos.z,
    );
    this.lastContact = {
      owner: 'ai', type: action.type,
      distance: +dist.toFixed(3),
      racket: frame.world.map((v) => +v.toFixed(2)),
      shuttle: [this.shuttle.pos.x, this.shuttle.pos.y, this.shuttle.pos.z].map((v) => +v.toFixed(2)),
      time: +this.time.toFixed(2),
    };
    this.emit('contact', this.lastContact);
    this.pendingAIShot = null;

    // ラケットが届いていない場合は空振り（そのまま落ちて失点）
    if (dist > CONTACT_REACH * 1.35) {
      this.emit('aishot', { type: 'miss', label: '空振り', owner: 'ai' });
      return;
    }

    const from = {
      x: frame.world[0],
      y: Math.max(frame.world[1], 0.45),
      z: frame.world[2],
    };
    if (action.netFault) {
      this.shuttle.launch(from, { x: action.target.x * 0.6, z: COURT.netZ + 0.45, y: 0.4 }, 0.55, {
        owner: 'ai', type: 'clear', avoidNet: false,
      });
    } else {
      this.shuttle.launch(from, { x: action.target.x, z: action.target.z, y: 0.06 }, action.flight, {
        owner: 'ai', type: action.type, avoidNet: true,
      });
    }
    this.effects.onShot(action.type, from);
    this.effects.onHit(from, action.type === 'smash');
    if (this.audio) this.audio.hit(action.type);
    this.emit('aishot', { type: action.type, label: action.label, owner: 'ai' });
  }

  /* ------------------------------------------------------------------ */
  /* スコア                                                              */
  /* ------------------------------------------------------------------ */
  addScore(points, { label = '', sub = '', tone = 'normal' } = {}) {
    if (this.demo || this.training) return;
    this.score += points;
    this.emit('score', { points, total: this.score, label, sub, tone });
    const targetLevel = Math.floor(this.score / CONFIG.scoring.levelStep) + 1;
    while (this.level < targetLevel) {
      this.level += 1;
      this.ai.reset(this.level);
      if (this.audio) this.audio.levelUp();
      this.emit('levelup', { level: this.level });
    }
  }

  /* ------------------------------------------------------------------ */
  /* ラリー終了                                                          */
  /* ------------------------------------------------------------------ */
  endRally(kind, message, tone = 'normal') {
    if (this.phase === 'freeze') return;

    this.pendingStart = null;
    if (this.demo) {
      this.phase = 'freeze';
      this.phaseTimer = 0;
      this.pending = 'serve';
      this.emit('callout', { title: message || '', tone });
      return;
    }

    if (this.training) {
      this.phase = 'freeze';
      this.phaseTimer = 0;
      this.pending = 'serve';
      this.emit('callout', {
        title: kind === 'winner' ? 'ナイス！' : (message || '続けよう'),
        tone: kind === 'winner' ? 'good' : 'normal',
      });
      return;
    }

    if (kind === 'winner') {
      this.winners += 1;
      this.addScore(CONFIG.scoring.winnerPoints, {
        label: 'ウィナー', sub: `+${CONFIG.scoring.winnerPoints}`, tone: 'good',
      });
      if (this.audio) this.audio.point();
      this.emit('callout', { title: message || 'ウィナー！', sub: `+${CONFIG.scoring.winnerPoints}`, tone: 'good' });
      this.phase = 'freeze';
      this.phaseTimer = 0;
      this.pending = 'serve';
      return;
    }

    if (this.audio) this.audio.miss();
    this.emit('callout', { title: message || 'ラリー終了', tone: 'bad' });
    this.phase = 'freeze';
    this.phaseTimer = 0;
    this.pending = 'result';
    this.effects.addShake(0.7);
  }

  buildResult() {
    return {
      score: this.score,
      level: this.level,
      maxRally: this.maxRally,
      rally: this.maxRally,
      smashes: this.smashes,
      returns: this.returns,
      winners: this.winners,
      win: this.winners >= CONFIG.training.winWinners,
      training: false,
      date: Date.now(),
    };
  }

  finishRun() {
    if (this.training) {
      this.goHome();
      return;
    }
    this.phase = 'result';
    this.result = this.buildResult();
    this.emit('result', this.result);
    this.emit('state', { phase: 'result', demo: false });
  }

  /* ------------------------------------------------------------------ */
  /* 更新                                                                */
  /* ------------------------------------------------------------------ */
  update(dt) {
    this.time += dt;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    this.phaseTimer += dt;

    if (!this.paused && (this.phase === 'rally' || this.phase === 'serve')) {
      this.refreshMods();
    }

    if (this.paused) {
      this.effects.update(dt * 0.15);
      return;
    }

    switch (this.phase) {
      case 'home':
      case 'serve':
        this.updateServe(dt);
        break;
      case 'rally':
        this.updateRally(dt);
        break;
      case 'freeze':
        this.updateFreeze(dt);
        break;
      case 'result':
        this.updateResult(dt);
        break;
      default:
        this.updateServe(dt);
    }

    this.effects.update(dt);
    this.canHit = this.phase === 'rally' && this.player.canReach(this.shuttle);

    if (this.swipeTrail.length) {
      const limit = this.time - CONFIG.input.trailLife;
      while (this.swipeTrail.length && this.swipeTrail[0].t < limit) this.swipeTrail.shift();
    }
  }

  updateServe(dt) {
    const p = this.player;
    p.setTarget(p.x * 0.5, CONFIG.player.homeZ);
    p.update(dt);

    // トス: 手の位置にシャトルを保持
    const hold = this.shuttle;
    if (hold.held) {
      const hand = p.handHold();
      hold.pos.x = hand[0];
      hold.pos.y = Math.max(hand[1], 0.95) + Math.sin(this.time * 2.6) * 0.02;
      hold.pos.z = hand[2];
      hold.tickHold(dt);
    }

    // サーブのコンタクト
    if (this.pendingServe && p.consumeContact()) this.resolveServeContact();

    this.ai.update(dt, hold, p, this.speedScale);

    const autoServe = this.demo ? 1.1 : 9.0;
    if (this.phaseTimer > autoServe && !this.pendingServe) {
      const fake = { len: 170, speed: 1.15, up: 1, side: 0, dx: rand(-16, 16), dy: -170, valid: true };
      this.tryServe(fake);
    }
  }

  updateRally(dt) {
    const s = this.shuttle;
    const p = this.player;

    if (s.inFlight && s.lastHitter === 'ai') {
      const pred = s.predictAtHeight(1.25, 5.5);
      const handSign = p.handedness === 'right' ? 1 : -1;
      if (pred.found) {
        p.setTarget(clamp(pred.x * 0.78 - 0.26 * handSign, -COURT_HALF_X, COURT_HALF_X), clamp(pred.z - 0.38, CONFIG.player.minZ, CONFIG.player.maxZ));
      } else {
        p.setTarget(s.pos.x, clamp(s.pos.z - 0.5, CONFIG.player.minZ, CONFIG.player.maxZ));
      }
      p.faceToward(s.pos.x, s.pos.z);
    } else {
      p.setTarget(p.x * 0.82, CONFIG.player.homeZ - 0.15);
    }
    p.update(dt);

    // スイング開始待ち → 打点に合わせて開始
    if (this.pendingStart) {
      this.pendingStart.wait -= dt;
      if (this.pendingStart.wait <= 0) {
        const ps = this.pendingStart;
        this.pendingStart = null;
        this.beginSwingAt(ps.shot);
      }
    }

    // プレイヤーのコンタクト判定
    if (this.pendingHit && p.consumeContact()) this.resolvePlayerContact();

    // AI
    const action = this.ai.update(dt, s, p, this.speedScale);
    if (action) this.performAIShot(action);
    if (this.pendingAIShot && this.ai.consumeContact()) this.resolveAIContact();

    // シャトル
    const ev = s.update(dt);
    if (ev.net) {
      if (this.audio) this.audio.net();
      this.effects.onLand({ x: s.pos.x, y: Math.max(s.pos.y, 0.2), z: s.pos.z }, '#cfe9f2');
    }
    if (ev.landed) {
      this.onLanded(ev);
      return;
    }

    // デモ: 自動スイング
    if (this.demo && this.canPlayDemoHit()) {
      const shotKind = chance(0.3) ? 'smash' : chance(0.5) ? 'clear' : 'drop';
      const fake = this.makeFakeSwipe(shotKind);
      this.tryHit(fake);
    }

    if (s.pos.z < -1.2 || s.pos.z > 15 || Math.abs(s.pos.x) > 6) {
      this.onLanded({ x: s.pos.x, z: s.pos.z, landed: true, net: false });
    }
  }

  canPlayDemoHit() {
    const s = this.shuttle;
    if (!s.inFlight || s.lastHitter === 'player') return false;
    if (this.hitCooldown > 0) return false;
    if (this.pendingHit) return false;
    if (!this.player.canReach(s)) return false;
    return s.pos.y < 2.1 && s.vel.y < 0.2;
  }

  makeFakeSwipe(kind) {
    if (kind === 'smash') return { len: 150, speed: 1.7, up: -0.9, side: 0.2, dx: 30, dy: 140, valid: true };
    if (kind === 'drive') return { len: 170, speed: 1.6, up: 0.1, side: 0.95, dx: 160, dy: 20, valid: true };
    if (kind === 'drop') return { len: 90, speed: 0.7, up: 0.98, side: 0.1, dx: 10, dy: -85, valid: true };
    return { len: 240, speed: 1.5, up: 0.97, side: 0.1, dx: 20, dy: -230, valid: true };
  }

  onLanded(ev) {
    const s = this.shuttle;
    const hitter = s.lastHitter;
    const inBounds = ev.z > 0 && ev.z < COURT.length && Math.abs(ev.x) <= COURT.halfWidth;
    const onAISide = ev.z > COURT.netZ;

    this.effects.onLand({ x: ev.x, y: 0.05, z: clamp(ev.z, 0.2, COURT.length) }, '#ffffff');
    if (this.audio && !s.netHit) this.audio.land();

    if (hitter === 'player') {
      if (onAISide && inBounds) this.endRally('winner', 'ウィナー！ AIが返せない', 'good');
      else if (!inBounds) this.endRally('fault', 'アウト…', 'bad');
      else this.endRally('fault', s.netHit ? 'ネット…' : '届かなかった…', 'bad');
    } else if (hitter === 'ai') {
      if (onAISide || !inBounds) this.endRally('winner', 'ウィナー！ AIのミス', 'good');
      else this.endRally('miss', s.netHit ? 'ネット…' : '取れなかった…', 'bad');
    } else {
      this.endRally('miss', 'ラリー終了', 'bad');
    }
  }

  updateFreeze(dt) {
    this.shuttle.update(dt);
    this.player.update(dt);
    this.ai.update(dt, this.shuttle, this.player, this.speedScale);
    if (this.phaseTimer > (this.pending === 'result' ? 1.15 : 0.8)) {
      if (this.pending === 'result') this.finishRun();
      else this.beginServe();
    }
  }

  updateResult(dt) {
    this.player.update(dt);
    this.ai.update(dt, this.shuttle, this.player, this.speedScale);
  }
}

export function rotateY(p, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
