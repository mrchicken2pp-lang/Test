'use strict';
(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const sizeEl = document.getElementById('size');
  const timerEl = document.getElementById('timer');
  const overlay = document.getElementById('overlay');
  const titleEl = document.getElementById('overlayTitle');
  const textEl = document.getElementById('overlayText');
  const startButton = document.getElementById('startButton');
  const tip = document.getElementById('tip');
  const feed = document.getElementById('feed');
  const soundButton = document.getElementById('soundButton');

  const WORLD = { w: 2400, h: 1800 };
  const ROUND_SECONDS = 120;
  const COLORS = ['#e9ad67','#d8725c','#81b7a5','#8499c9','#e7d17c','#c68ab2','#e1e6e3'];
  let width = 0, height = 0, dpr = 1, last = 0, running = false;
  let timeLeft = ROUND_SECONDS, score = 0, objects = [], bots = [], player;
  let pointer = { x: 0, y: 0, active: false };
  let keys = new Set(), feedTimeout;
  let audioEnabled = false, audio;

  const rand = (min, max) => Math.random() * (max - min) + min;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width; height = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); resize();

  function makeWorld() {
    objects = [];
    const kinds = [
      { name: '小石块', min: 4, max: 7, points: 2, shape: 'rock' },
      { name: '行人', min: 7, max: 10, points: 5, shape: 'person' },
      { name: '路灯', min: 9, max: 13, points: 8, shape: 'lamp' },
      { name: '树木', min: 12, max: 17, points: 12, shape: 'tree' },
      { name: '汽车', min: 16, max: 22, points: 20, shape: 'car' },
      { name: '小屋', min: 23, max: 29, points: 30, shape: 'house' }
    ];
    for (let i = 0; i < 390; i++) {
      const x = rand(48, WORLD.w - 48), y = rand(48, WORLD.h - 48);
      if (x % 400 < 64 || y % 360 < 55) { i--; continue; }
      const r = Math.random();
      const kind = r < .34 ? kinds[0] : r < .53 ? kinds[1] : r < .69 ? kinds[2] : r < .84 ? kinds[3] : r < .96 ? kinds[4] : kinds[5];
      objects.push({ x, y, r: rand(kind.min, kind.max), points: kind.points, name: kind.name, shape: kind.shape, color: COLORS[Math.floor(rand(0, COLORS.length))], alive: true, phase: rand(0, Math.PI * 2) });
    }
    // alive 必须显式设为 true：绘制函数会跳过已消失的洞。
    player = { x: WORLD.w / 2, y: WORLD.h / 2, r: 28, vx: 0, vy: 0, color: '#20202b', score: 0, alive: true };
    const names = ['橘子汽水', '小蓝洞', '咕噜咕噜', '黑洞同学'];
    bots = names.map((name, i) => ({ x: rand(140, WORLD.w - 140), y: rand(130, WORLD.h - 130), r: rand(22, 27), vx: 0, vy: 0, targetX: 0, targetY: 0, color: ['#ff8b58','#78b8ee','#bb92f2','#f2ca65'][i], name, score: 0, think: 0, alive: true }));
    bots.forEach(b => { b.targetX = b.x; b.targetY = b.y; });
  }

  function startGame() {
    makeWorld(); score = 0; timeLeft = ROUND_SECONDS; running = true;
    scoreEl.textContent = '0'; sizeEl.textContent = Math.round(player.r);
    overlay.classList.add('hidden'); tip.style.opacity = '1'; feed.innerHTML = '';
    last = performance.now(); requestAnimationFrame(loop);
  }
  startButton.addEventListener('click', startGame);

  function pointerPosition(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left; pointer.y = e.clientY - rect.top; pointer.active = true;
  }
  canvas.addEventListener('pointerdown', e => { pointerPosition(e); canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', pointerPosition);
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });
  window.addEventListener('keydown', e => { const key = e.key.toLowerCase(); if (['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(key)) { keys.add(key); e.preventDefault(); } });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

  function cameraPosition() {
    return { x: WORLD.w < width ? WORLD.w / 2 : clamp(player.x, width/2, WORLD.w-width/2), y: WORLD.h < height ? WORLD.h / 2 : clamp(player.y, height/2, WORLD.h-height/2) };
  }
  function updatePlayer(dt, camera) {
    let dx = 0, dy = 0;
    if (keys.has('a') || keys.has('arrowleft')) dx--;
    if (keys.has('d') || keys.has('arrowright')) dx++;
    if (keys.has('w') || keys.has('arrowup')) dy--;
    if (keys.has('s') || keys.has('arrowdown')) dy++;
    if (dx || dy) { const len = Math.hypot(dx, dy); dx /= len; dy /= len; }
    else if (pointer.active) {
      const targetX = camera.x + pointer.x - width / 2;
      const targetY = camera.y + pointer.y - height / 2;
      dx = targetX - player.x; dy = targetY - player.y;
      const len = Math.hypot(dx, dy);
      if (len > 9) { dx /= len; dy /= len; } else { dx = 0; dy = 0; }
    }
    const speed = 250 * Math.pow(28 / player.r, .22);
    player.vx += (dx * speed - player.vx) * Math.min(1, dt * 5);
    player.vy += (dy * speed - player.vy) * Math.min(1, dt * 5);
    player.x = clamp(player.x + player.vx * dt, player.r, WORLD.w - player.r);
    player.y = clamp(player.y + player.vy * dt, player.r, WORLD.h - player.r);
  }

  function updateBots(dt) {
    bots.forEach(bot => {
      if (!bot.alive) return;
      bot.think -= dt;
      if (bot.think <= 0) {
        bot.think = rand(.7, 1.8);
        let target = null, best = Infinity;
        for (const obj of objects) {
          if (!obj.alive || obj.r > bot.r * .72) continue;
          const d = dist2(bot, obj);
          if (d < best && d < 380 ** 2) { best = d; target = obj; }
        }
        if (target) { bot.targetX = target.x; bot.targetY = target.y; }
        else { bot.targetX = clamp(bot.x + rand(-300, 300), 50, WORLD.w - 50); bot.targetY = clamp(bot.y + rand(-260, 260), 50, WORLD.h - 50); }
      }
      const dx = bot.targetX - bot.x, dy = bot.targetY - bot.y, len = Math.hypot(dx, dy) || 1;
      const speed = 145 * Math.pow(24 / bot.r, .15);
      bot.vx += (dx / len * speed - bot.vx) * Math.min(1, dt * 2.4);
      bot.vy += (dy / len * speed - bot.vy) * Math.min(1, dt * 2.4);
      bot.x = clamp(bot.x + bot.vx * dt, bot.r, WORLD.w - bot.r);
      bot.y = clamp(bot.y + bot.vy * dt, bot.r, WORLD.h - bot.r);
      for (const obj of objects) {
        if (!obj.alive || obj.r > bot.r * .69) continue;
        if (dist2(bot, obj) < (bot.r * .82) ** 2) { obj.alive = false; bot.score += obj.points; bot.r = Math.min(70, bot.r + Math.max(.22, obj.r * .035)); }
      }
    });
  }

  function consume() {
    for (const obj of objects) {
      if (!obj.alive || obj.r > player.r * .72) continue;
      if (dist2(player, obj) < (player.r * .79) ** 2) {
        obj.alive = false; score += obj.points; player.r = Math.min(96, player.r + Math.max(.35, obj.r * .055));
        showFeed(obj.name, obj.points); playPop();
        scoreEl.textContent = score.toLocaleString('zh-CN'); sizeEl.textContent = Math.round(player.r);
      }
    }
    bots.forEach(bot => {
      if (bot.alive && player.r > bot.r * 1.18 && dist2(player, bot) < (player.r * .76) ** 2) {
        bot.alive = false; score += 100; player.r = Math.min(96, player.r + 5);
        scoreEl.textContent = score.toLocaleString('zh-CN'); sizeEl.textContent = Math.round(player.r);
        showFeed(`击败了 ${bot.name}`, 100); playPop();
      }
    });
  }

  function showFeed(name, points) {
    const item = document.createElement('div'); item.className = 'feed-item';
    item.innerHTML = `吞掉了 <b>${name}</b>　+${points}`;
    feed.prepend(item); while (feed.children.length > 3) feed.lastElementChild.remove();
    clearTimeout(feedTimeout); feedTimeout = setTimeout(() => { if (feed.firstElementChild) feed.firstElementChild.remove(); }, 2300);
  }

  function drawGround(camX, camY) {
    ctx.fillStyle = '#7b987a'; ctx.fillRect(0, 0, width, height);
    for (let y = -((camY - height/2) % 80); y < height + 80; y += 80) {
      for (let x = -((camX - width/2) % 80); x < width + 80; x += 80) {
        const wx = x + camX - width/2, wy = y + camY - height/2;
        ctx.fillStyle = ((Math.floor(wx / 80) + Math.floor(wy / 80)) & 1) ? '#809b7d' : '#789477';
        ctx.fillRect(x, y, 80, 80);
        ctx.fillStyle = '#ffffff08'; ctx.fillRect(x + 9, y + 13, 2, 2); ctx.fillRect(x + 54, y + 49, 2, 2);
      }
    }
    ctx.save(); ctx.translate(width/2 - camX, height/2 - camY);
    for (let x = 0; x <= WORLD.w; x += 400) { ctx.fillStyle = '#c9c7b5'; ctx.fillRect(x - 34, 0, 68, WORLD.h); ctx.fillStyle = '#dfd9c4'; ctx.fillRect(x - 37, 0, 3, WORLD.h); ctx.fillRect(x + 34, 0, 3, WORLD.h); }
    for (let y = 0; y <= WORLD.h; y += 360) { ctx.fillStyle = '#c9c7b5'; ctx.fillRect(0, y - 28, WORLD.w, 56); ctx.fillStyle = '#dfd9c4'; ctx.fillRect(0, y - 31, WORLD.w, 3); ctx.fillRect(0, y + 28, WORLD.w, 3); }
    ctx.strokeStyle = '#f1e8c6'; ctx.lineWidth = 2; ctx.setLineDash([12, 14]);
    for (let x = 0; x <= WORLD.w; x += 400) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD.h); ctx.stroke(); }
    for (let y = 0; y <= WORLD.h; y += 360) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD.w, y); ctx.stroke(); }
    ctx.setLineDash([]); ctx.strokeStyle = '#395855'; ctx.lineWidth = 12; ctx.strokeRect(4, 4, WORLD.w - 8, WORLD.h - 8);
    ctx.restore();
  }

  function drawObject(obj, camX, camY) {
    if (!obj.alive) return;
    const sx = obj.x - camX + width/2, sy = obj.y - camY + height/2;
    if (sx < -50 || sy < -50 || sx > width + 50 || sy > height + 50) return;
    ctx.save(); ctx.translate(sx, sy);
    ctx.fillStyle = '#26362940'; ctx.beginPath(); ctx.ellipse(2, obj.r * .65, obj.r * 1.15, obj.r * .45, 0, 0, Math.PI*2); ctx.fill();
    if (obj.shape === 'tree') {
      ctx.fillStyle = '#785840'; ctx.fillRect(-obj.r*.18, -obj.r*.12, obj.r*.36, obj.r*.9);
      ctx.fillStyle = '#417451'; ctx.beginPath(); ctx.arc(0, -obj.r*.2, obj.r, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#609364'; ctx.beginPath(); ctx.arc(-obj.r*.22, -obj.r*.38, obj.r*.62, 0, Math.PI*2); ctx.fill();
    } else if (obj.shape === 'car') {
      ctx.rotate(Math.round(obj.phase) % 2 ? Math.PI/2 : 0); ctx.fillStyle = obj.color; roundRect(ctx, -obj.r*1.12, -obj.r*.62, obj.r*2.24, obj.r*1.24, 4); ctx.fill();
      ctx.fillStyle = '#a8d1d1'; roundRect(ctx, -obj.r*.45, -obj.r*.44, obj.r*.9, obj.r*.88, 3); ctx.fill();
      ctx.fillStyle = '#282d32'; ctx.fillRect(-obj.r*.8, -obj.r*.72, obj.r*.35, obj.r*.15); ctx.fillRect(obj.r*.45, -obj.r*.72, obj.r*.35, obj.r*.15); ctx.fillRect(-obj.r*.8, obj.r*.57, obj.r*.35, obj.r*.15); ctx.fillRect(obj.r*.45, obj.r*.57, obj.r*.35, obj.r*.15);
    } else if (obj.shape === 'house') {
      ctx.fillStyle = '#dfc99e'; ctx.fillRect(-obj.r*.78, -obj.r*.45, obj.r*1.56, obj.r*1.35);
      ctx.fillStyle = obj.color; ctx.beginPath(); ctx.moveTo(-obj.r, -obj.r*.35); ctx.lineTo(0, -obj.r*1.1); ctx.lineTo(obj.r, -obj.r*.35); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#805c47'; ctx.fillRect(-obj.r*.2, obj.r*.2, obj.r*.4, obj.r*.7);
      ctx.fillStyle = '#9bc4c4'; ctx.fillRect(-obj.r*.58, -obj.r*.18, obj.r*.3, obj.r*.3); ctx.fillRect(obj.r*.28, -obj.r*.18, obj.r*.3, obj.r*.3);
    } else if (obj.shape === 'person') {
      ctx.fillStyle = obj.color; ctx.beginPath(); ctx.arc(0, -obj.r*.34, obj.r*.34, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = ['#4c6781','#ce7655','#725486','#cfb77c'][Math.floor(obj.phase) % 4]; roundRect(ctx, -obj.r*.42, -obj.r*.02, obj.r*.84, obj.r*.9, obj.r*.27); ctx.fill();
    } else if (obj.shape === 'lamp') {
      ctx.fillStyle = '#51575a'; ctx.fillRect(-obj.r*.11, -obj.r*.35, obj.r*.22, obj.r*1.1);
      ctx.fillStyle = '#f1df9b'; ctx.beginPath(); ctx.arc(0, -obj.r*.45, obj.r*.4, 0, Math.PI*2); ctx.fill();
    } else {
      ctx.fillStyle = '#8d8e86'; ctx.beginPath(); ctx.moveTo(-obj.r, obj.r*.4); ctx.lineTo(-obj.r*.7, -obj.r*.5); ctx.lineTo(0, -obj.r*.8); ctx.lineTo(obj.r*.8, -obj.r*.45); ctx.lineTo(obj.r, obj.r*.45); ctx.lineTo(obj.r*.25, obj.r*.8); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

  // Layered ellipses, highlights, and cast shadows give the hole a beveled 3D-well look in Canvas.
  function drawHole(hole, camX, camY, isPlayer) {
    if (!hole.alive) return;
    const sx = hole.x - camX + width/2, sy = hole.y - camY + height/2, r = hole.r;
    if (sx < -r-30 || sy < -r-30 || sx > width+r+30 || sy > height+r+30) return;
    ctx.save();
    // Contact shadow makes the hole feel seated in the scene.
    ctx.fillStyle = '#12151a72'; ctx.beginPath(); ctx.ellipse(sx+3, sy+r*.5, r*1.35, r*.82, 0, 0, Math.PI*2); ctx.fill();
    // Thick raised lip: lower dark bevel, metallic/color rim, then a bright upper highlight.
    ctx.fillStyle = isPlayer ? '#101018' : '#20242b';
    ctx.beginPath(); ctx.ellipse(sx, sy+r*.12, r*1.28, r*.94, 0, 0, Math.PI*2); ctx.fill();
    const rim = ctx.createLinearGradient(sx-r, sy-r, sx+r, sy+r);
    if (isPlayer) { rim.addColorStop(0, '#fff0bd'); rim.addColorStop(.22, '#ffb357'); rim.addColorStop(.55, '#f48149'); rim.addColorStop(1, '#9d3e51'); }
    else { rim.addColorStop(0, '#ffffff'); rim.addColorStop(.5, hole.color); rim.addColorStop(1, '#31333d'); }
    ctx.fillStyle = rim; ctx.beginPath(); ctx.ellipse(sx, sy, r*1.2, r*.86, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = isPlayer ? '#6e3540' : '#171a21'; ctx.beginPath(); ctx.ellipse(sx, sy+r*.12, r*1.04, r*.72, 0, 0, Math.PI*2); ctx.fill();
    // Deep inner cavity with a directional highlight and a black center.
    const grad = ctx.createRadialGradient(sx-r*.28, sy-r*.42, r*.03, sx, sy+r*.08, r*1.05);
    grad.addColorStop(0, '#4b4b59'); grad.addColorStop(.28, '#20212d'); grad.addColorStop(.72, '#080910'); grad.addColorStop(1, '#020307');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.ellipse(sx, sy-r*.02, r*.98, r*.68, 0, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = isPlayer ? '#ffe0a2' : '#ffffffa8'; ctx.lineWidth = Math.max(1.5, r*.055);
    ctx.beginPath(); ctx.ellipse(sx-r*.06, sy-r*.08, r*1.12, r*.79, 0, Math.PI*1.08, Math.PI*1.92); ctx.stroke();
    if (isPlayer) {
      // Small center glint keeps the player's hole easy to identify at a glance.
      ctx.fillStyle = '#ffcc83'; ctx.globalAlpha = .72; ctx.beginPath(); ctx.ellipse(sx-r*.35, sy-r*.28, Math.max(2,r*.11), Math.max(1.5,r*.06), -.3, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1;
    } else if (r > 20) {
      ctx.fillStyle = '#fff'; ctx.font = '600 10px "Noto Sans SC",sans-serif'; ctx.textAlign = 'center'; ctx.fillText(hole.name, sx, sy-r-11);
    }
    ctx.restore();
  }

  function drawMinimap() {
    const w = 110, h = 82, x = width - w - 19, y = height - h - 48;
    ctx.save(); ctx.fillStyle = '#111827c9'; roundRect(ctx, x, y, w, h, 9); ctx.fill();
    ctx.strokeStyle = '#ffffff31'; ctx.lineWidth = 1; roundRect(ctx, x, y, w, h, 9); ctx.stroke();
    const px = x + (player.x / WORLD.w) * w, py = y + (player.y / WORLD.h) * h;
    bots.forEach(b => { if (!b.alive) return; ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(x+(b.x/WORLD.w)*w, y+(b.y/WORLD.h)*h, 2.2, 0, Math.PI*2); ctx.fill(); });
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#ffffff78'; ctx.font = '8px "Noto Sans SC",sans-serif'; ctx.fillText('城区地图', x+8, y+12);
    ctx.restore();
  }

  function render() {
    const camera = cameraPosition();
    drawGround(camera.x, camera.y);
    // Draw the closest objects first and the player last so it is never hidden by scenery.
    objects.sort((a, b) => a.y - b.y);
    objects.forEach(o => drawObject(o, camera.x, camera.y));
    bots.forEach(b => drawHole(b, camera.x, camera.y, false));
    drawHole(player, camera.x, camera.y, true);
    drawMinimap();
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, .04); last = now;
    timeLeft = Math.max(0, timeLeft - dt);
    updatePlayer(dt, cameraPosition()); updateBots(dt); consume(); render(); updateTimer();
    if (timeLeft <= 0) { endGame(); return; }
    requestAnimationFrame(loop);
  }

  function updateTimer() {
    const total = Math.ceil(timeLeft), mm = String(Math.floor(total/60)).padStart(2,'0'), ss = String(total%60).padStart(2,'0');
    timerEl.textContent = `${mm}:${ss}`; timerEl.style.color = total <= 15 ? '#ff7777' : '';
  }
  function endGame() {
    running = false; const rank = 1 + bots.filter(b => b.alive && b.score > score).length;
    titleEl.innerHTML = rank === 1 ? '你是<span>吞噬之王！</span>' : '挑战<span>结束</span>';
    textEl.textContent = `本局得分 ${score.toLocaleString('zh-CN')}，黑洞尺寸 ${Math.round(player.r)}。${rank === 1 ? '太棒了，整座城市都被你征服！' : `你获得了第 ${rank} 名，再来一局冲击榜首吧！`}`;
    startButton.innerHTML = '再玩一局 <span>↻</span>'; overlay.classList.remove('hidden');
  }
  function playPop() {
    if (!audioEnabled) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); const osc = audio.createOscillator(), gain = audio.createGain(); osc.type='sine'; osc.frequency.setValueAtTime(420,audio.currentTime); osc.frequency.exponentialRampToValueAtTime(160,audio.currentTime+.09); gain.gain.setValueAtTime(.08,audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.1); osc.connect(gain); gain.connect(audio.destination); osc.start(); osc.stop(audio.currentTime+.11); } catch (_) { /* 音效不可用时不影响游戏 */ }
  }
  soundButton.addEventListener('click', () => { audioEnabled = !audioEnabled; soundButton.classList.toggle('muted', !audioEnabled); soundButton.textContent = audioEnabled ? '♫' : '♪'; soundButton.setAttribute('aria-label', audioEnabled ? '关闭音效' : '开启音效'); });

  makeWorld(); render();
  function idleRender() { if (!running) { render(); requestAnimationFrame(idleRender); } }
  requestAnimationFrame(idleRender);
})();
