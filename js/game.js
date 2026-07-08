/* 马里奥闯关 —— 纯原生 Canvas 平台跳跃游戏主引擎 */
(() => {
  'use strict';

  // ============ 常量 ============
  const T = 32, VIEW_W = 960, VIEW_H = 480, ROWS = 15;
  const GRAV = 0.55, MAX_FALL = 13, EPS = 0.01;

  const EMPTY = 0, GROUND = 1, STONE = 2, BRICK = 3, QCOIN = 4, QMUSH = 5, USED = 6,
        PIPE_TL = 7, PIPE_TR = 8, PIPE_L = 9, PIPE_R = 10, PLAT = 11, COIN = 12;

  const CHAR2TILE = {
    'X': GROUND, '#': STONE, 'B': BRICK, '?': QCOIN, 'M': QMUSH,
    '{': PIPE_TL, '}': PIPE_TR, '[': PIPE_L, ']': PIPE_R, '~': PLAT, 'o': COIN,
  };
  const SOLIDS = new Set([GROUND, STONE, BRICK, QCOIN, QMUSH, USED, PIPE_TL, PIPE_TR, PIPE_L, PIPE_R]);

  const THEMES = {
    day: {
      skyTop: '#5cb6ff', skyBot: '#c8ecff', hillFar: '#59c265', hillNear: '#3da04c',
      cloud: 'rgba(255,255,255,0.92)', stars: false,
      ground: { top: '#4ecb52', face: '#c9713d', light: '#e0965f', dark: '#8a4b26' },
      brick: '#c25a33', brickDark: '#7d3a1f',
      stone: '#b9c0cc', stoneDark: '#7c8496',
      pipe: '#3fae4b', pipeLight: '#83e08d', pipeDark: '#256e2e',
    },
    night: {
      skyTop: '#0b1240', skyBot: '#35509e', hillFar: '#26356b', hillNear: '#1a2650',
      cloud: 'rgba(205,220,255,0.28)', stars: true,
      ground: { top: '#8fb2ff', face: '#5f74b8', light: '#7e94d8', dark: '#3c4c85' },
      brick: '#a05f88', brickDark: '#5f3651',
      stone: '#97a0b8', stoneDark: '#5f687f',
      pipe: '#2f9e8f', pipeLight: '#6fd8c8', pipeDark: '#1d6459',
    },
    dusk: {
      skyTop: '#4a1e63', skyBot: '#ff9a4a', hillFar: '#6e3a72', hillNear: '#4a2450',
      cloud: 'rgba(255,200,160,0.55)', stars: true,
      ground: { top: '#e0c078', face: '#a86a3e', light: '#cf9058', dark: '#6e4226' },
      brick: '#b05a3a', brickDark: '#6e3620',
      stone: '#a89aa2', stoneDark: '#6c5f66',
      pipe: '#7f9a3a', pipeLight: '#b8d878', pipeDark: '#4e6420',
    },
  };

  // ============ 画布 ============
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // ============ 输入 ============
  const input = { left: false, right: false, jump: false, run: false, down: false };
  let jumpBuffer = 0;

  function onKey(e, down) {
    let handled = true;
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': input.left = down; break;
      case 'ArrowRight': case 'KeyD': input.right = down; break;
      case 'ArrowDown': case 'KeyS': input.down = down; break;
      case 'ShiftLeft': case 'ShiftRight': input.run = down; break;
      case 'Space': case 'ArrowUp': case 'KeyW':
        if (down && !input.jump) jumpBuffer = 7;
        input.jump = down;
        break;
      case 'KeyP':
        if (down && (state === 'play')) { paused = !paused; GameAudio.play('pause'); }
        break;
      case 'KeyM':
        if (down) { GameAudio.ensure(); GameAudio.toggleMute(); }
        break;
      case 'KeyR':
        if (down && state === 'play') loadLevel(levelIndex);
        break;
      case 'Enter':
        if (down) onConfirm();
        break;
      default: handled = false;
    }
    if (handled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  }
  addEventListener('keydown', e => { GameAudio.ensure(); onKey(e, true); });
  addEventListener('keyup', e => onKey(e, false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'play') paused = true;
  });

  function onConfirm() {
    if (state === 'title') newGame();
    else if (state === 'gameover' || state === 'win') { GameAudio.stopMusic(); state = 'title'; loadLevel(0, true); state = 'title'; }
    else if (state === 'clear' && clearPhase === 2 && clearT > 40) advanceLevel();
  }

  // ============ 全局状态 ============
  let state = 'title'; // title | intro | play | clear | gameover | win
  let paused = false;
  let levelIndex = 0;
  let score = 0, coins = 0, lives = 3;
  let hiscore = 0;
  try { hiscore = +localStorage.getItem('maliao.hiscore') || 0; } catch (e) {}
  let time = 0, frame = 0, introT = 0;
  let clearPhase = 0, clearT = 0, clearBonus = 0;
  let level = null, player = null;
  let enemies = [], items = [], particles = [], popups = [], coinPops = [];
  let bumps = new Map();
  let cam = 0;

  function saveHiscore() {
    if (score > hiscore) {
      hiscore = score;
      try { localStorage.setItem('maliao.hiscore', String(hiscore)); } catch (e) {}
    }
  }

  // ============ 关卡解析与加载 ============
  function parseLevel(def) {
    const W = Math.max(...def.rows.map(r => r.length));
    const grid = [];
    const enemyDefs = [];
    let spawn = { x: 3 * T, y: 12 * T };
    let flagC = W - 5;
    for (let r = 0; r < ROWS; r++) {
      const row = new Array(W).fill(EMPTY);
      const src = def.rows[r] || '';
      for (let c = 0; c < W; c++) {
        const ch = src[c] || ' ';
        if (ch in CHAR2TILE) row[c] = CHAR2TILE[ch];
        else if (ch === '@') spawn = { x: c * T + 5, y: (r + 1) * T - 30 };
        else if (ch === 'E') enemyDefs.push({ type: 'goomba', c, r });
        else if (ch === 'S') enemyDefs.push({ type: 'spiky', c, r });
        else if (ch === 'g') flagC = c;
      }
      grid.push(row);
    }
    return {
      grid, W, enemyDefs, spawn, flagC,
      flagPx: flagC * T + 16,
      castleC: flagC + 5,
      name: def.name, time: def.time,
      theme: THEMES[def.theme] || THEMES.day,
    };
  }

  function makePlayer(spawn) {
    return {
      x: spawn.x, y: spawn.y, w: 22, h: 30, vx: 0, vy: 0,
      big: false, onGround: false, face: 1, invuln: 0, dying: false,
      animT: 0, coyote: 0, stompChain: 0, prevY: spawn.y, alpha: 1, isPlayer: true,
    };
  }

  function loadLevel(i) {
    levelIndex = i;
    level = parseLevel(LEVELS[i]);
    player = makePlayer(level.spawn);
    enemies = level.enemyDefs.map(d => ({
      type: d.type,
      x: d.c * T + 3, y: (d.r + 1) * T - (d.type === 'spiky' ? 24 : 26),
      w: 26, h: d.type === 'spiky' ? 24 : 26,
      vx: -(d.type === 'spiky' ? 0.85 : 0.65), vy: 0,
      onGround: false, dead: false, deadT: 0, gone: false, active: false,
      turnAtEdge: d.type === 'spiky', hitWall: false,
    }));
    items = []; particles = []; popups = []; coinPops = [];
    bumps = new Map();
    cam = 0;
    time = level.time;
    paused = false;
    clearPhase = 0; clearT = 0; clearBonus = 0;
    GameAudio.stopMusic();
    state = 'intro';
    introT = 0;
  }

  function newGame() {
    score = 0; coins = 0; lives = 3;
    loadLevel(0);
  }

  function advanceLevel() {
    if (levelIndex + 1 < LEVELS.length) loadLevel(levelIndex + 1);
    else { saveHiscore(); GameAudio.stopMusic(); GameAudio.play('win'); state = 'win'; }
  }

  // ============ 瓦片与碰撞 ============
  function tileAt(c, r) {
    if (r < 0 || r >= ROWS) return EMPTY;
    if (c < 0 || c >= level.W) return STONE; // 关卡左右边界视为墙
    return level.grid[r][c];
  }
  const isSolid = t => SOLIDS.has(t);

  function moveX(e) {
    e.x += e.vx;
    const r0 = Math.floor((e.y + EPS) / T), r1 = Math.floor((e.y + e.h - EPS) / T);
    if (e.vx > 0) {
      const c = Math.floor((e.x + e.w - EPS) / T);
      for (let r = r0; r <= r1; r++) {
        if (isSolid(tileAt(c, r))) { e.x = c * T - e.w - EPS; e.hitWall = true; break; }
      }
    } else if (e.vx < 0) {
      const c = Math.floor((e.x + EPS) / T);
      for (let r = r0; r <= r1; r++) {
        if (isSolid(tileAt(c, r))) { e.x = (c + 1) * T + EPS; e.hitWall = true; break; }
      }
    }
    if (e.x < 0) { e.x = 0; e.hitWall = true; }
    const maxX = level.W * T - e.w;
    if (e.x > maxX) { e.x = maxX; e.hitWall = true; }
  }

  function moveY(e) {
    const prevBottom = e.y + e.h;
    e.y += e.vy;
    e.onGround = false;
    const c0 = Math.floor((e.x + EPS) / T), c1 = Math.floor((e.x + e.w - EPS) / T);
    if (e.vy >= 0) {
      const r = Math.floor((e.y + e.h - EPS) / T);
      for (let c = c0; c <= c1; c++) {
        const t = tileAt(c, r);
        if (isSolid(t) || (t === PLAT && prevBottom <= r * T + 2)) {
          e.y = r * T - e.h - EPS;
          e.vy = 0;
          e.onGround = true;
          break;
        }
      }
    } else {
      const r = Math.floor((e.y + EPS) / T);
      let best = -1, bestOv = 0;
      for (let c = c0; c <= c1; c++) {
        if (isSolid(tileAt(c, r))) {
          const ov = Math.min(e.x + e.w, (c + 1) * T) - Math.max(e.x, c * T);
          if (ov > bestOv) { bestOv = ov; best = c; }
        }
      }
      if (best >= 0) {
        e.y = (r + 1) * T + EPS;
        e.vy = 0;
        if (e.isPlayer) bumpBlock(best, r);
      }
    }
  }

  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  // ============ 方块交互 ============
  function addCoin(points, x, y) {
    coins++;
    score += points;
    if (coins >= 100) {
      coins -= 100; lives++;
      GameAudio.play('oneup');
      popups.push({ x, y: y - 10, text: '1UP!', t: 0, color: '#7dff7d' });
    }
  }

  function bumpBlock(c, r) {
    const t = level.grid[r][c];
    const key = c + ',' + r;
    const bx = c * T + T / 2, by = r * T;
    if (t === BRICK) {
      if (player.big) {
        level.grid[r][c] = EMPTY;
        score += 50;
        GameAudio.play('brick');
        for (let i = 0; i < 6; i++) {
          particles.push({
            x: bx, y: by + 16,
            vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 7 - 2,
            life: 40, size: 7, color: level.theme.brick, grav: true,
          });
        }
      } else {
        bumps.set(key, 10);
        GameAudio.play('bump');
      }
    } else if (t === QCOIN) {
      level.grid[r][c] = USED;
      bumps.set(key, 10);
      coinPops.push({ x: bx, y: by - 6, vy: -7.5, t: 0 });
      addCoin(200, bx, by);
      popups.push({ x: bx, y: by - 20, text: '+200', t: 0, color: '#ffe07d' });
      GameAudio.play('coin');
    } else if (t === QMUSH) {
      level.grid[r][c] = USED;
      bumps.set(key, 10);
      items.push({
        type: 'mush', x: c * T + 4, y: r * T - 6, targetY: r * T - 24,
        w: 24, h: 24, vx: 0.9, vy: 0, state: 'rise', hitWall: false,
      });
      GameAudio.play('sprout');
    } else if (isSolid(t)) {
      GameAudio.play('bump');
    }
  }

  // ============ 玩家 ============
  function grow() {
    if (!player.big) {
      player.big = true;
      player.y -= 28; player.h = 58;
      player.invuln = 30;
      GameAudio.play('power');
    }
    score += 1000;
    popups.push({ x: player.x + 11, y: player.y - 12, text: '+1000', t: 0, color: '#ffb0e0' });
  }

  function playerHit() {
    const p = player;
    if (p.invuln > 0 || p.dying) return;
    if (p.big) {
      p.big = false;
      p.h = 30; p.y += 28;
      p.invuln = 110;
      GameAudio.play('shrink');
    } else {
      killPlayer(false);
    }
  }

  function killPlayer(fell) {
    const p = player;
    if (p.dying) return;
    p.dying = true;
    p.vy = fell ? 2 : -11;
    p.vx = 0;
    GameAudio.stopMusic();
    GameAudio.play('die');
  }

  function afterDeath() {
    lives--;
    if (lives < 0) {
      saveHiscore();
      state = 'gameover';
    } else {
      loadLevel(levelIndex);
    }
  }

  function updatePlayer() {
    const p = player;
    p.prevY = p.y;

    if (p.dying) {
      p.vy = Math.min(p.vy + GRAV * 0.7, MAX_FALL);
      p.y += p.vy;
      if (p.y > ROWS * T + 260) afterDeath();
      return;
    }

    const acc = p.onGround ? 0.42 : 0.3;
    const maxSpd = input.run ? 4.8 : 3.0;
    if (input.left) { p.vx -= acc; p.face = -1; }
    else if (input.right) { p.vx += acc; p.face = 1; }
    else if (p.onGround) { p.vx *= 0.8; if (Math.abs(p.vx) < 0.1) p.vx = 0; }
    if (p.vx > maxSpd) p.vx = Math.max(maxSpd, p.vx * 0.94);
    if (p.vx < -maxSpd) p.vx = Math.min(-maxSpd, p.vx * 0.94);

    p.coyote = p.onGround ? 7 : Math.max(0, p.coyote - 1);
    if (jumpBuffer > 0) jumpBuffer--;
    if (jumpBuffer > 0 && p.coyote > 0) {
      p.vy = -12.4;
      p.coyote = 0; jumpBuffer = 0;
      p.onGround = false;
      GameAudio.play('jump');
    }
    if (!input.jump && p.vy < -4.5) p.vy = -4.5; // 松开跳跃 → 小跳

    p.vy = Math.min(p.vy + GRAV, MAX_FALL);
    p.hitWall = false;
    moveX(p);
    moveY(p);
    if (p.onGround) p.stompChain = 0;

    if (p.invuln > 0) p.invuln--;
    p.animT += Math.abs(p.vx);

    // 吃场景金币
    const c0 = Math.floor((p.x + EPS) / T), c1 = Math.floor((p.x + p.w - EPS) / T);
    const r0 = Math.floor((p.y + EPS) / T), r1 = Math.floor((p.y + p.h - EPS) / T);
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(level.W - 1, c1); c++) {
        if (level.grid[r][c] === COIN) {
          level.grid[r][c] = EMPTY;
          addCoin(100, c * T + 16, r * T);
          GameAudio.play('coin');
          for (let i = 0; i < 4; i++) {
            particles.push({
              x: c * T + 16, y: r * T + 16,
              vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3,
              life: 18, size: 3, color: '#ffe07d', grav: false,
            });
          }
        }
      }
    }

    // 掉坑
    if (p.y > ROWS * T + 40) killPlayer(true);

    // 碰旗杆过关
    if (state === 'play' && p.x + p.w > level.flagPx - 4) startClear();
  }

  // ============ 敌人与道具 ============
  function updateEnemy(e) {
    if (e.gone) return;
    if (!e.active) {
      if (e.x < cam + VIEW_W + 96) e.active = true;
      else return;
    }
    if (e.dead) { e.deadT++; if (e.deadT > 30) e.gone = true; return; }

    e.vy = Math.min(e.vy + GRAV, MAX_FALL);
    if (e.turnAtEdge && e.onGround) {
      const aheadC = e.vx > 0 ? Math.floor((e.x + e.w + 2) / T) : Math.floor((e.x - 2) / T);
      const belowR = Math.floor((e.y + e.h + 4) / T);
      const t = tileAt(aheadC, belowR);
      if (!isSolid(t) && t !== PLAT) e.vx = -e.vx;
    }
    e.hitWall = false;
    moveX(e);
    if (e.hitWall) e.vx = -e.vx;
    moveY(e);
    if (e.y > ROWS * T + 80) e.gone = true;

    // 与玩家互动
    const p = player;
    if (!p.dying && state === 'play' && overlap(p, e)) {
      const fromAbove = p.vy > 0.5 && (p.prevY + p.h) <= e.y + 10;
      if (fromAbove && e.type === 'goomba') {
        e.dead = true; e.deadT = 0;
        p.vy = input.jump ? -11.5 : -7.5;
        p.y = e.y - p.h - 1;
        const pts = 100 * Math.pow(2, Math.min(p.stompChain, 4));
        p.stompChain++;
        score += pts;
        popups.push({ x: e.x + e.w / 2, y: e.y - 8, text: '+' + pts, t: 0, color: '#fff' });
        GameAudio.play('stomp');
      } else {
        playerHit();
      }
    }
  }

  function enemyPairs() {
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (a.gone || a.dead || !a.active) continue;
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (b.gone || b.dead || !b.active) continue;
        if (overlap(a, b)) {
          const av = a.vx, bv = b.vx;
          if (Math.sign(av) !== Math.sign(bv) || Math.abs(a.x - b.x) < 20) {
            a.vx = -av; b.vx = -bv;
            if (a.x < b.x) { a.x -= 2; b.x += 2; } else { a.x += 2; b.x -= 2; }
          }
        }
      }
    }
  }

  function updateItem(it) {
    if (it.state === 'rise') {
      it.y -= 0.8;
      if (it.y <= it.targetY) { it.y = it.targetY; it.state = 'walk'; }
    } else {
      it.vy = Math.min(it.vy + GRAV, MAX_FALL);
      it.hitWall = false;
      moveX(it);
      if (it.hitWall) it.vx = -it.vx;
      moveY(it);
      if (it.y > ROWS * T + 80) it.gone = true;
    }
    if (!player.dying && overlap(player, it)) {
      it.gone = true;
      grow();
    }
  }

  // ============ 过关流程 ============
  function startClear() {
    state = 'clear';
    clearPhase = 0; clearT = 0;
    clearBonus = time * 10;
    score += clearBonus;
    player.x = level.flagPx - player.w + 6;
    player.vx = 0; player.vy = 0;
    GameAudio.stopMusic();
    GameAudio.play('flag');
  }

  function updateClear() {
    const p = player;
    clearT++;
    if (clearPhase === 0) {
      // 沿旗杆下滑
      p.vy = 3.2;
      moveY(p);
      if (p.onGround) { clearPhase = 1; clearT = 0; p.face = 1; }
    } else if (clearPhase === 1) {
      // 走向城堡
      p.vx = 2.2;
      p.vy = Math.min(p.vy + GRAV, MAX_FALL);
      p.hitWall = false;
      moveX(p);
      moveY(p);
      p.animT += 2.2;
      if (p.x > (level.castleC + 2) * T || clearT > 160) {
        p.alpha = 0;
        clearPhase = 2; clearT = 0;
      }
    } else if (clearT > 170) {
      advanceLevel();
    }
  }

  // ============ 帧更新 ============
  function tick() {
    frame++;
    if (state === 'intro') {
      introT++;
      if (introT > 95) { state = 'play'; GameAudio.startMusic(); }
      return;
    }
    if (state !== 'play' && state !== 'clear') return;
    if (paused) return;

    if (state === 'play') {
      if (frame % 60 === 0 && time > 0 && !player.dying) {
        time--;
        if (time === 0) killPlayer(false);
      }
      updatePlayer();
      for (const e of enemies) updateEnemy(e);
      enemyPairs();
      for (const it of items) updateItem(it);
      items = items.filter(i => !i.gone);
    } else {
      updateClear();
    }

    for (const cp of coinPops) { cp.t++; cp.y += cp.vy; cp.vy += 0.55; }
    coinPops = coinPops.filter(c => c.t < 26);
    for (const pt of particles) {
      pt.life--;
      pt.x += pt.vx; pt.y += pt.vy;
      if (pt.grav) pt.vy += 0.35;
    }
    particles = particles.filter(p => p.life > 0);
    for (const pop of popups) pop.t++;
    popups = popups.filter(p => p.t < 46);
    for (const [k, v] of bumps) { if (v <= 1) bumps.delete(k); else bumps.set(k, v - 1); }

    // 相机跟随
    const target = player.x - VIEW_W * 0.38;
    cam += (target - cam) * 0.18;
    cam = Math.max(0, Math.min(cam, level.W * T - VIEW_W));
  }

  // ============ 绘制：背景 ============
  function drawSky(th) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, th.skyTop);
    g.addColorStop(1, th.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (th.stars) {
      ctx.fillStyle = 'rgba(255,255,240,0.9)';
      for (let k = 0; k < 60; k++) {
        const x0 = (k * 263) % 1920;
        const y = (k * 149) % 250 + 8;
        let sx = ((x0 - cam * 0.12) % 1920 + 1920) % 1920 - 480;
        if (sx > -5 && sx < VIEW_W + 5) {
          const tw = (Math.sin(frame * 0.05 + k) + 1) * 0.4 + 0.6;
          ctx.globalAlpha = tw;
          ctx.fillRect(sx, y, 2, 2);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 远山（两层视差）
    const hill = (par, color, hMax, spacing) => {
      ctx.fillStyle = color;
      const k0 = Math.floor((cam * par - 300) / spacing);
      for (let k = k0; k < k0 + 8; k++) {
        const x = k * spacing - cam * par;
        const h = hMax * (0.7 + ((k * 37) % 10) / 22);
        ctx.beginPath();
        ctx.moveTo(x - 150, VIEW_H);
        ctx.quadraticCurveTo(x, VIEW_H - h * 2, x + 150, VIEW_H);
        ctx.fill();
      }
    };
    hill(0.25, th.hillFar, 70, 420);
    hill(0.45, th.hillNear, 52, 300);

    // 云
    ctx.fillStyle = th.cloud;
    for (let k = 0; k < 14; k++) {
      const x0 = (k * 347) % 2400;
      const y = (k * 89) % 150 + 30;
      let sx = ((x0 - cam * 0.2 - frame * 0.08) % 2400 + 2400) % 2400 - 600;
      if (sx > -120 && sx < VIEW_W + 60) {
        ctx.beginPath();
        ctx.ellipse(sx, y, 38, 14, 0, 0, Math.PI * 2);
        ctx.ellipse(sx + 26, y - 6, 26, 12, 0, 0, Math.PI * 2);
        ctx.ellipse(sx - 26, y - 2, 22, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ============ 绘制：瓦片 ============
  function drawTile(t, x, y, c, r, th) {
    switch (t) {
      case GROUND: {
        ctx.fillStyle = th.ground.face;
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = th.ground.dark;
        ctx.fillRect(x, y + T - 3, T, 3);
        ctx.fillRect(x + T - 3, y, 3, T);
        ctx.fillStyle = th.ground.light;
        ctx.fillRect(x + 4, y + 8, 6, 5);
        ctx.fillRect(x + 18, y + 18, 7, 5);
        if (tileAt(c, r - 1) !== GROUND && !isSolid(tileAt(c, r - 1))) {
          ctx.fillStyle = th.ground.top;
          ctx.fillRect(x, y, T, 7);
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.fillRect(x, y, T, 2);
        }
        break;
      }
      case STONE:
        ctx.fillStyle = th.stone;
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x, y, T, 3);
        ctx.fillRect(x, y, 3, T);
        ctx.fillStyle = th.stoneDark;
        ctx.fillRect(x, y + T - 4, T, 4);
        ctx.fillRect(x + T - 4, y, 4, T);
        ctx.fillRect(x + 8, y + 14, 14, 3);
        break;
      case BRICK:
        ctx.fillStyle = th.brick;
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = th.brickDark;
        for (const yy of [7, 15, 23]) ctx.fillRect(x, y + yy, T, 2);
        ctx.fillRect(x + 15, y, 2, 8);
        ctx.fillRect(x + 7, y + 9, 2, 7);
        ctx.fillRect(x + 23, y + 9, 2, 7);
        ctx.fillRect(x + 15, y + 17, 2, 7);
        ctx.fillRect(x + 7, y + 25, 2, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x, y, T, 2);
        break;
      case QCOIN:
      case QMUSH: {
        ctx.fillStyle = '#ffb52e';
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = '#ffe28a';
        ctx.fillRect(x, y, T, 3);
        ctx.fillRect(x, y, 3, T);
        ctx.fillStyle = '#a85f00';
        ctx.fillRect(x, y + T - 4, T, 4);
        ctx.fillRect(x + T - 4, y, 4, T);
        const pulse = Math.sin(frame * 0.12) > 0 ? '#7a4a00' : '#96610a';
        ctx.fillStyle = pulse;
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x + T / 2, y + T / 2 + 1);
        ctx.fillStyle = '#a85f00';
        for (const [dx, dy] of [[4, 4], [T - 7, 4], [4, T - 8], [T - 7, T - 8]]) ctx.fillRect(x + dx, y + dy, 3, 3);
        break;
      }
      case USED:
        ctx.fillStyle = '#8a6a4a';
        ctx.fillRect(x, y, T, T);
        ctx.fillStyle = '#5e452e';
        ctx.fillRect(x, y + T - 4, T, 4);
        ctx.fillRect(x + T - 4, y, 4, T);
        for (const [dx, dy] of [[5, 5], [T - 9, 5], [5, T - 9], [T - 9, T - 9]]) ctx.fillRect(x + dx, y + dy, 4, 4);
        break;
      case PIPE_TL: case PIPE_TR: {
        const left = t === PIPE_TL;
        ctx.fillStyle = th.pipe;
        ctx.fillRect(x - (left ? 3 : 0), y, T + 3, T);
        ctx.fillStyle = th.pipeLight;
        ctx.fillRect(x + (left ? 1 : 6), y, 6, T);
        ctx.fillStyle = th.pipeDark;
        ctx.fillRect(x - (left ? 3 : 0), y, T + 3, 3);
        ctx.fillRect(x - (left ? 3 : 0), y + T - 4, T + 3, 4);
        if (!left) { ctx.fillRect(x + T - 1, y, 4, T); }
        break;
      }
      case PIPE_L: case PIPE_R: {
        const left = t === PIPE_L;
        ctx.fillStyle = th.pipe;
        ctx.fillRect(x + (left ? 2 : 0), y, T - 2, T);
        ctx.fillStyle = th.pipeLight;
        ctx.fillRect(x + (left ? 6 : 8), y, 5, T);
        ctx.fillStyle = th.pipeDark;
        if (left) ctx.fillRect(x + 2, y, 3, T);
        else ctx.fillRect(x + T - 5, y, 5, T);
        break;
      }
      case PLAT:
        ctx.fillStyle = '#c98f4b';
        ctx.fillRect(x, y, T, 12);
        ctx.fillStyle = '#8a5a26';
        ctx.fillRect(x, y + 9, T, 3);
        ctx.fillStyle = '#ffdca8';
        ctx.fillRect(x, y, T, 2);
        ctx.fillStyle = '#8a5a26';
        ctx.fillRect(x + 4, y + 3, 3, 5);
        ctx.fillRect(x + 25, y + 3, 3, 5);
        break;
      case COIN: {
        const ph = frame * 0.14 + (c * 7 + r * 3) * 0.4;
        const w2 = Math.abs(Math.cos(ph)) * 9 + 2;
        ctx.fillStyle = '#c9911e';
        ctx.beginPath();
        ctx.ellipse(x + 16, y + 16, w2 + 1.5, 12.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd23e';
        ctx.beginPath();
        ctx.ellipse(x + 16, y + 16, w2, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff2b8';
        ctx.fillRect(x + 14, y + 9, 3, 6);
        break;
      }
    }
  }

  function drawTiles(th) {
    const c0 = Math.max(0, Math.floor(cam / T) - 1);
    const c1 = Math.min(level.W - 1, c0 + Math.ceil(VIEW_W / T) + 2);
    for (let r = 0; r < ROWS; r++) {
      for (let c = c0; c <= c1; c++) {
        const t = level.grid[r][c];
        if (t === EMPTY) continue;
        let y = r * T;
        const b = bumps.get(c + ',' + r);
        if (b) y -= Math.sin((10 - b) / 10 * Math.PI) * 7;
        drawTile(t, c * T, y, c, r, th);
      }
    }
  }

  // ============ 绘制：旗杆与城堡 ============
  function drawFlagAndCastle(th) {
    const px = level.flagC * T + 14;
    const topY = 4 * T, baseY = 13 * T;
    // 底座
    ctx.fillStyle = th.stone;
    ctx.fillRect(level.flagC * T + 4, baseY - 10, 24, 10);
    ctx.fillStyle = th.stoneDark;
    ctx.fillRect(level.flagC * T + 4, baseY - 3, 24, 3);
    // 杆
    ctx.fillStyle = '#cfd6de';
    ctx.fillRect(px, topY, 4, baseY - topY - 10);
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(px + 2, topY - 3, 6, 0, Math.PI * 2);
    ctx.fill();
    // 旗（过关后下滑）
    let fy = topY + 8;
    if (state === 'clear') fy = Math.min(baseY - 60, fy + clearT * 4);
    const wave = Math.sin(frame * 0.15) * 2;
    ctx.fillStyle = '#e93a3a';
    ctx.beginPath();
    ctx.moveTo(px, fy);
    ctx.lineTo(px - 28 - wave, fy + 10);
    ctx.lineTo(px, fy + 20);
    ctx.fill();

    // 城堡
    const cx = level.castleC * T, gy = 13 * T;
    ctx.fillStyle = th.stone;
    ctx.fillRect(cx, gy - 96, 160, 96);
    ctx.fillStyle = th.stoneDark;
    for (let i = 0; i < 5; i++) ctx.fillRect(cx + i * 34, gy - 96, 22, 10);
    ctx.fillRect(cx + 40, gy - 128, 80, 34);
    ctx.fillStyle = th.stone;
    for (let i = 0; i < 3; i++) ctx.fillRect(cx + 44 + i * 28, gy - 136, 18, 10);
    // 门与窗
    ctx.fillStyle = '#1c1424';
    ctx.beginPath();
    ctx.arc(cx + 80, gy - 40, 22, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx + 58, gy - 40, 44, 40);
    ctx.fillRect(cx + 16, gy - 78, 14, 20);
    ctx.fillRect(cx + 130, gy - 78, 14, 20);
    // 城堡小旗
    ctx.fillStyle = '#cfd6de';
    ctx.fillRect(cx + 78, gy - 168, 3, 32);
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(cx + 81, gy - 168);
    ctx.lineTo(cx + 105, gy - 161);
    ctx.lineTo(cx + 81, gy - 154);
    ctx.fill();
  }

  // ============ 绘制：角色 ============
  function drawPlayerSprite(p) {
    if (p.alpha <= 0) return;
    ctx.save();
    if (p.invuln > 0 && !p.dying && Math.floor(frame / 4) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.translate(p.x + p.w / 2, p.y + p.h);
    ctx.scale(p.face * (p.w / 22), p.h / 30);
    ctx.translate(-11, -30);

    const walking = Math.abs(p.vx) > 0.4 && p.onGround;
    const legFrame = walking ? Math.floor(p.animT / 8) % 2 : (p.onGround ? 0 : 2);

    // 帽子
    ctx.fillStyle = '#e93a3a';
    ctx.fillRect(3, 0, 16, 5);
    ctx.fillRect(11, 3, 11, 3);
    // 后脑勺头发 + 脸
    ctx.fillStyle = '#6b3410';
    ctx.fillRect(2, 5, 4, 6);
    ctx.fillStyle = '#ffcf9e';
    ctx.fillRect(6, 5, 14, 8);
    ctx.fillStyle = '#1c1424';
    ctx.fillRect(14, 6, 3, 4);
    ctx.fillStyle = '#6b3410';
    ctx.fillRect(12, 11, 8, 2);
    // 身体（红衫 + 蓝背带裤）
    ctx.fillStyle = '#e93a3a';
    ctx.fillRect(2, 13, 18, 7);
    ctx.fillStyle = '#2b58d9';
    ctx.fillRect(4, 16, 14, 10);
    ctx.fillRect(5, 13, 3, 4);
    ctx.fillRect(14, 13, 3, 4);
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(6, 17, 2, 2);
    ctx.fillRect(14, 17, 2, 2);
    // 手
    ctx.fillStyle = '#ffcf9e';
    ctx.fillRect(0, 16, 4, 5);
    ctx.fillRect(18, 16, 4, 5);
    // 鞋
    ctx.fillStyle = '#6b3410';
    if (legFrame === 0) {
      ctx.fillRect(2, 26, 8, 4);
      ctx.fillRect(12, 26, 8, 4);
    } else if (legFrame === 1) {
      ctx.fillRect(0, 26, 8, 4);
      ctx.fillRect(14, 26, 8, 4);
    } else {
      ctx.fillRect(3, 25, 7, 5);
      ctx.fillRect(12, 25, 7, 5);
    }
    ctx.restore();
  }

  function drawGoomba(e) {
    const x = e.x, y = e.y;
    if (e.dead) {
      ctx.fillStyle = '#8a4b26';
      ctx.fillRect(x, y + e.h - 10, e.w, 10);
      ctx.fillStyle = '#5e3018';
      ctx.fillRect(x + 2, y + e.h - 4, e.w - 4, 4);
      return;
    }
    const step = Math.floor(frame / 10) % 2;
    ctx.fillStyle = '#8a4b26';
    ctx.fillRect(x + 3, y + 1, 20, 6);
    ctx.fillRect(x, y + 5, 26, 14);
    ctx.fillStyle = '#5e3018';
    ctx.fillRect(x + (step ? 0 : 2), y + 19, 10, 7);
    ctx.fillRect(x + (step ? 16 : 14), y + 19, 10, 7);
    // 眼睛与眉毛
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 5, y + 7, 6, 7);
    ctx.fillRect(x + 15, y + 7, 6, 7);
    ctx.fillStyle = '#1c1424';
    ctx.fillRect(x + (e.vx < 0 ? 5 : 8), y + 9, 3, 4);
    ctx.fillRect(x + (e.vx < 0 ? 15 : 18), y + 9, 3, 4);
    ctx.fillRect(x + 4, y + 5, 7, 2);
    ctx.fillRect(x + 15, y + 5, 7, 2);
  }

  function drawSpiky(e) {
    const x = e.x, y = e.y;
    const step = Math.floor(frame / 9) % 2;
    // 刺
    ctx.fillStyle = '#3a3a4a';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 1 + i * 5, y + 10);
      ctx.lineTo(x + 3.5 + i * 5, y + 1);
      ctx.lineTo(x + 6 + i * 5, y + 10);
      ctx.fill();
    }
    ctx.fillStyle = '#b3202a';
    ctx.fillRect(x, y + 9, 26, 10);
    ctx.fillStyle = '#7d1620';
    ctx.fillRect(x + (step ? 1 : 3), y + 18, 9, 6);
    ctx.fillRect(x + (step ? 16 : 14), y + 18, 9, 6);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 5, y + 11, 5, 5);
    ctx.fillRect(x + 16, y + 11, 5, 5);
    ctx.fillStyle = '#1c1424';
    ctx.fillRect(x + (e.vx < 0 ? 5 : 7), y + 12, 3, 4);
    ctx.fillRect(x + (e.vx < 0 ? 16 : 18), y + 12, 3, 4);
  }

  function drawMushroom(it) {
    const x = it.x, y = it.y;
    ctx.fillStyle = '#e93a3a';
    ctx.fillRect(x + 1, y + 2, 22, 11);
    ctx.fillRect(x + 4, y, 16, 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 4, y + 4, 5, 5);
    ctx.fillRect(x + 15, y + 3, 5, 5);
    ctx.fillRect(x + 10, y + 8, 5, 4);
    ctx.fillStyle = '#ffe3b8';
    ctx.fillRect(x + 5, y + 13, 14, 11);
    ctx.fillStyle = '#1c1424';
    ctx.fillRect(x + 8, y + 16, 2, 4);
    ctx.fillRect(x + 14, y + 16, 2, 4);
  }

  function drawCoinPop(cp) {
    const w2 = Math.abs(Math.cos(cp.t * 0.5)) * 8 + 2;
    ctx.fillStyle = '#c9911e';
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, w2 + 1.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, w2, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ============ 绘制：HUD 与界面 ============
  function hudText(label, value, x) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 13px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(label, x + 1, 9);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(label, x, 8);
    ctx.font = 'bold 19px "Courier New",monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(value, x + 1, 25);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x, 24);
  }

  function drawHUD() {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 0, VIEW_W, 50);
    hudText('分数', String(score).padStart(6, '0'), 24);
    hudText('金币', '× ' + String(coins).padStart(2, '0'), 200);
    hudText('关卡', (levelIndex + 1) + ' - ' + LEVELS.length + '  ' + level.name, 330);
    ctx.fillStyle = (time <= 50 && frame % 30 < 15 && state === 'play') ? '#ff6b6b' : '#fff';
    hudText('时间', String(time).padStart(3, '0'), 650);
    if (time <= 50 && frame % 30 < 15 && state === 'play') {
      ctx.font = 'bold 19px "Courier New",monospace';
      ctx.fillStyle = '#ff6b6b';
      ctx.fillText(String(time).padStart(3, '0'), 650, 24);
    }
    hudText('生命', '× ' + lives, 790);
    if (GameAudio.muted) {
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffb0b0';
      ctx.fillText('已静音 (M)', VIEW_W - 14, 18);
    }
  }

  function centerText(text, y, size, color, weight = 'bold') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(text, VIEW_W / 2 + 2, y + 2);
    ctx.fillStyle = color;
    ctx.fillText(text, VIEW_W / 2, y);
  }

  function drawTitle() {
    centerText('马里奥闯关', 130, 64, '#fff');
    centerText('MALIAO BROS', 178, 20, '#ffe9b0');

    ctx.fillStyle = 'rgba(12,14,34,0.93)';
    ctx.fillRect(VIEW_W / 2 - 250, 210, 500, 150);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(VIEW_W / 2 - 250, 210, 500, 150);
    const lines = [
      '← → / A D  移动        Shift  加速跑',
      '空格 / ↑ / W  跳跃（长按跳得更高）',
      '踩扁板栗怪；红色尖刺怪不能踩！',
      '顶问号砖出金币和蘑菇，吃蘑菇变大可顶碎砖块',
      'P 暂停 · M 静音 · R 重玩本关',
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '15px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle = '#e8eaf6';
    lines.forEach((l, i) => ctx.fillText(l, VIEW_W / 2, 238 + i * 24));

    if (Math.floor(frame / 30) % 2 === 0) centerText('按 Enter 开始游戏', 400, 24, '#ffe07d');
    centerText('最高分 ' + String(hiscore).padStart(6, '0'), 440, 15, '#bcc4f0', 'normal');
  }

  function drawIntro() {
    ctx.fillStyle = '#101020';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    centerText('第 ' + (levelIndex + 1) + ' 关', 190, 44, '#fff');
    centerText(level.name, 245, 24, '#ffe9b0');
    centerText('生命 × ' + lives, 300, 20, '#e8eaf6');
  }

  function drawOverlays() {
    if (state === 'title') { drawTitle(); return; }
    if (state === 'intro') { drawIntro(); return; }
    if (paused && state === 'play') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      centerText('已暂停', 220, 42, '#fff');
      centerText('按 P 继续', 270, 18, '#ffe9b0');
      return;
    }
    if (state === 'clear' && clearPhase >= 1) {
      centerText('过关！', 180, 52, '#ffe07d');
      centerText('时间奖励 +' + clearBonus, 232, 22, '#fff');
      if (clearPhase === 2 && clearT > 40 && levelIndex + 1 < LEVELS.length) {
        centerText('按 Enter 进入下一关', 274, 17, '#bcc4f0');
      }
      return;
    }
    if (state === 'gameover') {
      ctx.fillStyle = 'rgba(10,6,18,0.78)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      centerText('游戏结束', 190, 52, '#ff6b6b');
      centerText('得分 ' + score + '　最高分 ' + hiscore, 250, 20, '#fff');
      if (Math.floor(frame / 30) % 2 === 0) centerText('按 Enter 返回标题', 300, 18, '#ffe9b0');
      return;
    }
    if (state === 'win') {
      ctx.fillStyle = 'rgba(10,6,18,0.7)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      centerText('恭喜通关！', 170, 54, '#ffe07d');
      centerText('公主平安无事，蘑菇王国恢复了和平！', 225, 20, '#fff');
      centerText('最终得分 ' + score + '　最高分 ' + hiscore, 265, 20, '#fff');
      // 撒彩带
      for (let k = 0; k < 40; k++) {
        const x = ((k * 211 + frame * (2 + k % 3)) % (VIEW_W + 40)) - 20;
        const y = ((k * 149 + frame * (1 + k % 2)) % (VIEW_H + 40)) - 20;
        ctx.fillStyle = ['#ff6b6b', '#ffe07d', '#7dff7d', '#7db8ff', '#ffb0e0'][k % 5];
        ctx.fillRect(x, y, 5, 5);
      }
      if (Math.floor(frame / 30) % 2 === 0) centerText('按 Enter 返回标题', 315, 18, '#ffe9b0');
    }
  }

  // ============ 渲染主入口 ============
  function render() {
    const th = level.theme;
    drawSky(th);

    ctx.save();
    ctx.translate(-Math.round(cam), 0);

    // 正在从砖里冒出的道具画在瓦片后面
    for (const it of items) if (it.state === 'rise') drawMushroom(it);
    drawFlagAndCastle(th);
    drawTiles(th);
    for (const it of items) if (it.state !== 'rise') drawMushroom(it);
    for (const cp of coinPops) drawCoinPop(cp);
    for (const e of enemies) {
      if (e.gone || !e.active) continue;
      if (e.x + e.w < cam - 40 || e.x > cam + VIEW_W + 40) continue;
      if (e.type === 'goomba') drawGoomba(e); else drawSpiky(e);
    }
    if (state !== 'title') drawPlayerSprite(player);
    for (const pt of particles) {
      ctx.globalAlpha = Math.min(1, pt.life / 14);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.globalAlpha = 1;
    }
    ctx.font = 'bold 14px "Courier New",monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of popups) {
      ctx.globalAlpha = Math.min(1, (46 - pop.t) / 14);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillText(pop.text, pop.x + 1, pop.y - pop.t + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y - pop.t);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (state !== 'title' && state !== 'intro') drawHUD();
    drawOverlays();
  }

  // ============ 主循环（固定步长） ============
  let last = 0, acc = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!last) last = ts;
    const dt = Math.min(50, ts - last);
    last = ts;
    acc += dt;
    while (acc >= 1000 / 60) {
      tick();
      acc -= 1000 / 60;
    }
    render();
  }

  // 启动：先加载第 1 关作为标题画面背景
  loadLevel(0);
  state = 'title';
  requestAnimationFrame(loop);

  // 供自动化测试/调试使用
  window.__MALIAO = {
    get state() { return state; },
    get player() { return player; },
    get levelIndex() { return levelIndex; },
    get score() { return score; },
    get lives() { return lives; },
    warpToFlag() { player.x = (level.flagC - 3) * T; },
  };
})();
