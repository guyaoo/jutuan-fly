/* ==========================================================================
   橘团飞飞 · 云朵镇金币大冒险
   主程序：渲染、输入、界面与音效联动。（地形 / 关卡 / 物理在 world.js）
   ========================================================================== */
(function () {
  'use strict';

  var World = window.JutuanWorld;
  var AudioEngine = window.JutuanAudio;
  var canvas = document.getElementById('gameCanvas');
  if (!World || !AudioEngine || !canvas) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var C = World.CONFIG;
  var TAU = World.TAU;
  var clamp = World.clamp;
  var terrainY = World.terrainY;
  var terrainSlope = World.terrainSlope;
  var W = C.W;
  var H = C.H;
  var BEST_KEY = 'jutuan-fly-best-v1';
  var SOUND_KEY = 'jutuan-fly-sound-v1';

  /* ------------------------------------------------------------------ *
   *  DOM
   * ------------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }
  var stage = $('gameStage');
  var hud = $('hud');
  var menuScreen = $('menuScreen');
  var pauseScreen = $('pauseScreen');
  var overScreen = $('overScreen');
  var startBtn = $('startBtn');
  var soundBtn = $('soundBtn');
  var pauseBtn = $('pauseBtn');
  var menuSoundBtn = $('menuSoundBtn');
  var menuSoundLabel = $('menuSoundLabel');
  var menuBest = $('menuBest');
  var resumeBtn = $('resumeBtn');
  var restartFromPauseBtn = $('restartFromPauseBtn');
  var homeFromPauseBtn = $('homeFromPauseBtn');
  var againBtn = $('againBtn');
  var homeFromOverBtn = $('homeFromOverBtn');
  var scoreValue = $('scoreValue');
  var distanceValue = $('distanceValue');
  var coinValue = $('coinValue');
  var timeValue = $('timeValue');
  var timerCard = $('timerCard');
  var slowMeter = $('slowMeter');
  var slowTime = $('slowTime');
  var slowFill = $('slowFill');
  var coachTip = $('coachTip');
  var coachText = $('coachText');
  var touchHoldBtn = $('touchHoldBtn');
  var confettiLayer = $('confettiLayer');
  var resultBurst = $('resultBurst');
  var resultSub = $('resultSub');
  var finalScore = $('finalScore');
  var finalDistance = $('finalDistance');
  var finalCoins = $('finalCoins');
  var finalBest = $('finalBest');

  /* ------------------------------------------------------------------ *
   *  小工具
   * ------------------------------------------------------------------ */
  function mod(n, m) { return ((n % m) + m) % m; }
  function hash01(n) {
    var s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function fmt(n) {
    return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function readStore(key, fallback) {
    try {
      var v = parseInt(window.localStorage.getItem(key), 10);
      return isFinite(v) ? v : fallback;
    } catch (e) { return fallback; }
  }
  function writeStore(key, val) {
    try { window.localStorage.setItem(key, String(val)); } catch (e) {}
  }

  var bestScore = readStore(BEST_KEY, 0);
  var soundEnabled = readStore(SOUND_KEY, 1) !== 0;
  var audio = new AudioEngine(soundEnabled);
  var state = 'menu';
  var dpr = 1;
  var isTouch = false;
  var simTime = 0;
  var lastFrame = 0;

  var game = {
    coins: 0,
    timeLeft: C.DURATION,
    lastTickSec: 0,
    lastTimeShown: -1,
    coachKey: '',
    coinStreak: 0,
    coinTimer: 0,
    slowShown: false,
    demo: true
  };
  var fx = { shake: 0, bombFlash: 0, petalAcc: 0 };
  var anim = { phase: 0, blinkTimer: 2.2, blink: 0, happyPulse: 0, landPulse: 0 };
  var cam = { x: 0, y: 0 };
  var coinIndex = 0;
  var bombIndex = 0;
  var particles = [];
  var floats = [];
  var input = { holding: false };
  var heldSources = new Set();
  var canvasPointers = new Set();
  var btnPointer = null;
  var course = World.buildCourse();
  var player = World.createPlayer(0);
  var textCache = new WeakMap();

  function setText(el, txt) {
    if (!el) return;
    if (textCache.get(el) !== txt) {
      textCache.set(el, txt);
      el.textContent = txt;
    }
  }

  /* ================================================================== *
   *  画布：底层场景预渲染
   * ================================================================== */

  function makeLayer(w, h, draw) {
    var scale = 1.5;
    var cvs = document.createElement('canvas');
    cvs.width = Math.ceil(w * scale);
    cvs.height = Math.ceil(h * scale);
    var c = cvs.getContext('2d');
    c.scale(scale, scale);
    draw(c);
    return { canvas: cvs, w: w, h: h };
  }

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function fillRR(c, x, y, w, h, r, fill, stroke, lw) {
    rr(c, x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 3; c.stroke(); }
  }

  function fillCircle(c, x, y, r, fill, stroke, lw) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 3; c.stroke(); }
  }

  function fillEllipse(c, x, y, rx, ry, fill, stroke, lw, rot) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 3; c.stroke(); }
  }

  function starPath(c, cx, cy, outer, inner, points, rot) {
    c.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 ? inner : outer;
      var a = rot + i * Math.PI / points;
      var x = cx + Math.cos(a) * r;
      var y = cy + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
  }

  function fillStar(c, cx, cy, outer, inner, points, fill, stroke, lw, rot) {
    starPath(c, cx, cy, outer, inner, points, rot == null ? -Math.PI / 2 : rot);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.lineJoin = 'round'; c.stroke(); }
  }

  function ridgeValueAt(baseY, comps, x) {
    var t = (x / 1280) * TAU;
    var y = baseY;
    for (var i = 0; i < comps.length; i++) {
      var q = comps[i];
      y -= q.amp * (0.5 + 0.5 * Math.sin(t * q.k + q.phase));
    }
    return y;
  }

  function periodicRidge(c, baseY, comps, top, bottom, opts) {
    opts = opts || {};
    var x, y;
    c.beginPath();
    for (x = 0; x <= 1280; x += 8) {
      y = ridgeValueAt(baseY, comps, x);
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.lineTo(1280, opts.fillBottom || 720);
    c.lineTo(0, opts.fillBottom || 720);
    c.closePath();
    var g = c.createLinearGradient(0, baseY - 130, 0, Math.min(opts.fillBottom || 720, baseY + 250));
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fill();
    if (opts.highlight) {
      c.save();
      c.beginPath();
      for (x = 0; x <= 1280; x += 8) {
        y = ridgeValueAt(baseY, comps, x);
        if (x === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = opts.highlight;
      c.lineWidth = opts.highlightWidth || 5;
      c.lineJoin = 'round';
      c.stroke();
      c.restore();
    }
  }

  function drawLayerTree(c, x, baseY, s, palette) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    var outline = palette.outline || '#326d48';
    fillRR(c, -11, -60, 22, 64, 9, '#b57b51', '#67432d', 4);
    c.fillStyle = 'rgba(255,255,255,.16)';
    rr(c, -6, -53, 5, 44, 3);
    c.fill();
    var blobs = [[0, -106, 48], [-36, -79, 36], [36, -81, 38], [-6, -139, 36]];
    var i, b;
    for (i = 0; i < blobs.length; i++) {
      b = blobs[i];
      fillCircle(c, b[0], b[1], b[2] + 4, outline);
    }
    for (i = 0; i < blobs.length; i++) {
      b = blobs[i];
      fillCircle(c, b[0], b[1], b[2], palette.leaf);
    }
    c.fillStyle = palette.shade || 'rgba(40,128,80,.35)';
    c.beginPath();
    c.ellipse(28, -70, 34, 27, 0.2, 0, TAU);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.15)';
    fillCircle(c, -22, -125, 15, 'rgba(255,255,255,.15)');
    fillCircle(c, 26, -107, 10, 'rgba(255,255,255,.1)');
    if (palette.fruit) {
      c.fillStyle = palette.fruit;
      fillCircle(c, -29, -86, 6, palette.fruit);
      fillCircle(c, 35, -102, 5.5, palette.fruit);
      fillCircle(c, 5, -142, 5, palette.fruit);
    }
    c.restore();
  }

  function drawLayerWindow(c, x, y, w, h) {
    c.save();
    rr(c, x, y, w, h, 5);
    c.fillStyle = '#9cdff3';
    c.fill();
    c.clip();
    c.fillStyle = 'rgba(255,255,255,.42)';
    c.beginPath();
    c.moveTo(x + w * 0.56, y);
    c.lineTo(x + w * 0.82, y);
    c.lineTo(x + w * 0.36, y + h);
    c.lineTo(x + w * 0.1, y + h);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(37,82,110,.16)';
    c.fillRect(x, y + h * 0.72, w, h * 0.3);
    c.restore();
    rr(c, x, y, w, h, 5);
    c.strokeStyle = '#624437';
    c.lineWidth = 3.4;
    c.stroke();
    c.save();
    c.strokeStyle = '#624437';
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    if (w > 34) {
      c.beginPath();
      c.moveTo(x + w / 2, y + 2);
      c.lineTo(x + w / 2, y + h - 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(x + 2, y + h / 2);
    c.lineTo(x + w - 2, y + h / 2);
    c.stroke();
    c.restore();
    c.fillStyle = 'rgba(90,64,48,.25)';
    c.fillRect(x - 3, y + h + 2, w + 6, 4);
  }

  function drawAwning(c, x, y, w) {
    var n = 6;
    var sw = w / n;
    for (var i = 0; i < n; i++) {
      c.beginPath();
      c.moveTo(x + i * sw, y);
      c.lineTo(x + (i + 1) * sw, y);
      c.lineTo(x + (i + 1) * sw, y + 15);
      c.arc(x + i * sw + sw / 2, y + 15, sw / 2, 0, Math.PI);
      c.closePath();
      c.fillStyle = i % 2 ? '#fff3dc' : '#ff7770';
      c.fill();
      c.strokeStyle = '#5d4134';
      c.lineWidth = 2.8;
      c.lineJoin = 'round';
      c.stroke();
    }
    fillRR(c, x - 4, y - 6, w + 8, 8, 4, '#fff3dc', '#5d4134', 3);
  }

  function drawFlowerBox(c, x, y, w) {
    fillRR(c, x, y, w, 10, 3, '#b87852', '#5f4333', 2.8);
    var n = Math.max(2, Math.round(w / 13));
    for (var i = 0; i < n; i++) {
      var fx = x + (i + 0.5) * (w / n);
      fillCircle(c, fx, y - 3, 4.5, i % 2 ? '#fff0a8' : '#ff9da8', '#6a4637', 2);
      fillCircle(c, fx, y - 3, 1.7, '#ffc247');
    }
  }

  function drawHouse(c, cx, baseY, w, wallH, o) {
    var left = cx - w / 2;
    var top = baseY - wallH;
    var roofH = Math.round(w * 0.43);
    var peakY = top - roofH;
    var i;

    c.fillStyle = 'rgba(28,91,58,.16)';
    fillEllipse(c, cx + 8, baseY + 6, w * 0.63, 12, 'rgba(28,91,58,.16)');

    if (o.chimney) {
      var chX = cx + w * 0.21;
      var chW = Math.max(15, w * 0.13);
      var chTop = top - roofH * 0.92;
      fillRR(c, chX, chTop, chW, roofH + 22, 4, o.chimneyColor || '#e6a071', '#5f4334', 4);
      fillRR(c, chX - 4, chTop - 7, chW + 8, 11, 4, '#f5c096', '#5f4334', 3.2);
      c.fillStyle = 'rgba(255,255,255,.58)';
      fillCircle(c, chX + chW + 6, chTop - 18, 9, 'rgba(255,255,255,.55)');
      fillCircle(c, chX + chW + 18, chTop - 30, 6.5, 'rgba(255,255,255,.45)');
      fillCircle(c, chX + chW + 6, chTop - 37, 4.5, 'rgba(255,255,255,.35)');
    }

    fillRR(c, left, top, w, wallH + 8, 10, o.wall, '#5c4234', 4.4);
    c.save();
    rr(c, left + 4, top + 4, w - 8, wallH, 8);
    c.clip();
    c.fillStyle = 'rgba(88,63,45,.08)';
    c.fillRect(left, top + wallH * 0.72, w, wallH);
    c.restore();

    // 屋顶
    c.beginPath();
    c.moveTo(left - 16, top + 7);
    c.lineTo(cx - 2, peakY - 5);
    c.quadraticCurveTo(cx + 6, peakY - 11, cx + 15, peakY - 4);
    c.lineTo(left + w + 16, top + 7);
    c.quadraticCurveTo(cx + 2, top + 2, left - 16, top + 7);
    c.closePath();
    c.fillStyle = o.roof;
    c.fill();
    c.strokeStyle = '#594034';
    c.lineWidth = 4.4;
    c.lineJoin = 'round';
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.3)';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(left + 7, top - 2);
    c.lineTo(cx - 8, peakY + 6);
    c.stroke();
    c.strokeStyle = 'rgba(62,38,27,.3)';
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(left - 2, top + 11);
    c.lineTo(left + w + 2, top + 11);
    c.stroke();
    if (o.roofBand) {
      c.strokeStyle = o.roofBand;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(left + 9, top - 8);
      c.lineTo(left + w - 9, top - 8);
      c.stroke();
    }

    var doorW = Math.max(25, Math.round(w * 0.24));
    var doorH = Math.min(wallH - 14, Math.round(wallH * 0.6));

    if (o.shop) {
      var sw = Math.round(w * 0.5);
      var sh = Math.round(wallH * 0.46);
      var sx = left + w * 0.09;
      var sy = top + wallH * 0.25;
      drawLayerWindow(c, sx, sy, sw, sh);
      drawAwning(c, sx - 5, sy - 4, sw + 10);

      var dx = left + w * 0.74;
      var dw = Math.round(w * 0.19);
      fillRR(c, dx - 3, baseY - doorH - 3, dw + 6, doorH + 6, 11, '#f3e0bf', '#5c4234', 3.2);
      fillRR(c, dx, baseY - doorH, dw, doorH, 9, o.door, '#5c4234', 3.2);
      c.strokeStyle = 'rgba(255,255,255,.24)';
      c.lineWidth = 2.5;
      rr(c, dx + 4.5, baseY - doorH + 6, dw - 9, doorH - 12, 6);
      c.stroke();
      fillCircle(c, dx + dw - 6, baseY - doorH * 0.45, 3, '#ffd56b', '#8d5b1b', 2);
    } else {
      var ww = Math.round(w * 0.2);
      var wh = Math.round(ww * 1.08);
      var wy = top + wallH * 0.27;
      drawLayerWindow(c, left + w * 0.12, wy, ww, wh);
      drawLayerWindow(c, left + w * 0.68, wy, ww, wh);
      if (o.flowers) {
        drawFlowerBox(c, left + w * 0.1, wy + wh + 8, ww + w * 0.04);
        drawFlowerBox(c, left + w * 0.66, wy + wh + 8, ww + w * 0.04);
      }
      var ddx = cx - doorW / 2;
      fillRR(c, ddx - 3, baseY - doorH - 3, doorW + 6, doorH + 6, 11, '#f3e0bf', '#5c4234', 3.2);
      fillRR(c, ddx, baseY - doorH, doorW, doorH, 9, o.door, '#5c4234', 3.2);
      c.strokeStyle = 'rgba(255,255,255,.24)';
      c.lineWidth = 2.5;
      rr(c, ddx + 5, baseY - doorH + 7, doorW - 10, doorH - 13, 6);
      c.stroke();
      fillCircle(c, ddx + doorW - 7, baseY - doorH * 0.47, 3, '#ffd56b', '#8d5b1b', 2);
      fillRR(c, ddx - 8, baseY - 2, doorW + 16, 9, 4, '#d4b28a', '#5c4234', 3);
    }
  }

  function drawWindmill(c, x, baseY, s) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    c.fillStyle = 'rgba(28,91,58,.15)';
    fillEllipse(c, 6, 7, 40, 10, 'rgba(28,91,58,.16)');
    c.beginPath();
    c.moveTo(-25, 4);
    c.lineTo(-13, -106);
    c.lineTo(13, -106);
    c.lineTo(25, 4);
    c.closePath();
    c.fillStyle = '#fff0d5';
    c.fill();
    c.strokeStyle = '#5c4234';
    c.lineWidth = 4.2;
    c.lineJoin = 'round';
    c.stroke();
    c.strokeStyle = 'rgba(92,66,52,.22)';
    c.lineWidth = 3;
    for (var b = -82; b <= -22; b += 30) {
      c.beginPath();
      c.moveTo(-19, b);
      c.lineTo(19, b);
      c.stroke();
    }
    fillRR(c, -10, -31, 20, 34, 9, '#ad6e4e', '#5c4234', 3.2);
    fillCircle(c, 5, -16, 2.5, '#ffd56b', '#8d5b1b', 1.6);
    c.beginPath();
    c.moveTo(-20, -103);
    c.quadraticCurveTo(0, -132, 20, -103);
    c.closePath();
    c.fillStyle = '#ef7d68';
    c.fill();
    c.strokeStyle = '#5c4234';
    c.lineWidth = 4;
    c.stroke();

    c.save();
    c.translate(0, -111);
    c.rotate(0.55);
    for (var i = 0; i < 4; i++) {
      c.save();
      c.rotate(i * Math.PI / 2);
      c.beginPath();
      c.moveTo(-3, -4);
      c.lineTo(34, -10);
      c.lineTo(52, 0);
      c.lineTo(34, 10);
      c.lineTo(-3, 4);
      c.closePath();
      c.fillStyle = '#fff3df';
      c.fill();
      c.strokeStyle = '#5c4234';
      c.lineWidth = 3.2;
      c.lineJoin = 'round';
      c.stroke();
      c.strokeStyle = '#f08b6f';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(29, -6);
      c.lineTo(29, 6);
      c.stroke();
      c.restore();
    }
    c.restore();
    fillCircle(c, 0, -111, 7.5, '#ffd469', '#5c4234', 3.2);
    fillCircle(c, -2, -113, 2.2, 'rgba(255,255,255,.65)');
    c.restore();
  }

  function drawLayerBush(c, x, baseY, s, light, dark, outline) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    var blobs = [[0, -28, 36], [-29, -17, 25], [29, -16, 26]];
    for (var i = 0; i < blobs.length; i++) fillCircle(c, blobs[i][0], blobs[i][1], blobs[i][2] + 4, outline);
    for (var j = 0; j < blobs.length; j++) fillCircle(c, blobs[j][0], blobs[j][1], blobs[j][2], light);
    fillEllipse(c, 18, -7, 30, 15, dark);
    fillCircle(c, -13, -37, 9, 'rgba(255,255,255,.16)');
    c.fillStyle = '#fff5a8';
    fillCircle(c, -25, -26, 4.5, '#fff2a6', '#8d6a2c', 1.8);
    fillCircle(c, 15, -35, 4, '#ffb1b9', '#8d4b51', 1.8);
    fillCircle(c, -25 + 40, -20, 3.5, '#fff2a6', '#8d6a2c', 1.8);
    c.restore();
  }

  function drawLayerMushroom(c, x, baseY, s) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    fillRR(c, -7, -23, 14, 25, 6, '#fff1db', '#6b4a38', 3);
    c.beginPath();
    c.moveTo(-27, -20);
    c.quadraticCurveTo(-24, -52, 0, -52);
    c.quadraticCurveTo(24, -52, 27, -20);
    c.quadraticCurveTo(0, -11, -27, -20);
    c.closePath();
    c.fillStyle = '#ff7168';
    c.fill();
    c.strokeStyle = '#6b4235';
    c.lineWidth = 3.2;
    c.lineJoin = 'round';
    c.stroke();
    fillCircle(c, -12, -33, 4.5, '#fff6e6');
    fillCircle(c, 9, -38, 5.2, '#fff6e6');
    fillCircle(c, 15, -26, 3.2, '#fff6e6');
    c.restore();
  }

  function drawLayerTallFlower(c, x, baseY, s, petal) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    c.strokeStyle = '#2f784d';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(-5, -25, 2, -50);
    c.stroke();
    fillEllipse(c, -12, -22, 13, 6, '#66c573', '#2f784d', 2.6, -0.5);
    fillEllipse(c, 13, -31, 12, 5.5, '#75cf7b', '#2f784d', 2.6, 0.45);
    for (var i = 0; i < 5; i++) {
      var a = i * TAU / 5 - Math.PI / 2;
      fillCircle(c, 2 + Math.cos(a) * 12, -54 + Math.sin(a) * 12, 8.5, petal, '#6d4838', 2.8);
    }
    fillCircle(c, 2, -54, 7, '#ffd45a', '#8d5c1b', 2.4);
    c.restore();
  }

  function buildBackgroundLayers() {
    var FAR1 = { base: 406, comps: [{ k: 2, amp: 88, phase: 0.6 }, { k: 5, amp: 26, phase: 1.8 }, { k: 11, amp: 8, phase: 2.7 }] };
    var FAR2 = { base: 450, comps: [{ k: 3, amp: 62, phase: 0.2 }, { k: 7, amp: 22, phase: 1.2 }, { k: 13, amp: 7, phase: 2.9 }] };
    var BACK = { base: 502, comps: [{ k: 2, amp: 42, phase: 0.9 }, { k: 5, amp: 16, phase: 2.4 }] };
    var FRONT = { base: 560, comps: [{ k: 3, amp: 28, phase: 0.7 }, { k: 8, amp: 10, phase: 1.9 }] };
    var NEAR = { base: 610, comps: [{ k: 3, amp: 24, phase: 1.2 }, { k: 7, amp: 9, phase: 2.6 }] };

    var farLayer = makeLayer(1280, 720, function (c) {
      periodicRidge(c, FAR1.base, FAR1.comps, '#b6e8de', '#89d5c8', {
        highlight: 'rgba(255,255,255,.22)', highlightWidth: 6
      });
      periodicRidge(c, FAR2.base, FAR2.comps, '#8bd6c5', '#60b8ab', {
        highlight: 'rgba(255,255,255,.16)', highlightWidth: 5
      });
      // 远山雪顶
      var caps = [
        [158, ridgeValueAt(FAR1.base, FAR1.comps, 158)],
        [563, ridgeValueAt(FAR1.base, FAR1.comps, 563)],
        [1050, ridgeValueAt(FAR1.base, FAR1.comps, 1050)]
      ];
      for (var i = 0; i < caps.length; i++) {
        var cx = caps[i][0], cy = caps[i][1];
        c.beginPath();
        c.moveTo(cx - 30, cy + 34);
        c.quadraticCurveTo(cx - 14, cy + 10, cx - 2, cy + 2);
        c.quadraticCurveTo(cx + 3, cy + 8, cx + 10, cy + 12);
        c.quadraticCurveTo(cx + 20, cy + 20, cx + 31, cy + 35);
        c.quadraticCurveTo(cx + 8, cy + 26, cx - 4, cy + 31);
        c.quadraticCurveTo(cx - 14, cy + 25, cx - 30, cy + 34);
        c.closePath();
        c.fillStyle = 'rgba(255,251,239,.7)';
        c.fill();
      }
      var haze = c.createLinearGradient(0, 390, 0, 590);
      haze.addColorStop(0, 'rgba(255,248,226,0)');
      haze.addColorStop(1, 'rgba(255,248,226,.42)');
      c.fillStyle = haze;
      c.fillRect(0, 390, 1280, 240);
      // 远处飞鸟
      c.strokeStyle = 'rgba(64,112,124,.5)';
      c.lineWidth = 3;
      c.lineCap = 'round';
      var birds = [[230, 206, 0.8], [286, 182, 1], [861, 166, 0.9], [905, 185, 0.7]];
      for (var b = 0; b < birds.length; b++) {
        var bx = birds[b][0], by = birds[b][1], bs = birds[b][2];
        c.beginPath();
        c.moveTo(bx - 13 * bs, by + 3 * bs);
        c.quadraticCurveTo(bx - 5 * bs, by - 7 * bs, bx, by);
        c.quadraticCurveTo(bx + 5 * bs, by - 7 * bs, bx + 13 * bs, by + 3 * bs);
        c.stroke();
      }
    });

    var midLayer = makeLayer(1280, 720, function (c) {
      periodicRidge(c, BACK.base, BACK.comps, '#a8e584', '#76cf77', {
        highlight: 'rgba(233,255,188,.55)', highlightWidth: 5
      });

      function hillBackY(x) { return ridgeValueAt(BACK.base, BACK.comps, x); }

      // 后排的小树与灌木
      drawLayerTree(c, 45, hillBackY(45) + 8, 0.52, { leaf: '#59b86c', shade: 'rgba(38,120,74,.28)', outline: '#3b8154' });
      drawLayerTree(c, 300, hillBackY(300) + 8, 0.66, { leaf: '#63c173', shade: 'rgba(38,120,74,.28)', outline: '#3b8154', fruit: '#ffd263' });
      drawLayerTree(c, 565, hillBackY(565) + 8, 0.48, { leaf: '#55b36b', shade: 'rgba(38,120,74,.28)', outline: '#3b8154' });
      drawLayerTree(c, 813, hillBackY(813) + 8, 0.58, { leaf: '#65c476', shade: 'rgba(38,120,74,.28)', outline: '#3b8154' });
      drawLayerTree(c, 1226, hillBackY(1226) + 8, 0.62, { leaf: '#5cba6f', shade: 'rgba(38,120,74,.28)', outline: '#3b8154', fruit: '#ff9a8c' });

      // 云朵镇的小房子
      drawHouse(c, 166, hillBackY(166) + 12, 96, 80, {
        wall: '#fff1d9', roof: '#ef7c67', door: '#a56045', chimney: true, flowers: true
      });
      drawHouse(c, 418, hillBackY(418) + 14, 112, 88, {
        wall: '#ffe8c3', roof: '#f4a33f', door: '#8c5a44', chimney: true, flowers: false,
        roofBand: '#ffd67a'
      });
      drawHouse(c, 681, hillBackY(681) + 15, 134, 94, {
        wall: '#fff5e3', roof: '#5cb8db', door: '#3e98a5', shop: true, chimney: false, roofBand: '#a5e0f0'
      });
      drawHouse(c, 1134, hillBackY(1134) + 13, 102, 80, {
        wall: '#ffead9', roof: '#dd88a7', door: '#9a5f55', chimney: true, flowers: true, roofBand: '#ffc6d4'
      });
      drawWindmill(c, 927, hillBackY(927) + 13, 0.92);

      periodicRidge(c, FRONT.base, FRONT.comps, '#69ca78', '#44a860', {
        highlight: 'rgba(210,247,168,.42)', highlightWidth: 4
      });

      // 前坡的小花点缀
      var seeds = [40, 120, 226, 318, 512, 602, 760, 842, 1014, 1096, 1184, 1262];
      for (var i = 0; i < seeds.length; i++) {
        var x = seeds[i];
        var y = ridgeValueAt(FRONT.base, FRONT.comps, x) + 8 + (i % 3) * 7;
        fillCircle(c, x, y, 3.4, i % 2 ? '#fff0a2' : '#ffc4c9', '#6f7a44', 1.5);
        if (i % 2 === 0) {
          fillCircle(c, x + 22, y + 17, 2.8, '#fff8e6');
          fillCircle(c, x - 15, y + 25, 2.6, '#ffe57d');
        }
      }
    });

    var nearLayer = makeLayer(1280, 720, function (c) {
      periodicRidge(c, NEAR.base, NEAR.comps, '#54ba6c', '#369858', {
        highlight: 'rgba(191,240,158,.45)', highlightWidth: 4
      });
      function nearY(x) { return ridgeValueAt(NEAR.base, NEAR.comps, x); }

      drawLayerBush(c, 30, nearY(30) + 15, 1.1, '#58bd6c', 'rgba(43,126,77,.3)', '#2e704b');
      drawLayerBush(c, 1110, nearY(1110) + 16, 1.25, '#5cc271', 'rgba(43,126,77,.3)', '#2e704b');
      drawLayerBush(c, 1260, nearY(1260) + 15, 0.95, '#53b66a', 'rgba(43,126,77,.3)', '#2e704b');

      drawLayerMushroom(c, 612, nearY(612) + 10, 0.9);
      drawLayerMushroom(c, 1030, nearY(1030) + 12, 0.68);
      drawLayerTallFlower(c, 574, nearY(574) + 9, 0.92, '#ff99a8');
      drawLayerTallFlower(c, 658, nearY(658) + 9, 0.7, '#fff1a6');
      drawLayerTallFlower(c, 358, nearY(358) + 12, 0.8, '#ffc7dc');
      drawLayerTallFlower(c, 1162, nearY(1162) + 9, 0.75, '#fff0a1');
      drawLayerBush(c, 690, nearY(690) + 14, 0.62, '#62c475', 'rgba(43,126,77,.3)', '#2e704b');
      drawLayerBush(c, 222, nearY(222) + 14, 0.6, '#62c475', 'rgba(43,126,77,.3)', '#2e704b');
    });

    return { far: farLayer, mid: midLayer, near: nearLayer };
  }

  var layers = buildBackgroundLayers();
  var sprites = buildSprites();

  /* ================================================================== *
   *  实时场景：天空、云、太阳、地形
   * ================================================================== */

  var clouds = [
    { x: 110, y: 96, s: 0.95, v: 5, a: 0.92 },
    { x: 470, y: 176, s: 0.6, v: 4, a: 0.62 },
    { x: 770, y: 74, s: 1.1, v: 8, a: 0.88 },
    { x: 1160, y: 196, s: 0.56, v: 3, a: 0.56 },
    { x: 1390, y: 112, s: 0.82, v: 6, a: 0.82 },
    { x: 1730, y: 58, s: 0.5, v: 3, a: 0.5 }
  ];

  /* 天空、太阳、云朵和金币是每帧都要出现的大面积元素：预渲染成小贴图，
     运行时只做 drawImage，低配设备上的帧率会稳定很多。 */

  function paintSky(c) {
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#61cfff');
    g.addColorStop(0.38, '#97e7ff');
    g.addColorStop(0.68, '#d5f7ff');
    g.addColorStop(1, '#fff2cf');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    var glow = c.createRadialGradient(W * 0.62, H * 0.76, 30, W * 0.62, H * 0.76, 560);
    glow.addColorStop(0, 'rgba(255,241,190,.6)');
    glow.addColorStop(0.55, 'rgba(255,241,190,.18)');
    glow.addColorStop(1, 'rgba(255,241,190,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
  }

  function paintSun(c) {
    c.save();
    c.translate(180, 180);
    var glow = c.createRadialGradient(0, 0, 34, 0, 0, 180);
    glow.addColorStop(0, 'rgba(255,242,164,.62)');
    glow.addColorStop(0.48, 'rgba(255,237,156,.22)');
    glow.addColorStop(1, 'rgba(255,237,156,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, 0, 180, 0, TAU);
    c.fill();

    c.save();
    c.rotate(0.18);
    c.fillStyle = 'rgba(255,229,137,.42)';
    for (var i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      rr(c, 78, -7, 27, 14, 7);
      c.fill();
    }
    c.restore();

    c.beginPath();
    c.arc(0, 0, 62, 0, TAU);
    var body = c.createRadialGradient(-16, -18, 6, 0, 0, 68);
    body.addColorStop(0, '#fffacb');
    body.addColorStop(0.62, '#ffe47e');
    body.addColorStop(1, '#ffc759');
    c.fillStyle = body;
    c.fill();
    c.strokeStyle = '#eeb13e';
    c.lineWidth = 4.2;
    c.stroke();

    // 闭眼微笑的小太阳
    c.strokeStyle = '#b87824';
    c.lineWidth = 4.6;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(-21, -5, 9.5, 0.16 * Math.PI, 0.84 * Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(19, -5, 9.5, 0.16 * Math.PI, 0.84 * Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(0, 10, 14, 0.18 * Math.PI, 0.82 * Math.PI);
    c.stroke();
    c.fillStyle = 'rgba(255,132,98,.36)';
    c.beginPath();
    c.ellipse(-36, 9, 9, 5, -0.1, 0, TAU);
    c.fill();
    c.beginPath();
    c.ellipse(35, 9, 9, 5, 0.1, 0, TAU);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.38)';
    c.beginPath();
    c.ellipse(-24, -34, 15, 8, -0.6, 0, TAU);
    c.fill();
    c.restore();
  }

  function paintCloud(c) {
    c.save();
    c.translate(110, 68);
    var puffs = [[-55, 6, 26], [-22, -10, 36], [20, -20, 42], [58, -5, 32], [88, 9, 23]];
    var i;
    c.fillStyle = '#bde7f2';
    for (i = 0; i < puffs.length; i++) {
      c.beginPath();
      c.arc(puffs[i][0] + 4, puffs[i][1] + 8, puffs[i][2], 0, TAU);
      c.fill();
    }
    rr(c, -66, 8, 154, 34, 17);
    c.fill();
    c.fillStyle = '#ffffff';
    for (i = 0; i < puffs.length; i++) {
      c.beginPath();
      c.arc(puffs[i][0], puffs[i][1], puffs[i][2], 0, TAU);
      c.fill();
    }
    rr(c, -66, 0, 154, 36, 18);
    c.fill();
    c.fillStyle = 'rgba(219,246,255,.55)';
    rr(c, -58, 22, 136, 11, 5.5);
    c.fill();
    c.restore();
  }

  function paintCoinSprite(c) {
    c.save();
    c.translate(46, 46);
    var glow = c.createRadialGradient(0, 0, 3, 0, 0, 36);
    glow.addColorStop(0, 'rgba(255,222,92,.4)');
    glow.addColorStop(1, 'rgba(255,222,92,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, 0, 36, 0, TAU);
    c.fill();
    fillCircle(c, 1.2, 2.2, 22, '#b36915');
    fillCircle(c, 0, 0, 21.5, '#ffc63d', '#9d5a13', 3.2);
    fillCircle(c, 0, 0, 15.2, '#ffe471', '#efa21d', 2.4);
    fillEllipse(c, 0, 2.8, 5.4, 4.4, '#d58116');
    fillCircle(c, -6.1, -3.3, 2.3, '#d58116');
    fillCircle(c, -2.1, -5.7, 2.3, '#d58116');
    fillCircle(c, 2.4, -5.5, 2.3, '#d58116');
    fillCircle(c, 6.3, -2.9, 2.2, '#d58116');
    c.strokeStyle = 'rgba(255,255,255,.82)';
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, 17.6, Math.PI * 1.08, Math.PI * 1.42);
    c.stroke();
    c.restore();
  }

  function buildSprites() {
    return {
      sky: makeLayer(W, H, paintSky),
      sun: makeLayer(360, 360, paintSun),
      cloud: makeLayer(230, 140, paintCloud),
      coin: makeLayer(92, 92, paintCoinSprite)
    };
  }

  function drawSky() {
    ctx.drawImage(sprites.sky.canvas, -20, -20, W + 40, H + 40);
  }

  function drawSun(time) {
    var sx = W - 198;
    var sy = 128 - cam.y * 0.025;
    var pulse = 1 + Math.sin(time * 1.15) * 0.018;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(pulse, pulse);
    ctx.drawImage(sprites.sun.canvas, -180, -180, 360, 360);
    ctx.restore();
  }

  function drawCloud(x, y, s, a) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sprites.cloud.canvas, x - 110 * s, y - 68 * s, 230 * s, 140 * s);
    ctx.restore();
  }

  function drawClouds(time) {
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      var px = mod(c.x - cam.x * 0.06 - time * c.v, 1600) - 120;
      var py = c.y - cam.y * 0.045 + Math.sin(time * 0.25 + c.x * 0.01) * 4;
      if (px > -220 && px < W + 220) drawCloud(px, py, c.s, c.a);
    }
  }

  function drawTiledLayer(layer, offsetX, y, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    var start = -mod(offsetX, layer.w);
    for (var x = start; x < W + 90; x += layer.w) {
      ctx.drawImage(layer.canvas, x, y, layer.w, layer.h);
    }
    ctx.restore();
  }

  function drawTerrain(time) {
    var left = cam.x - 48;
    var right = cam.x + W + 48;
    var step = 16;
    var pts = [];
    var minY = H;
    var x;
    for (x = left; x <= right + step; x += step) {
      var wx = Math.min(x, right + step);
      var sy = terrainY(wx) - cam.y;
      pts.push([wx - cam.x, sy]);
      if (sy < minY) minY = sy;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[pts.length - 1][0], H + 500);
    ctx.lineTo(pts[0][0], H + 500);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, Math.max(140, minY - 30), 0, H + 120);
    g.addColorStop(0, '#96e27d');
    g.addColorStop(0.26, '#6bd073');
    g.addColorStop(0.6, '#48b166');
    g.addColorStop(1, '#2c895c');
    ctx.fillStyle = g;
    ctx.fill();

    function ridge(off, color, width) {
      ctx.beginPath();
      for (var k = 0; k < pts.length; k++) {
        if (k === 0) ctx.moveTo(pts[k][0], pts[k][1] + off);
        else ctx.lineTo(pts[k][0], pts[k][1] + off);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    ridge(46, 'rgba(37,126,77,.12)', 18);
    ridge(108, 'rgba(31,110,70,.11)', 26);
    ridge(182, 'rgba(24,88,62,.1)', 36);
    ridge(1, '#2f7c50', 11);
    ridge(-3, '#9ee884', 5);

    // 草坡深处的三叶草、野花和草丛，让大片绿色更有层次
    var rows = [
      { d: 42, alpha: 0.82, step: 92, tone: 0 },
      { d: 84, alpha: 0.76, step: 110, tone: 1 },
      { d: 130, alpha: 0.68, step: 124, tone: 1 },
      { d: 180, alpha: 0.6, step: 142, tone: 2 },
      { d: 234, alpha: 0.52, step: 160, tone: 2 }
    ];
    for (var row = 0; row < rows.length; row++) {
      var info = rows[row];
      var rowStart = Math.floor((cam.x - 110) / info.step) * info.step;
      for (var rx = rowStart; rx <= cam.x + W + 110; rx += info.step) {
        var rcell = Math.floor(rx / info.step);
        var seed = rcell * 5.17 + info.d * 0.013 + 7.7;
        if (hash01(seed) < 0.27) continue;
        var rwx = rx + (hash01(seed + 1.3) - 0.5) * info.step * 0.72;
        var rsy = terrainY(rwx) - cam.y + info.d + (hash01(seed + 2.1) - 0.5) * 18;
        var rsx = rwx - cam.x;
        if (rsy < -50 || rsy > H + 60) continue;
        var kind = hash01(seed + 4.4);
        var rsize = hash01(seed + 3.3);
        ctx.save();
        ctx.globalAlpha = info.alpha;
        if (kind < 0.6) {
          drawGroundTuft(rsx, rsy, 0.56 + rsize * (info.tone === 0 ? 0.32 : 0.2),
            info.tone === 0 ? '#8bdd80' : '#6bcb7c',
            info.tone === 0 ? '#55b672' : '#45a46a');
        } else if (kind < 0.86) {
          drawGroundFlower(rsx, rsy, 0.56 + rsize * 0.23,
            info.tone === 0 ? '#fff7e2' : info.tone === 1 ? '#ffe995' : '#ffd6dd',
            '#ffd462');
        } else {
          drawGroundClover(rsx, rsy, 0.8 + rsize * 0.38,
            info.tone === 0 ? '#69c77b' : '#53b16f',
            info.tone === 0 ? '#8bd88d' : '#71c47f');
        }
        ctx.restore();
      }
    }

    // 草叶与小花
    var startX = Math.floor((cam.x - 60) / 46) * 46;
    for (var gx = startX; gx <= cam.x + W + 70; gx += 46) {
      var cell = Math.floor(gx / 46);
      var r = hash01(cell * 1.37 + 11.2);
      var wx2 = gx + (r - 0.5) * 32;
      var gy = terrainY(wx2) - cam.y;
      if (gy > H + 70 || gy < -70) continue;
      var sx2 = wx2 - cam.x;
      var r2 = hash01(cell * 2.11 + 3.7);
      if (r2 < 0.72) {
        drawGroundTuft(sx2, gy + 2, 0.72 + r2 * 0.7, r > 0.48 ? '#9ee586' : '#7bd374', r > 0.58 ? '#4ab26b' : '#5dbf70');
      } else if (r2 < 0.9) {
        drawGroundFlower(sx2, gy - 2, 0.72 + r * 0.5, r > 0.5 ? '#fff8e3' : '#ffe886', r > 0.52 ? '#ff9e8a' : '#ffd0db');
      } else {
        ctx.fillStyle = 'rgba(41,125,78,.28)';
        ctx.beginPath();
        ctx.ellipse(sx2, gy + 2, 14, 5, 0, 0, TAU);
        ctx.fill();
        fillCircle(ctx, sx2 - 8, gy - 2, 4.5, r > 0.55 ? '#fff2a0' : '#ffc3cb', '#8a6b30', 1.4);
        fillCircle(ctx, sx2 + 5, gy - 5, 3.6, '#fff8e6', '#8a6b30', 1.4);
      }
    }
  }

  function drawGroundTuft(x, y, s, c1, c2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = c2;
    ctx.lineWidth = 3.8 * s;
    ctx.beginPath();
    ctx.moveTo(x - 6 * s, y);
    ctx.quadraticCurveTo(x - 11 * s, y - 8 * s, x - 15 * s, y - 15 * s);
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 2 * s, y - 10 * s, x + 1 * s, y - 20 * s);
    ctx.moveTo(x + 6 * s, y);
    ctx.quadraticCurveTo(x + 10 * s, y - 9 * s, x + 15 * s, y - 14 * s);
    ctx.stroke();
    ctx.strokeStyle = c1;
    ctx.lineWidth = 2.3 * s;
    ctx.beginPath();
    ctx.moveTo(x - 3 * s, y);
    ctx.quadraticCurveTo(x - 5 * s, y - 9 * s, x - 7 * s, y - 17 * s);
    ctx.moveTo(x + 3 * s, y);
    ctx.quadraticCurveTo(x + 6 * s, y - 10 * s, x + 8 * s, y - 18 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawGroundFlower(x, y, s, petal, center) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = '#39864f';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-3, -12, 2, -25);
    ctx.stroke();
    for (var i = 0; i < 5; i++) {
      var a = i * TAU / 5 - Math.PI / 2;
      fillCircle(ctx, 2 + Math.cos(a) * 7.4, -28 + Math.sin(a) * 7.4, 5.6, petal, 'rgba(92,71,42,.55)', 1.6);
    }
    fillCircle(ctx, 2, -28, 4.4, center, '#9a6c24', 1.6);
    ctx.restore();
  }

  function drawGroundClover(x, y, s, color, light) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = 'rgba(45,119,77,.55)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -8);
    ctx.stroke();
    var leaves = [[-6, -12, -0.5], [6, -12, 0.5], [0, -20, 0]];
    for (var i = 0; i < leaves.length; i++) {
      ctx.beginPath();
      ctx.ellipse(leaves[i][0], leaves[i][1], 7.2, 5.4, leaves[i][2], 0, TAU);
      ctx.fillStyle = i === 2 ? light : color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(44,110,72,.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ================================================================== *
   *  金币 / 慢吞吞炸弹
   * ================================================================== */

  function lowerBoundX(arr, val) {
    var lo = 0, hi = arr.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (arr[mid].x < val) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function drawCoin(sx, sy, phase, time) {
    var spin = Math.cos(time * 4.4 + phase);
    var squash = 0.22 + 0.78 * Math.abs(spin);
    var bob = Math.sin(time * 2.8 + phase) * 4;
    sy += bob;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(squash, 1);
    ctx.drawImage(sprites.coin.canvas, -46, -46, 92, 92);
    ctx.restore();

    if (Math.abs(spin) < 0.22) {
      var spark = (time * 2.6 + phase) % 1;
      ctx.save();
      ctx.translate(sx + 23, sy - 19 - spark * 7);
      ctx.globalAlpha = (1 - spark) * 0.9;
      fillStar(ctx, 0, 0, 6, 2.2, 4, '#fff8d6', null, 0, 0);
      ctx.restore();
    }
  }

  function drawBomb(sx, sy, phase, time) {
    var bob = Math.sin(time * 3.2 + phase) * 5;
    var pulse = 1 + Math.sin(time * 5.2 + phase) * 0.055;
    sy += bob;
    ctx.save();
    ctx.translate(sx, sy);

    var halo = ctx.createRadialGradient(0, 0, 16, 0, 0, 66);
    halo.addColorStop(0, 'rgba(159,107,255,.34)');
    halo.addColorStop(0.55, 'rgba(159,107,255,.14)');
    halo.addColorStop(1, 'rgba(159,107,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 66, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -time * 12;
    ctx.beginPath();
    ctx.arc(0, 0, 42 + Math.sin(time * 4 + phase) * 2.5, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.scale(pulse, pulse);

    // 引线
    ctx.strokeStyle = '#4cf1a3';
    ctx.lineWidth = 0;
    ctx.strokeStyle = '#4a3223';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(11, -22);
    ctx.quadraticCurveTo(18, -39, 30, -37);
    ctx.stroke();
    ctx.strokeStyle = '#f0c070';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    var sparkS = 0.8 + Math.sin(time * 12 + phase) * 0.2;
    fillStar(ctx, 33, -39, 9 * sparkS, 3.6 * sparkS, 5, '#ffe372', '#b37a1e', 1.8, time * 2);
    fillCircle(ctx, 33, -39, 3.2, '#fffbe2');

    // 炸弹主体
    var body = ctx.createRadialGradient(-9, -11, 4, 0, 0, 30);
    body.addColorStop(0, '#b99bff');
    body.addColorStop(0.45, '#8b62e5');
    body.addColorStop(1, '#5c34b8');
    fillCircle(ctx, 0, 0, 27, null);
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = '#3b2467';
    ctx.lineWidth = 3.8;
    ctx.stroke();
    fillRR(ctx, -9, -33, 18, 10, 4, '#7b54cf', '#3b2467', 3.2);

    // 小钟表盘
    fillCircle(ctx, 0, 0, 16.4, '#fff4df', '#3b2467', 3);
    ctx.strokeStyle = '#8b62c9';
    ctx.lineWidth = 2;
    for (var i = 0; i < 12; i += 3) {
      var a = i * TAU / 12;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a) * 14.4, Math.sin(a) * 14.4);
      ctx.stroke();
    }
    var hand = time * 0.55 + phase;
    ctx.strokeStyle = '#5a379d';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(hand - 1.57) * 7.6, Math.sin(hand - 1.57) * 7.6);
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(hand * 0.45 + 0.6) * 10, Math.sin(hand * 0.45 + 0.6) * 10);
    ctx.stroke();
    fillCircle(ctx, 0, 0, 2.8, '#ff776d', '#5a379d', 1.5);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 21.4, Math.PI * 1.08, Math.PI * 1.4);
    ctx.stroke();

    // 慢慢飘的 z
    ctx.font = '900 17px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var zt = (time * 0.55 + phase * 0.2) % 1;
    ctx.globalAlpha = 0.85 * (1 - zt * 0.65);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(59,36,103,.75)';
    ctx.fillStyle = '#fff5ff';
    ctx.strokeText('z', -31 - zt * 9, -28 - zt * 20);
    ctx.fillText('z', -31 - zt * 9, -28 - zt * 20);
    ctx.globalAlpha = 0.6 * (1 - zt * 0.65);
    ctx.font = '900 12px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
    ctx.strokeText('z', -42 - zt * 8, -38 - zt * 16);
    ctx.fillText('z', -42 - zt * 8, -38 - zt * 16);
    ctx.restore();
    ctx.restore();
  }

  function drawItems(time) {
    var left = cam.x - 70;
    var right = cam.x + W + 70;
    var i, o, idx;
    idx = lowerBoundX(course.coins, left);
    for (i = idx; i < course.coins.length; i++) {
      o = course.coins[i];
      if (o.x > right) break;
      if (!o.active) continue;
      var cy = o.y - cam.y;
      if (cy < -40 || cy > H + 40) continue;
      drawCoin(o.x - cam.x, cy, o.phase, time);
    }
    idx = lowerBoundX(course.bombs, left);
    for (i = idx; i < course.bombs.length; i++) {
      o = course.bombs[i];
      if (o.x > right) break;
      if (!o.active) continue;
      var by = o.y - cam.y;
      if (by < -80 || by > H + 80) continue;
      drawBomb(o.x - cam.x, by, o.phase, time);
    }
  }

  /* ================================================================== *
   *  橘团与滑板
   * ================================================================== */

  var CAT = {
    outline: '#533327',
    orange: '#f79545',
    orangeDark: '#ec8036',
    orangeLight: '#ffb45c',
    cream: '#fff4e2',
    pink: '#ffb3a1',
    scarf: '#ff5e69',
    scarfDark: '#d63d4d'
  };

  function drawBoard(time, pose, P) {
    // 滑板以“板底接地点”为原点，y 向上为负
    ctx.save();
    ctx.translate(0, -8);

    ctx.fillStyle = 'rgba(16,52,62,.24)';
    ctx.beginPath();
    ctx.ellipse(0, 11, 55, 7.5, 0, 0, TAU);
    ctx.fill();

    // 尾部小鳍
    ctx.beginPath();
    ctx.moveTo(-43, 1);
    ctx.lineTo(-54, 19);
    ctx.quadraticCurveTo(-47, 20, -36, 7);
    ctx.closePath();
    ctx.fillStyle = '#178e96';
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.1;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();

    // 板身：一片翘头的小叶子
    var g = ctx.createLinearGradient(0, -26, 0, 9);
    g.addColorStop(0, '#78e9d2');
    g.addColorStop(0.5, '#35c2b3');
    g.addColorStop(1, '#16959a');
    ctx.beginPath();
    ctx.moveTo(-61, -2);
    ctx.quadraticCurveTo(-58, -16, -40, -17);
    ctx.quadraticCurveTo(-4, -22, 28, -18);
    ctx.quadraticCurveTo(47, -17, 64, -37);
    ctx.quadraticCurveTo(69, -12, 51, 1);
    ctx.quadraticCurveTo(23, 9, -14, 7);
    ctx.quadraticCurveTo(-45, 6, -61, -2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 顶部高光
    ctx.strokeStyle = 'rgba(255,255,255,.42)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-45, -10);
    ctx.quadraticCurveTo(-5, -15, 30, -11);
    ctx.stroke();

    // 奶黄色条纹
    ctx.strokeStyle = '#ffdc7a';
    ctx.lineWidth = 4.3;
    ctx.beginPath();
    ctx.moveTo(-35, -5.2);
    ctx.quadraticCurveTo(-4, -10.5, 33, -5.2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-32, -7);
    ctx.quadraticCurveTo(-4, -12.2, 30, -7);
    ctx.stroke();

    // 小星星徽章
    fillStar(ctx, 43, -20, 8.4, 3.7, 5, '#ffe687', '#a56b1b', 2, -0.35);

    // 底部柔光
    ctx.fillStyle = 'rgba(20,96,104,.22)';
    rr(ctx, -36, 3, 68, 6, 3);
    ctx.fill();
    ctx.restore();
  }

  function drawArm(ax, ay, cx, cy, ex, ey) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.strokeStyle = CAT.orange;
    ctx.lineWidth = 11;
    ctx.stroke();
    fillCircle(ctx, ex, ey, 8.4, CAT.cream, CAT.outline, 3);
    ctx.restore();
  }

  function drawScarfRibbon(startX, startY, len, liftUp, wave, thick, back, speedN) {
    var endX = startX - len - speedN * 7;
    var endY = startY - 3 - liftUp * (back ? 1 : 0.62) + (back ? -7 : 8) +
      wave * (back ? 11 : 8) - speedN * 4;
    var midX = startX - len * 0.58;
    var midY = startY - 7 - liftUp * 0.52 - wave * 9 - (back ? 3 : 0);
    ctx.beginPath();
    ctx.moveTo(startX, startY - thick * 0.45);
    ctx.bezierCurveTo(startX - len * 0.28, startY - thick * 0.55 - wave * 4, midX, midY - thick * 0.5, endX, endY);
    ctx.bezierCurveTo(midX - len * 0.06, midY + thick * 0.56 + wave * 4, startX - len * 0.26, startY + thick * 0.68 + wave * 3, startX, startY + thick * 0.5);
    ctx.closePath();
    ctx.fillStyle = back ? CAT.scarfDark : CAT.scarf;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.24)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX - len * 0.18, startY - thick * 0.06);
    ctx.quadraticCurveTo(startX - len * 0.48, startY - 6 - liftUp * 0.36 - wave * 4, endX + len * 0.14, endY + (back ? -1 : 5));
    ctx.stroke();
  }

  function drawCat(P) {
    var time = P.time;
    var pose = P.pose;
    var phase = P.phase;
    var air = pose === 'glide' || pose === 'dive';
    var tuck = pose === 'tuck';
    var glide = pose === 'glide';
    var dive = pose === 'dive';
    var eye = P.eye;
    var bob = air ? (glide ? Math.sin(time * 3.1) * 1.4 : 0) : Math.sin(phase * 2.15) * (tuck ? 0.7 : 1.7);
    var crouch = tuck ? 8 : dive ? 4.5 : 0;
    var bodyShift = -crouch + bob * 0.5;
    var headShift = -crouch * 0.95 + bob;
    var bodyY = -50 + bodyShift;
    var headY = -106 + headShift;
    var neckY = -75 + headShift;
    var earBack = dive ? 0.8 : tuck ? 0.65 : glide ? 0.28 : 0;
    var lean = tuck ? 0.045 : dive ? 0.035 : glide ? -0.018 : Math.sin(phase * 1.05) * 0.012;
    var wave = Math.sin(time * 7.4 + phase * 0.8);
    var liftUp = glide ? 28 : dive ? 20 : tuck ? 2 : 0;
    var speedN = P.speedN;
    var lw = 3.4;
    var i;

    ctx.save();
    ctx.rotate(lean);

    // ---- 围巾尾巴（在身体后面，像一对会飘的小翅膀） ----
    drawScarfRibbon(-18, neckY + 9, 86, liftUp, wave, 14, true, speedN);
    drawScarfRibbon(-17, neckY + 5, 62, liftUp, -wave * 0.85, 12.5, false, speedN);

    // ---- 尾巴 ----
    var tw = Math.sin(time * 5.4 + phase * 1.2) * (air ? 10 : 6);
    var tailEndX = -61 - (glide ? 6 : 0);
    var tailEndY = bodyY - 16 - (glide ? 12 : dive ? 8 : tuck ? 2 : 0) + tw * 0.55;
    ctx.beginPath();
    ctx.moveTo(-16, bodyY + 8);
    ctx.bezierCurveTo(-35, bodyY + 13 + tw * 0.2, -56, bodyY + 7 - tw * 0.28, tailEndX, tailEndY);
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = CAT.orange;
    ctx.lineWidth = 13;
    ctx.stroke();
    fillCircle(ctx, tailEndX, tailEndY, 9.5, CAT.cream, CAT.outline, 3.1);
    ctx.strokeStyle = 'rgba(255,255,255,.24)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-25, bodyY + 6);
    ctx.quadraticCurveTo(-43, bodyY + 6, tailEndX + 8, tailEndY + 11);
    ctx.stroke();

    // ---- 脚丫 ----
    var footY = air ? (glide ? -8 : -5) : -3;
    var flx = tuck ? -8 : air ? -14 : -12;
    var frx = tuck ? 13 : air ? 21 : 17;
    drawFoot(flx, footY, pose, phase, false);
    drawFoot(frx, footY, pose, phase, true);

    // ---- 身体 ----
    var bodyG = ctx.createLinearGradient(0, bodyY - 34, 0, bodyY + 34);
    bodyG.addColorStop(0, CAT.orangeLight);
    bodyG.addColorStop(0.55, CAT.orange);
    bodyG.addColorStop(1, CAT.orangeDark);
    ctx.beginPath();
    ctx.ellipse(4, bodyY, 28.5, 32.5, 0, 0, TAU);
    ctx.fillStyle = bodyG;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = lw;
    ctx.stroke();
    // 肚皮
    ctx.beginPath();
    ctx.ellipse(11, bodyY + 8, 17, 20.5, 0, 0, TAU);
    ctx.fillStyle = CAT.cream;
    ctx.fill();
    ctx.strokeStyle = 'rgba(83,51,39,.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 肚皮软毛小弧线
    ctx.strokeStyle = 'rgba(118,78,54,.35)';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(5, bodyY + 3);
    ctx.quadraticCurveTo(8, bodyY + 6, 11, bodyY + 3);
    ctx.moveTo(13, bodyY + 10);
    ctx.quadraticCurveTo(16, bodyY + 13, 19, bodyY + 10);
    ctx.stroke();

    // ---- 手臂 ----
    if (glide) {
      var fl = Math.sin(time * 4.2) * 3;
      drawArm(-17, bodyY - 13, -37, bodyY - 23 + fl, -55, bodyY - 12 + fl);
      drawArm(26, bodyY - 13, 45, bodyY - 22 - fl, 63, bodyY - 11 - fl);
    } else if (tuck || dive) {
      drawArm(25, bodyY - 5, 41, bodyY + 1, 47, bodyY + 15);
    } else {
      var sw = Math.sin(phase * 2.15) * 4;
      drawArm(25, bodyY - 7, 36, bodyY - 1 + sw, 39, bodyY + 9 + sw);
    }

    // ---- 围巾领口 ----
    fillRR(ctx, -23, neckY - 2, 59, 15, 7.5, CAT.scarf, CAT.outline, lw);
    fillCircle(ctx, -22, neckY + 5, 9.5, CAT.scarf, CAT.outline, lw);
    ctx.strokeStyle = 'rgba(255,255,255,.24)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-10, neckY + 2.5);
    ctx.lineTo(25, neckY + 2.5);
    ctx.stroke();
    fillCircle(ctx, -22, neckY + 5, 3.2, '#ff8a91');

    // ---- 头 ----
    ctx.save();
    ctx.translate(7, headY);
    // 耳朵在头的后面
    drawEar(-24, -19, -1, earBack);
    drawEar(35, -18, 1, earBack);
    var headG = ctx.createLinearGradient(0, -36, 0, 36);
    headG.addColorStop(0, CAT.orangeLight);
    headG.addColorStop(0.58, CAT.orange);
    headG.addColorStop(1, CAT.orangeDark);
    ctx.beginPath();
    ctx.ellipse(0, 0, 38.5, 34.5, 0, 0, TAU);
    ctx.fillStyle = headG;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = lw;
    ctx.stroke();

    // 额头小绒毛
    ctx.fillStyle = CAT.orangeLight;
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -31);
    ctx.quadraticCurveTo(-4, -42, 2, -33);
    ctx.quadraticCurveTo(8, -42, 14, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 脸颊红晕
    ctx.fillStyle = 'rgba(255,128,112,.42)';
    ctx.beginPath();
    ctx.ellipse(-22, 14, 7.2, 4.5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(36, 14, 6.5, 4.3, 0, 0, TAU);
    ctx.fill();

    // 面部
    drawCatEye(-8, 2, eye, false);
    drawCatEye(25, 2, eye, true);

    // 小鼻子 + 嘴巴 + 胡须
    ctx.strokeStyle = 'rgba(92,58,44,.6)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 15);
    ctx.lineTo(-35, 10);
    ctx.moveTo(-6, 18);
    ctx.lineTo(-34, 20);
    ctx.moveTo(24, 15);
    ctx.lineTo(49, 10);
    ctx.moveTo(24, 18);
    ctx.lineTo(48, 21);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(8, 15.5, 18, 12.5, 0, 0, TAU);
    ctx.fillStyle = CAT.cream;
    ctx.fill();
    ctx.strokeStyle = 'rgba(83,51,39,.42)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 4.8);
    ctx.quadraticCurveTo(15, 6, 15.2, 9);
    ctx.quadraticCurveTo(10, 13, 8, 11);
    ctx.quadraticCurveTo(6, 13, 0.8, 9);
    ctx.quadraticCurveTo(1, 6, 8, 4.8);
    ctx.closePath();
    ctx.fillStyle = '#f26a74';
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 2.3;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#5d3a2c';
    ctx.lineWidth = 2.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, 11.5);
    ctx.lineTo(8, 15.6);
    ctx.quadraticCurveTo(8, 20.5, 3.4, 20.2);
    ctx.quadraticCurveTo(0.8, 19.4, 1.4, 16.8);
    ctx.moveTo(8, 15.6);
    ctx.quadraticCurveTo(8, 20.5, 12.6, 20.2);
    ctx.quadraticCurveTo(15.2, 19.4, 14.6, 16.8);
    ctx.stroke();

    // 小虎牙
    ctx.beginPath();
    ctx.moveTo(2.4, 19.4);
    ctx.lineTo(3.2, 23.4);
    ctx.lineTo(5.4, 20.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(83,51,39,.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 飞行护目镜（推在额头上）
    ctx.save();
    ctx.rotate(P.eye === 'happy' ? -0.03 : 0);
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-35, -21);
    ctx.quadraticCurveTo(0, -27, 42, -21);
    ctx.stroke();
    ctx.strokeStyle = '#7a4d34';
    ctx.lineWidth = 5;
    ctx.stroke();
    for (i = 0; i < 2; i++) {
      var gx = i === 0 ? -8 : 25;
      fillCircle(ctx, gx, -23, 12.2, '#ffd36a', CAT.outline, 3.4);
      fillCircle(ctx, gx, -23, 8.4, '#9fe6f8', '#3c7899', 2.2);
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      ctx.beginPath();
      ctx.ellipse(gx - 2.6, -26, 3, 1.8, -0.6, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4.5, -22);
    ctx.lineTo(12.5, -22);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // head
    ctx.restore(); // lean
  }

  function drawFoot(x, y, pose, phase, front) {
    var lift = 0;
    if (pose === 'ride') lift = front ? Math.max(0, Math.sin(phase * 2.15)) * 1.5 : Math.max(0, -Math.sin(phase * 2.15)) * 1.5;
    fillEllipse(ctx, x, y - lift, 12, 8.8, CAT.orange, CAT.outline, 3.2);
    fillEllipse(ctx, x + 2, y - 1 - lift, 7.3, 4.8, CAT.cream);
  }

  function drawEar(baseX, baseY, side, earBack) {
    // side: -1 左耳, 1 右耳；baseX/baseY 是耳根中心
    // 耳朵向后收时，耳尖朝头顶中间靠拢
    var inward = side < 0 ? 1 : -1;
    var tipX = baseX + inward * 1 + inward * earBack * 16;
    var tipY = baseY - 37 + earBack * 15;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(baseX - 17, baseY + 8);
    ctx.quadraticCurveTo(baseX - 10, baseY - 14, tipX, tipY);
    ctx.quadraticCurveTo(baseX + 15, baseY - 10, baseX + 20, baseY + 12);
    ctx.closePath();
    ctx.fillStyle = CAT.orange;
    ctx.fill();
    ctx.strokeStyle = CAT.outline;
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(baseX - 8, baseY + 4);
    ctx.quadraticCurveTo(baseX - 4, baseY - 10, tipX - (side < 0 ? 1 : -1) * 2, tipY + 10);
    ctx.quadraticCurveTo(baseX + 8, baseY - 7, baseX + 11, baseY + 6);
    ctx.closePath();
    ctx.fillStyle = CAT.pink;
    ctx.fill();
    ctx.restore();
  }

  function drawCatEye(ex, ey, mode, right) {
    var dark = '#33221e';
    var i;
    if (mode === 'blink') {
      ctx.strokeStyle = dark;
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 5.5, ey + 1);
      ctx.quadraticCurveTo(ex, ey - 4.2, ex + 5.5, ey + 1);
      ctx.stroke();
      return;
    }
    if (mode === 'happy') {
      ctx.strokeStyle = dark;
      ctx.lineWidth = 3.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6.3, ey + 2.5);
      ctx.quadraticCurveTo(ex, ey - 6.2, ex + 6.3, ey + 2.5);
      ctx.stroke();
      return;
    }
    if (mode === 'sleepy') {
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.ellipse(ex, ey + 2.2, 5.2, 6.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = CAT.orange;
      ctx.beginPath();
      ctx.ellipse(ex, ey - 3.4, 7.2, 5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = dark;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6.5, ey - 1.2);
      ctx.lineTo(ex + 6.5, ey - 1.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath();
      ctx.arc(ex - 1.8, ey + 3.6, 1.4, 0, TAU);
      ctx.fill();
      return;
    }

    // normal / focus
    var rx = mode === 'focus' ? 5.4 : 6.2;
    var ry = mode === 'focus' ? 7.8 : 9;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.5, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2, ey - 2.6, 2.15, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 2.1, ey + 3.6, 1.05, 0, TAU);
    ctx.fill();
    if (mode === 'focus') {
      ctx.strokeStyle = dark;
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (!right) {
        ctx.moveTo(ex - 7, ey - 11.4);
        ctx.lineTo(ex + 5.3, ey - 14.2);
      } else {
        ctx.moveTo(ex - 5.3, ey - 14.2);
        ctx.lineTo(ex + 7, ey - 11.4);
      }
      ctx.stroke();
    }
  }

  function drawRider(time) {
    var sx = player.x - cam.x;
    var sy = player.y - cam.y;
    var pose = !player.onGround ? (player.holding ? 'dive' : 'glide') : (player.holding ? 'tuck' : 'ride');
    var eye = 'normal';
    if (player.slowTimer > 0) eye = 'sleepy';
    else if (anim.happyPulse > 0.05) eye = 'happy';
    else if (pose === 'tuck' || pose === 'dive') eye = 'focus';
    else if (anim.blink > 0) eye = 'blink';
    var P = {
      pose: pose,
      eye: eye,
      phase: anim.phase,
      time: time,
      speedN: clamp((player.speed - 460) / 380, 0, 1)
    };

    ctx.save();
    ctx.translate(sx, sy);
    var landSq = anim.landPulse > 0.01 ? Math.sin(clamp(anim.landPulse, 0, 1) * Math.PI) * 0.7 : 0;
    ctx.scale(0.92 * (1 + 0.055 * landSq), 0.92 * (1 - 0.06 * landSq));
    ctx.rotate(player.angle);

    // 滑翔与高速时板尾的小云朵
    if (pose === 'glide' || pose === 'ride' || pose === 'tuck') {
      var puffBase = pose === 'glide' ? 0.55 : 0.25 + P.speedN * 0.35;
      for (var k = 0; k < 3; k++) {
        var wob = Math.sin(time * 5.2 + k * 1.7) * 3;
        ctx.fillStyle = 'rgba(255,255,255,' + (puffBase * (1 - k * 0.2)) + ')';
        ctx.beginPath();
        ctx.arc(-63 - k * 13 + wob, 1 + k * 2.6, 9 - k * 1.6, 0, TAU);
        ctx.fill();
      }
    }

    drawBoard(time, pose, P);

    ctx.save();
    ctx.translate(0, -20);
    drawCat(P);
    ctx.restore();

    ctx.restore();

    // 被慢吞吞炸弹粘住时，头顶飘出小 z
    if (player.slowTimer > 0) {
      ctx.save();
      ctx.font = '900 25px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var z = 0; z < 2; z++) {
        var zt = (time * 0.55 + z * 0.5) % 1;
        var zx = sx + 26 + z * 18 + Math.sin(time * 2 + z) * 3;
        var zy = sy - 176 - z * 18 - zt * 20;
        ctx.globalAlpha = (1 - zt) * 0.9;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(76,42,140,.85)';
        ctx.fillStyle = '#fff6ff';
        ctx.strokeText('z', zx, zy);
        ctx.fillText('z', zx, zy);
      }
      ctx.restore();
    }
  }

  function drawShadow() {
    var sx = player.x - cam.x;
    var groundScreen = terrainY(player.x) - cam.y;
    var alt = Math.max(0, terrainY(player.x) - player.y);
    var k = clamp(1 - alt / 420, 0.32, 1);
    ctx.save();
    ctx.globalAlpha = 0.24 * k + 0.05;
    ctx.fillStyle = '#164a3e';
    ctx.beginPath();
    ctx.ellipse(sx + 2, groundScreen + 7, 51 * k + 8, 11 * k + 2, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ================================================================== *
   *  粒子与飘字
   * ================================================================== */

  function addParticle(p) {
    if (particles.length > 380) return;
    if (p.maxLife == null) p.maxLife = p.life;
    if (p.rot == null) p.rot = 0;
    if (p.vr == null) p.vr = 0;
    if (p.gravity == null) p.gravity = 0;
    if (p.drag == null) p.drag = 0;
    if (p.alpha == null) p.alpha = 1;
    particles.push(p);
  }

  function addFloatText(x, y, text, fill, stroke, size) {
    if (floats.length > 26) floats.shift();
    floats.push({
      x: x, y: y, text: text, fill: fill || '#ffffff', stroke: stroke || '#26365f',
      size: size || 28, life: 1.25, maxLife: 1.25, vy: -56
    });
  }

  function spawnDust(n, power) {
    power = power || 1;
    for (var i = 0; i < n; i++) {
      addParticle({
        type: 'dust',
        x: player.x - 22 + rand(-16, 16),
        y: player.y - 2 + rand(-4, 4),
        vx: -rand(30, 130) * power - player.speed * 0.05,
        vy: -rand(12, 76) * power,
        gravity: 130,
        drag: 0.6,
        size: rand(6, 12) * power,
        life: rand(0.36, 0.7),
        color: Math.random() > 0.45 ? '#fff5df' : '#ffdca5',
        alpha: 0.78
      });
    }
  }

  function spawnLaunchFx() {
    for (var i = 0; i < 12; i++) {
      var a = rand(-0.2, Math.PI + 0.2);
      var sp = rand(140, 300);
      addParticle({
        type: Math.random() > 0.5 ? 'spark' : 'dust',
        x: player.x + rand(-12, 12),
        y: player.y - 10 + rand(-8, 8),
        vx: Math.cos(a) * sp * 0.8 - 100,
        vy: -Math.abs(Math.sin(a)) * sp - 40,
        gravity: 170,
        drag: 1.2,
        size: rand(4, 8),
        life: rand(0.35, 0.65),
        color: Math.random() > 0.35 ? '#fff4ca' : '#ffd66e',
        alpha: 0.95
      });
    }
    addParticle({
      type: 'ring', x: player.x - 8, y: player.y - 12, vx: -player.speed * 0.3, vy: 0,
      size: 30, life: 0.36, color: '#fff5d2', alpha: 0.8
    });
  }

  function spawnLandingDust(n, power) {
    power = power || 1;
    for (var i = 0; i < n; i++) {
      var dir = Math.random() > 0.5 ? 1 : -1;
      addParticle({
        type: 'dust',
        x: player.x + rand(-26, 26),
        y: player.y - 2 + rand(-3, 3),
        vx: dir * rand(60, 190) * power - 55,
        vy: -rand(20, 120) * power,
        gravity: 200,
        drag: 0.8,
        size: rand(5, 11) * power,
        life: rand(0.35, 0.66),
        color: Math.random() > 0.4 ? '#fff3dc' : '#ffdfaa',
        alpha: 0.85
      });
    }
  }

  function spawnCoinFx(c) {
    for (var i = 0; i < 4; i++) {
      var a = rand(0, TAU);
      var sp = rand(70, 190);
      addParticle({
        type: 'spark',
        x: c.x, y: c.y,
        vx: Math.cos(a) * sp - player.speed * 0.12,
        vy: Math.sin(a) * sp - 30,
        gravity: 100,
        drag: 1.2,
        size: rand(4, 7),
        life: rand(0.3, 0.5),
        color: Math.random() > 0.3 ? '#ffe988' : '#fffdf2',
        alpha: 1
      });
    }
  }

  function spawnBombFx(b) {
    var colors = ['#c9a7ff', '#9a75ed', '#ffffff', '#ffd0f4', '#6b45be'];
    for (var i = 0; i < 16; i++) {
      var a = rand(0, TAU);
      var sp = rand(70, 260);
      addParticle({
        type: Math.random() > 0.65 ? 'spark' : 'dust',
        x: b.x, y: b.y,
        vx: Math.cos(a) * sp - player.speed * 0.2,
        vy: Math.sin(a) * sp - 40,
        gravity: 130,
        drag: 1.1,
        size: rand(5, 11),
        life: rand(0.45, 0.8),
        color: colors[i % colors.length],
        alpha: 0.95
      });
    }
    addParticle({ type: 'ring', x: b.x, y: b.y, vx: 0, vy: 0, size: 30, life: 0.48, color: '#d6bdff', alpha: 0.9 });
    addParticle({ type: 'ring', x: b.x, y: b.y, vx: 0, vy: 0, size: 46, life: 0.58, color: '#a987f2', alpha: 0.65 });
  }

  var petalColors = ['#ffe0e8', '#fff2b5', '#ffffff', '#ffd0b8', '#d9f4ff', '#ffc6da'];

  function spawnPetal() {
    addParticle({
      type: 'petal',
      x: cam.x + W + 50 + rand(0, 60),
      y: cam.y + rand(30, 380),
      vx: -rand(16, 40),
      vy: rand(10, 26),
      gravity: 5,
      drag: 0,
      size: rand(3.6, 7),
      rot: rand(0, TAU),
      vr: rand(-2.6, 2.6),
      life: rand(5.5, 8),
      color: petalColors[Math.floor(Math.random() * petalColors.length)],
      alpha: rand(0.55, 0.85)
    });
  }

  function collectItems(demo) {
    var i, c, b, nx, ny, dx, dy;

    while (coinIndex < course.coins.length && course.coins[coinIndex].x < player.x - 150) coinIndex++;
    for (i = coinIndex; i < course.coins.length; i++) {
      c = course.coins[i];
      if (c.x > player.x + 150) break;
      if (!c.active) continue;
      nx = clamp(c.x, player.x - 34, player.x + 34);
      ny = clamp(c.y, player.y - 152, player.y - 20);
      dx = c.x - nx;
      dy = c.y - ny;
      if (dx * dx + dy * dy <= 25 * 25) {
        c.active = false;
        game.coins++;
        if (!demo) {
          game.coinStreak++;
          game.coinTimer = 1.1;
          audio.coin(game.coinStreak);
        }
        spawnCoinFx(c);
      }
    }

    while (bombIndex < course.bombs.length && course.bombs[bombIndex].x < player.x - 150) bombIndex++;
    for (i = bombIndex; i < course.bombs.length; i++) {
      b = course.bombs[i];
      if (b.x > player.x + 150) break;
      if (!b.active) continue;
      dx = b.x - player.x;
      dy = b.y - (player.y - 84);
      if (dx * dx + dy * dy <= 57 * 57) {
        b.active = false;
        World.applyBomb(player);
        spawnBombFx(b);
        fx.shake = Math.max(fx.shake, 10);
        fx.bombFlash = 1;
        anim.happyPulse = 0;
        if (!demo) audio.bomb();
      }
    }
  }

  function handleMotionEvents(events, demo) {
    var playedLand = false;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'launch') {
        if (!demo) audio.launch();
        anim.happyPulse = 0.6;
        fx.shake = Math.max(fx.shake, 5);
        spawnLaunchFx();
        addFloatText(player.x, player.y - 205, '起飞！', '#ffffff', '#df5b2d', 40);
        playedLand = false;
      } else if (ev.type === 'liftoff') {
        if (!demo) audio.liftoff();
        spawnDust(5, 0.75);
      } else if (ev.type === 'perfectLanding') {
        if (!demo) audio.land(true);
        playedLand = true;
        anim.landPulse = 1;
        anim.happyPulse = 0.55;
        fx.shake = Math.max(fx.shake, 4.5);
        spawnLandingDust(9, 1);
        for (var j = 0; j < 8; j++) {
          addParticle({
            type: 'spark',
            x: player.x + rand(-24, 24),
            y: player.y - rand(2, 28),
            vx: rand(-140, 140),
            vy: -rand(70, 220),
            gravity: 230,
            drag: 0.7,
            size: rand(4, 7),
            life: rand(0.36, 0.62),
            color: j % 2 ? '#ffe57a' : '#fff7d8',
            alpha: 1
          });
        }
        addFloatText(player.x, player.y - 192, '完美落地 +冲刺', '#fff6d0', '#ad551c', 27);
      } else if (ev.type === 'hardLanding') {
        if (!demo) audio.land(false);
        playedLand = true;
        anim.landPulse = 1;
        fx.shake = Math.max(fx.shake, 6);
        spawnLandingDust(10, 1.1);
      } else if (ev.type === 'landing') {
        if (!demo && !playedLand) audio.land(false);
        playedLand = true;
        anim.landPulse = 1;
        fx.shake = Math.max(fx.shake, 3.2);
        spawnLandingDust(8, 0.95);
      } else if (ev.type === 'slowEnd') {
        if (!demo) audio.slowEnd();
        addFloatText(player.x + 10, player.y - 180, '恢复速度！', '#ffffff', '#368c62', 28);
      }
    }
  }

  function updateFx(dt) {
    fx.shake *= Math.exp(-8.5 * dt);
    if (fx.shake < 0.08) fx.shake = 0;
    fx.bombFlash = Math.max(0, fx.bombFlash - dt * 2.1);
    anim.landPulse *= Math.exp(-9 * dt);
    if (anim.landPulse < 0.01) anim.landPulse = 0;
    anim.happyPulse = Math.max(0, anim.happyPulse - dt);
    anim.blinkTimer -= dt;
    if (anim.blinkTimer <= 0) {
      anim.blink = 0.12;
      anim.blinkTimer = 2 + Math.random() * 2.8;
    }
    if (anim.blink > 0) anim.blink -= dt;

    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0 || p.x < cam.x - 140) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.drag) {
        var d = Math.exp(-p.drag * dt);
        p.vx *= d;
        if (p.type === 'dust' || p.type === 'petal') p.vy *= 1 - (1 - d) * 0.6;
      }
      p.rot += p.vr * dt;
    }
    for (var f = floats.length - 1; f >= 0; f--) {
      var ft = floats[f];
      ft.life -= dt;
      if (ft.life <= 0) {
        floats.splice(f, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-1.3 * dt);
    }
  }

  function drawParticles(time) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var sx = p.x - cam.x;
      var sy = p.y - cam.y;
      if (sx < -80 || sx > W + 90 || sy < -100 || sy > H + 100) continue;
      var prog = 1 - p.life / p.maxLife;
      ctx.save();
      if (p.type === 'petal') {
        ctx.globalAlpha = p.alpha * Math.min(1, p.life * 1.4) * Math.min(1, prog * 3);
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.25, p.size * 0.6, 0, 0, TAU);
        ctx.fill();
      } else if (p.type === 'spark') {
        ctx.globalAlpha = p.alpha * (1 - prog);
        ctx.translate(sx, sy);
        ctx.rotate(p.rot + time * 1.2);
        fillStar(ctx, 0, 0, p.size * (1 - prog * 0.35), p.size * 0.42, 4, p.color, null, 0, 0);
      } else if (p.type === 'ring') {
        ctx.globalAlpha = p.alpha * (1 - prog);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4.5 * (1 - prog * 0.6);
        ctx.beginPath();
        ctx.arc(sx, sy, p.size + prog * 46, 0, TAU);
        ctx.stroke();
      } else {
        ctx.globalAlpha = p.alpha * (1 - prog);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * (0.75 + prog * 0.7), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloats() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < floats.length; i++) {
      var f = floats[i];
      var sx = f.x - cam.x;
      var sy = f.y - cam.y;
      var a = Math.min(1, f.life / 0.35) * Math.min(1, (1 - f.life / f.maxLife) * 10 + 0.35);
      var pop = 1 + 0.14 * Math.max(0, 1 - (1 - f.life / f.maxLife) * 8);
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.translate(sx, sy);
      ctx.scale(pop, pop);
      ctx.font = '900 ' + f.size + 'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = f.stroke;
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.fill;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSpeedLines(time) {
    var n = clamp((player.speed - 630) / 320, 0, 1);
    if (state === 'menu') n *= 0.65;
    if (n < 0.04) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (var i = 0; i < 5; i++) {
      var seed = i * 1.73 + 2.1;
      var y = 150 + hash01(seed) * 440;
      var len = 80 + hash01(seed + 4.2) * 150;
      var x = W + 160 - mod(time * (500 + player.speed * 1.25) + i * 353, W + 540);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.055 + 0.1 * n * (0.6 + hash01(seed + 8.1) * 0.5)) + ')';
      ctx.lineWidth = 2.4 + hash01(seed + 2.7) * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSlowVignette(time) {
    if (player.slowTimer <= 0) return;
    var a = 0.19 + Math.sin(time * 5.2) * 0.035;
    ctx.save();
    var g = ctx.createRadialGradient(W / 2, H / 2, H * 0.24, W / 2, H / 2, H * 0.8);
    g.addColorStop(0, 'rgba(86,46,165,0)');
    g.addColorStop(0.65, 'rgba(93,52,170,' + (a * 0.35) + ')');
    g.addColorStop(1, 'rgba(74,36,148,' + a + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* ================================================================== *
   *  总渲染
   * ================================================================== */

  function render(time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var shaking = fx.shake > 0.06;
    var shx = 0, shy = 0, zoom = 1;
    if (shaking) {
      shx = (Math.random() * 2 - 1) * fx.shake;
      shy = (Math.random() * 2 - 1) * fx.shake;
      zoom = 1.035;
    }

    ctx.save();
    if (zoom !== 1) {
      ctx.translate(W / 2 + shx, H / 2 + shy);
      ctx.scale(zoom, zoom);
      ctx.translate(-W / 2, -H / 2);
    }

    drawSky();
    drawSun(time);
    drawClouds(time);
    drawTiledLayer(layers.far, cam.x * 0.045, -cam.y * 0.05, 0.96);
    drawTiledLayer(layers.mid, cam.x * 0.17, -cam.y * 0.11, 1);
    drawTiledLayer(layers.near, cam.x * 0.48, -cam.y * 0.24, 1);
    drawTerrain(time);
    drawItems(time);
    drawShadow();
    drawRider(time);
    drawParticles(time);
    drawFloats();
    drawSpeedLines(time);

    ctx.restore();

    if (fx.bombFlash > 0) {
      ctx.fillStyle = 'rgba(128,78,214,' + Math.min(0.28, fx.bombFlash * 0.27) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    drawSlowVignette(time);
  }

  /* ================================================================== *
   *  游戏流程与状态
   * ================================================================== */

  function updateCamera(dt, demo) {
    var sx = demo ? C.MENU_PLAYER_X : C.PLAYER_SCREEN_X;
    var sy = demo ? C.MENU_PLAYER_Y : C.PLAYER_SCREEN_Y;
    cam.x = player.x - sx;
    var targetY = terrainY(player.x) - sy;
    if (cam.snap) {
      cam.y = targetY;
      cam.snap = false;
    } else {
      cam.y += (targetY - cam.y) * (1 - Math.exp(-7 * dt));
    }
  }

  function resetWorld(demo) {
    World.resetCourse(course);
    var fresh = World.createPlayer(0);
    player.x = fresh.x;
    player.y = fresh.y;
    player.speed = fresh.speed;
    player.vy = fresh.vy;
    player.onGround = fresh.onGround;
    player.angle = fresh.angle;
    player.holding = false;
    player.slowTimer = 0;
    player.airTime = 0;
    player.longestAir = 0;

    coinIndex = 0;
    bombIndex = 0;
    game.coins = 0;
    game.timeLeft = C.DURATION;
    game.lastTickSec = 0;
    game.lastTimeShown = -1;
    game.coachKey = '';
    game.coinStreak = 0;
    game.coinTimer = 0;
    game.slowShown = false;
    game.demo = !!demo;

    fx.shake = 0;
    fx.bombFlash = 0;
    fx.petalAcc = 0;
    anim.phase = 0;
    anim.blink = 0;
    anim.blinkTimer = 2.2;
    anim.happyPulse = 0;
    anim.landPulse = 0;
    particles.length = 0;
    floats.length = 0;

    clearInput();
    cam.x = player.x - (demo ? C.MENU_PLAYER_X : C.PLAYER_SCREEN_X);
    cam.y = terrainY(player.x) - (demo ? C.MENU_PLAYER_Y : C.PLAYER_SCREEN_Y);
    cam.snap = false;

    slowMeter.hidden = true;
    timerCard.classList.remove('is-urgent');
    if (demo) {
      overScreen.hidden = true;
      pauseScreen.hidden = true;
      menuScreen.hidden = false;
      hud.hidden = true;
    }
  }

  function updateWorld(dt, holdInput, demo) {
    var events = World.advancePlayer(player, dt, holdInput);
    handleMotionEvents(events, demo);
    collectItems(demo);

    if (!demo) {
      if (game.coinTimer > 0) {
        game.coinTimer -= dt;
        if (game.coinTimer <= 0) game.coinStreak = 0;
      }
    }

    anim.phase += dt * (4.2 + Math.min(8, player.speed / 115));
    updateCamera(dt, demo);
    updateFx(dt);

    fx.petalAcc += dt * (demo ? 3.4 : 4.5 + Math.min(4.5, player.speed / 170));
    while (fx.petalAcc >= 1) {
      fx.petalAcc -= 1;
      spawnPetal();
    }

    if (demo && player.x > course.maxX - 6000) {
      resetWorld(true);
    }
  }

  function setState(next) {
    state = next;
    stage.dataset.state = next;
  }

  function clearInput() {
    heldSources.clear();
    input.holding = false;
    canvasPointers.clear();
    btnPointer = null;
    if (touchHoldBtn) touchHoldBtn.classList.remove('is-down');
  }

  function setInputSource(source, on) {
    if (on) {
      if (state !== 'playing') return;
      if (!heldSources.has(source)) {
        heldSources.add(source);
        input.holding = true;
        audio.ensure();
      }
    } else {
      if (heldSources.delete(source)) {
        input.holding = heldSources.size > 0;
      }
    }
  }

  function updateMenuBest() {
    menuBest.textContent = bestScore > 0 ? fmt(bestScore) : '—';
  }

  function syncSoundUi() {
    stage.dataset.sound = soundEnabled ? 'on' : 'off';
    var label = soundEnabled ? '音效 开' : '音效 关';
    menuSoundLabel.textContent = label;
    var aria = soundEnabled ? '关闭声音' : '开启声音';
    soundBtn.setAttribute('aria-label', aria);
    soundBtn.title = '声音开关 (M)';
    menuSoundBtn.setAttribute('aria-label', aria);
  }

  function startGame() {
    audio.ensure();
    resetWorld(false);
    menuScreen.hidden = true;
    pauseScreen.hidden = true;
    overScreen.hidden = true;
    hud.hidden = false;
    hud.setAttribute('aria-hidden', 'false');
    setState('playing');
    game.coachKey = '';
    updateCoach(true);
    updateHud(true);
    syncSoundUi();
    if (soundEnabled) {
      audio.start();
      audio.setMusic(true);
    } else {
      audio.setMusic(false);
    }
    canvas.focus({ preventScroll: true });
    lastFrame = performance.now();
  }

  function pauseGame(auto) {
    if (state !== 'playing') return;
    clearInput();
    player.holding = false;
    setState('paused');
    audio.setMusic(false);
    pauseScreen.hidden = false;
    if (!auto) audio.click();
    try { resumeBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  function resumeGame() {
    if (state !== 'paused') return;
    audio.ensure();
    pauseScreen.hidden = true;
    setState('playing');
    game.coachKey = '';
    updateCoach(true);
    if (soundEnabled) {
      audio.setMusic(true);
      audio.click();
    }
    canvas.focus({ preventScroll: true });
    lastFrame = performance.now();
  }

  function goHome() {
    audio.setMusic(false);
    resetWorld(true);
    setState('menu');
    overScreen.hidden = true;
    pauseScreen.hidden = true;
    menuScreen.hidden = false;
    hud.hidden = true;
    hud.setAttribute('aria-hidden', 'true');
    updateMenuBest();
    syncSoundUi();
    if (document.activeElement && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (e) {}
    }
  }

  function spawnConfetti(count) {
    if (!confettiLayer) return;
    confettiLayer.innerHTML = '';
    var colors = ['#ff7c58', '#ffd34d', '#46c7b8', '#8c6de8', '#ff6b9d', '#ffffff', '#7bd8ff', '#ffa53d'];
    for (var i = 0; i < count; i++) {
      var s = document.createElement('i');
      s.className = 'confetti';
      s.style.left = rand(2, 98).toFixed(2) + '%';
      s.style.background = colors[i % colors.length];
      s.style.width = rand(6, 13) + 'px';
      s.style.height = rand(10, 21) + 'px';
      s.style.setProperty('--drift', rand(-110, 110).toFixed(0) + 'px');
      s.style.setProperty('--spin', rand(320, 1100).toFixed(0) + 'deg');
      s.style.animationDelay = rand(0, 0.55).toFixed(2) + 's';
      s.style.animationDuration = rand(1.6, 2.9).toFixed(2) + 's';
      if (i % 4 === 0) s.style.borderRadius = '50%';
      confettiLayer.appendChild(s);
    }
  }

  function finishRun() {
    if (state !== 'playing') return;
    clearInput();
    player.holding = false;
    audio.setMusic(false);

    var dist = Math.floor(player.x / C.PX_PER_M);
    var score = dist + game.coins * 10;
    var prevBest = bestScore;
    var isRecord = score > prevBest;
    if (isRecord) {
      bestScore = score;
      writeStore(BEST_KEY, bestScore);
    }

    finalScore.textContent = fmt(score);
    finalDistance.textContent = fmt(dist) + ' m';
    finalCoins.textContent = fmt(game.coins) + ' 枚';
    finalBest.textContent = bestScore > 0 ? fmt(bestScore) : '0';
    resultBurst.hidden = !isRecord;
    if (isRecord) {
      resultSub.textContent = '新纪录到手！云朵镇的风都追不上你～';
    } else if (prevBest > 0 && score >= prevBest * 0.9) {
      resultSub.textContent = '就差一点点！再来一局就能刷新纪录～';
    } else if (dist >= 820) {
      resultSub.textContent = '飞得真远！下次把金币也全都收进口袋～';
    } else {
      resultSub.textContent = '稳稳落地！再冲一次，说不定就是新纪录～';
    }

    updateMenuBest();
    setState('over');
    timerCard.classList.add('is-urgent');
    timeValue.textContent = '0.0';
    overScreen.hidden = false;
    spawnConfetti(isRecord ? 46 : 28);
    audio.finish(isRecord);
    try { againBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  function toggleSound() {
    var turningOn = !soundEnabled;
    soundEnabled = turningOn;
    writeStore(SOUND_KEY, soundEnabled ? 1 : 0);
    audio.setEnabled(soundEnabled);
    stage.dataset.sound = soundEnabled ? 'on' : 'off';
    menuSoundLabel.textContent = soundEnabled ? '音效 开' : '音效 关';
    var aria = soundEnabled ? '关闭声音' : '开启声音';
    soundBtn.setAttribute('aria-label', aria);
    menuSoundBtn.setAttribute('aria-label', aria);
    if (state === 'playing') {
      if (soundEnabled) audio.setMusic(true);
      else audio.setMusic(false);
    }
    if (turningOn) audio.click();
    if (canvas && document.activeElement === canvas) canvas.focus({ preventScroll: true });
  }

  function updateHud(force) {
    if (!game.demo) {
      var dist = Math.floor(player.x / C.PX_PER_M);
      var score = dist + game.coins * 10;
      setText(scoreValue, fmt(score));
      setText(distanceValue, fmt(dist));
      setText(coinValue, fmt(game.coins));

      var t = Math.max(0, game.timeLeft);
      var shown = t.toFixed(1);
      if (shown !== game.lastTimeShown) {
        game.lastTimeShown = shown;
        setText(timeValue, shown);
      }
      timerCard.classList.toggle('is-urgent', t <= 10.05 && state === 'playing');
    }

    var slowOn = player.slowTimer > 0.001;
    if (slowOn !== game.slowShown) {
      game.slowShown = slowOn;
      slowMeter.hidden = !slowOn;
    }
    if (slowOn) {
      slowTime.textContent = player.slowTimer.toFixed(1) + 's';
      slowFill.style.width = clamp(player.slowTimer / C.BOMB_SLOW_SECONDS, 0, 1) * 100 + '%';
    }
  }

  function updateCoach(force) {
    if (state !== 'playing') return;
    var slope = terrainSlope(player.x);
    var key, html, cls;
    if (player.onGround) {
      if (player.holding && slope > 0.045) {
        key = 'accel';
        html = '加速中！冲过谷底，到上坡再松开';
        cls = 'is-hot';
      } else if (player.holding && slope <= C.LAUNCH.triggerSlope) {
        key = 'release';
        html = '到上坡啦，快松开起飞！';
        cls = 'is-hot';
      } else {
        key = 'base';
        html = isTouch
          ? '按住屏幕俯冲 · 松开滑翔'
          : '<kbd>空格</kbd> 按住俯冲 · 松开滑翔 · 也可以按住画面';
        cls = '';
      }
    } else if (player.holding) {
      key = 'dive';
      html = '俯冲中…松开可以滑翔';
      cls = 'is-hot';
    } else {
      key = 'glide';
      html = '滑翔中～按住可以俯冲落地';
      cls = 'is-glide';
    }
    if (force || key !== game.coachKey) {
      game.coachKey = key;
      coachTip.className = 'coach ' + cls;
      coachText.innerHTML = html;
    }
  }

  /* ================================================================== *
   *  主循环
   * ================================================================== */

  function frame(now) {
    if (!lastFrame) lastFrame = now;
    var dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (dt < 0) dt = 0;
    // 60 秒倒计时按真实流逝时间走；物理用不超过 1/60 秒的小步追上来，
    // 这样低帧率设备上也不会出现“游戏内一分钟比现实更长”的情况。
    if (dt > 0.25) dt = 0.25;
    if (state !== 'paused') simTime += dt;

    if (state === 'playing') {
      var remaining = dt;
      var finishNow = false;
      if (game.timeLeft - dt <= 0) {
        remaining = Math.max(0, game.timeLeft);
        game.timeLeft = 0;
        finishNow = true;
      } else {
        game.timeLeft -= dt;
      }
      if (!finishNow && game.timeLeft <= 5.05 && game.timeLeft > 0) {
        var sec = Math.ceil(game.timeLeft);
        if (sec > 0 && sec !== game.lastTickSec) {
          game.lastTickSec = sec;
          audio.tick();
        }
      }
      var left = remaining;
      while (left > 0.000001) {
        var step = Math.min(left, 1 / 60);
        updateWorld(step, input.holding, false);
        left -= step;
      }
      if (finishNow) {
        updateHud(true);
        finishRun();
      } else {
        updateCoach(false);
        updateHud(false);
        audio.updateMusic();
      }
    } else if (state === 'menu') {
      var menuLeft = dt;
      while (menuLeft > 0.000001) {
        var menuStep = Math.min(menuLeft, 1 / 60);
        updateWorld(menuStep, World.autopilotHolding(player), true);
        menuLeft -= menuStep;
      }
    } else if (state === 'paused') {
      // 画面冻结，但保留时间变量，避免恢复时跳帧
    } else if (state === 'over') {
      updateFx(dt);
    }

    render(simTime);
    window.requestAnimationFrame(frame);
  }

  /* ================================================================== *
   *  输入与界面事件
   * ================================================================== */

  function detectTouch() {
    isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    document.body.classList.toggle('is-touch', !!isTouch);
  }

  function onKeyDown(e) {
    var code = e.code;
    if (code === 'KeyM' && !e.repeat) {
      toggleSound();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (state === 'playing') {
        e.preventDefault();
        pauseGame(false);
      } else if (state === 'paused') {
        e.preventDefault();
        resumeGame();
      }
      return;
    }
    if (code === 'Space') {
      if (state === 'playing') {
        e.preventDefault();
        if (!e.repeat) {
          setInputSource('key-space', true);
        }
        return;
      }
      if (state === 'menu' || state === 'over') {
        var ae = document.activeElement;
        var activeIsButton = ae && ae.tagName === 'BUTTON' && !ae.hidden && ae.offsetParent !== null;
        if (!activeIsButton) {
          e.preventDefault();
          if (!e.repeat) {
            if (state === 'menu') startGame();
            else startGame();
          }
        }
      }
      return;
    }
    if ((code === 'Enter') && (state === 'menu' || state === 'over' || state === 'paused')) {
      var active = document.activeElement;
      var isBtn = active && active.tagName === 'BUTTON' && active.offsetParent !== null;
      if (!isBtn) {
        e.preventDefault();
        if (!e.repeat) {
          if (state === 'menu' || state === 'over') startGame();
          else if (state === 'paused') resumeGame();
        }
      }
    }
  }

  function onKeyUp(e) {
    if (e.code === 'Space') {
      setInputSource('key-space', false);
    }
  }

  function markTouchPointer(e) {
    if (e.pointerType === 'touch' && !isTouch) {
      isTouch = true;
      document.body.classList.add('is-touch');
    }
  }

  function bindHoldButton() {
    touchHoldBtn.addEventListener('pointerdown', function (e) {
      if (state !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      markTouchPointer(e);
      btnPointer = e.pointerId;
      try { touchHoldBtn.setPointerCapture(e.pointerId); } catch (err) {}
      touchHoldBtn.classList.add('is-down');
      setInputSource('btn-' + e.pointerId, true);
    });
    function release(e) {
      if (btnPointer !== e.pointerId) return;
      setInputSource('btn-' + e.pointerId, false);
      touchHoldBtn.classList.remove('is-down');
      btnPointer = null;
    }
    touchHoldBtn.addEventListener('pointerup', release);
    touchHoldBtn.addEventListener('pointercancel', release);
    touchHoldBtn.addEventListener('lostpointercapture', release);
    touchHoldBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function bindEvents() {
    startBtn.addEventListener('click', function () {
      startGame();
    });
    soundBtn.addEventListener('click', function () {
      toggleSound();
      if (state === 'playing') canvas.focus({ preventScroll: true });
    });
    pauseBtn.addEventListener('click', function () {
      pauseGame(false);
    });
    menuSoundBtn.addEventListener('click', function () {
      toggleSound();
    });
    resumeBtn.addEventListener('click', function () {
      resumeGame();
    });
    restartFromPauseBtn.addEventListener('click', function () {
      startGame();
    });
    homeFromPauseBtn.addEventListener('click', function () {
      audio.click();
      goHome();
    });
    againBtn.addEventListener('click', function () {
      startGame();
    });
    homeFromOverBtn.addEventListener('click', function () {
      audio.click();
      goHome();
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      markTouchPointer(e);
      if (state === 'menu') {
        e.preventDefault();
        startGame();
        return;
      }
      if (state !== 'playing') return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      canvasPointers.add(e.pointerId);
      setInputSource('canvas-' + e.pointerId, true);
    });
    function releaseCanvas(e) {
      if (canvasPointers.delete(e.pointerId)) {
        setInputSource('canvas-' + e.pointerId, false);
      }
    }
    canvas.addEventListener('pointerup', releaseCanvas);
    canvas.addEventListener('pointercancel', releaseCanvas);
    canvas.addEventListener('lostpointercapture', releaseCanvas);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('blur', function () {
      if (state === 'playing') pauseGame(true);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state === 'playing') pauseGame(true);
    });
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') markTouchPointer(e);
    }, true);
    bindHoldButton();
  }

  function resizeCanvas() {
    var nd = Math.min(2, window.devicePixelRatio || 1);
    var pxW = Math.round(W * nd);
    var pxH = Math.round(H * nd);
    if (dpr !== nd || canvas.width !== pxW || canvas.height !== pxH) {
      dpr = nd;
      canvas.width = pxW;
      canvas.height = pxH;
    }
  }

  /* ================================================================== *
   *  启动
   * ================================================================== */

  function boot() {
    detectTouch();
    resizeCanvas();
    syncSoundUi();
    updateMenuBest();
    resetWorld(true);
    setState('menu');
    bindEvents();
    if (isTouch) document.body.classList.add('is-touch');
    if (window.location.search.indexOf('debug=1') !== -1) {
      window.JutuanDebug = {
        get: function () {
          return {
            state: state,
            timeLeft: game.timeLeft,
            x: player.x,
            y: player.y,
            groundY: terrainY(player.x),
            onGround: player.onGround,
            holding: player.holding,
            speed: player.speed,
            vy: player.vy,
            slope: terrainSlope(player.x),
            slow: player.slowTimer,
            coins: game.coins,
            score: Math.floor(player.x / C.PX_PER_M) + game.coins * 10,
            cameraX: cam.x,
            cameraY: cam.y,
            particles: particles.length,
            floats: floats.length,
            isTouch: isTouch
          };
        },
        startGame: startGame,
        pauseGame: pauseGame,
        resumeGame: resumeGame,
        goHome: goHome,
        finishRun: finishRun,
        setInputSource: setInputSource,
        placeAtBomb: function (index) {
          var b = course.bombs[index || 0];
          if (!b) return false;
          clearInput();
          player.holding = false;
          player.slowTimer = 0;
          player.x = b.x - 110;
          player.y = b.y + 84;
          player.vy = 0;
          player.onGround = false;
          player.speed = 500;
          player.airTime = 0;
          coinIndex = lowerBoundX(course.coins, player.x - 180);
          bombIndex = lowerBoundX(course.bombs, player.x - 180);
          cam.x = player.x - C.PLAYER_SCREEN_X;
          cam.y = Math.min(cam.y, terrainY(player.x) - C.PLAYER_SCREEN_Y);
          return true;
        }
      };
    }
    window.requestAnimationFrame(function (t) {
      lastFrame = t;
      window.requestAnimationFrame(frame);
    });
  }

  boot();
})();
