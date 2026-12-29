/* 橘团飞飞 · 世界与关卡
 * 纯逻辑模块：地形、飞行参考轨迹、确定性关卡内容。
 * 浏览器中挂到 window.JutuanWorld，Node 中可直接 require，便于测试。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JutuanWorld = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TAU = Math.PI * 2;

  var CONFIG = {
    W: 1280,
    H: 720,
    DURATION: 60,
    PX_PER_M: 40,
    MAX_X: 76000,
    PLAYER_SCREEN_X: 300,
    PLAYER_SCREEN_Y: 445,
    MENU_PLAYER_X: 940,
    MENU_PLAYER_Y: 462,
    GLIDE_GRAVITY: 560,
    DIVE_GRAVITY: 2200,
    GROUND_LIFTOFF_GRAVITY: 560,
    BOMB_SLOW_FACTOR: 0.56,
    BOMB_SLOW_SECONDS: 3.6,
    SPEED_MIN: 250,
    SPEED_MAX: 950,
    START_SPEED: 440,
    BASE_SPEED_MAX: 620,
    LAUNCH: {
      slopeFactor: 0.9,
      base: 300,
      speedFactor: 0.1,
      minVy: -590,
      maxVy: -230,
      triggerSlope: -0.035,
      triggerSpeed: 260
    }
  };

  var TERRAIN = {
    base: 430,
    waves: [
      { amp: 82, freq: 0.00175, phase: 0.15 },
      { amp: 40, freq: 0.004, phase: 1.1 },
      { amp: 15, freq: 0.0083, phase: 2.4 },
      { amp: 24, freq: 0.00062, phase: -0.6 }
    ]
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function terrainY(x) {
    var y = TERRAIN.base;
    for (var i = 0; i < TERRAIN.waves.length; i++) {
      var w = TERRAIN.waves[i];
      y += w.amp * Math.sin(x * w.freq + w.phase);
    }
    return y;
  }

  function terrainSlope(x) {
    var s = 0;
    for (var i = 0; i < TERRAIN.waves.length; i++) {
      var w = TERRAIN.waves[i];
      s += w.amp * w.freq * Math.cos(x * w.freq + w.phase);
    }
    return s;
  }

  function baseSpeedAt(x) {
    var meters = Math.max(0, x) / CONFIG.PX_PER_M;
    return Math.min(CONFIG.BASE_SPEED_MAX, CONFIG.START_SPEED + meters * 0.22);
  }

  function launchVy(slope, speed) {
    var L = CONFIG.LAUNCH;
    return clamp(slope * speed * L.slopeFactor - L.base - speed * L.speedFactor, L.minVy, L.maxVy);
  }

  /* 找到所有“坡顶”：坡度由负（上坡）变为正（下坡）的位置。 */
  function findCrests(maxX, step) {
    step = step || 8;
    var crests = [];
    var prev = terrainSlope(0);
    for (var x = step; x <= maxX; x += step) {
      var s = terrainSlope(x);
      if (prev < 0 && s >= 0) {
        var lo = x - step;
        var hi = x;
        for (var k = 0; k < 14; k++) {
          var mid = (lo + hi) / 2;
          if (terrainSlope(mid) < 0) lo = mid;
          else hi = mid;
        }
        crests.push((lo + hi) / 2);
      }
      prev = s;
    }
    return crests;
  }

  /* 每个坡顶配一个“上坡起跳点”：尽量靠近坡顶、且坡度足够明显。 */
  function findLaunchPoint(crestX) {
    for (var dx = 35; dx <= 210; dx += 7) {
      var x = crestX - dx;
      if (terrainSlope(x) <= -0.06) return x;
    }
    return crestX - 80;
  }

  function simulateFlight(x0, speed0) {
    var dt = 0.008;
    var x = x0;
    var y = terrainY(x0);
    var vy = launchVy(terrainSlope(x0), speed0);
    var t = 0;
    var points = [{ x: x, y: y, t: 0 }];
    var landed = false;
    var guard = 0;
    while (t < 3.2) {
      t += dt;
      x += speed0 * dt;
      vy += CONFIG.GLIDE_GRAVITY * dt;
      y += vy * dt;
      points.push({ x: x, y: y, t: t });
      var ground = terrainY(x);
      if (y >= ground && vy > 0) {
        y = ground;
        landed = true;
        break;
      }
      guard++;
      if (guard > 500) break;
    }
    var apexAlt = 0;
    var apexIndex = 0;
    for (var i = 0; i < points.length; i++) {
      var alt = terrainY(points[i].x) - points[i].y;
      if (alt > apexAlt) {
        apexAlt = alt;
        apexIndex = i;
      }
    }
    return {
      launchX: x0,
      launchY: terrainY(x0),
      speed: speed0,
      points: points,
      landX: x,
      landY: y,
      apexX: points[apexIndex].x,
      apexY: points[apexIndex].y,
      apexAlt: apexAlt,
      airTime: t,
      landed: landed
    };
  }

  function flightYAt(ref, x) {
    var pts = ref.points;
    if (x <= pts[0].x) return pts[0].y;
    if (x >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
    var lo = 0;
    var hi = pts.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (pts[mid].x <= x) lo = mid;
      else hi = mid;
    }
    var a = pts[lo];
    var b = pts[hi];
    var f = (x - a.x) / (b.x - a.x || 1);
    return a.y + (b.y - a.y) * f;
  }

  function makeCoin(x, y) {
    return {
      kind: 'coin',
      x: x,
      y: y,
      phase: (x * 0.013 + y * 0.007) % TAU,
      active: true
    };
  }

  function makeBomb(x, y) {
    return {
      kind: 'bomb',
      x: x,
      y: y,
      phase: (x * 0.0031) % TAU,
      active: true
    };
  }

  function buildCourse(maxX) {
    maxX = maxX || CONFIG.MAX_X;
    var coins = [];
    var bombs = [];
    var trails = [];
    var crests = findCrests(maxX - 1200);
    var cursor = 540;
    var lineIndex = 0;
    var trailIndex = 0;
    var lastBombX = -100000;

    function fillGround(startX, endX) {
      var x = startX;
      while (x + 5 * 48 <= endX) {
        var count = 5 + (lineIndex % 3);
        var width = (count - 1) * 48;
        if (x + width > endX) count = Math.max(3, Math.floor((endX - x) / 48) + 1);
        if (count < 3) break;
        for (var i = 0; i < count; i++) {
          var cx = x + i * 48;
          coins.push(makeCoin(cx, terrainY(cx) - 57));
        }
        x += (count - 1) * 48 + 112 + ((lineIndex * 37) % 54);
        lineIndex++;
      }
    }

    for (var ci = 0; ci < crests.length; ci++) {
      var crestX = crests[ci];
      var launchX = findLaunchPoint(crestX);
      if (launchX < cursor + 130) continue;

      var ref = simulateFlight(launchX, 640);
      var span = ref.landX - ref.launchX;
      if (span < 360 || ref.airTime < 0.85) continue;

      // 起跳前的地面金币
      fillGround(cursor, launchX - 95);
      if (cursor < launchX - 95) {
        cursor = launchX - 95;
      }

      var trailCoins = [];
      // 空中金币：沿参考飞行轨迹均匀摆放
      for (var ax = launchX + 74; ax <= ref.landX - 62; ax += 50) {
        var ay = flightYAt(ref, ax);
        // 安全检查：金币至少在地面之上 66px，避免埋进坡里
        if (terrainY(ax) - ay < 66) continue;
        trailCoins.push(makeCoin(ax, ay));
      }

      // 落点附近留两枚地面金币：飞得好的玩家拿空中金币，没飞起来的也有小安慰
      for (var gx = ref.landX - 138; gx <= ref.landX - 78; gx += 60) {
        coins.push(makeCoin(gx, terrainY(gx) - 57));
      }

      // 飞行轨迹的顶点放慢吞吞炸弹：只放在离地足够高的地方，地面上绝对安全；
      // 同时保证两颗炸弹之间留出足够的距离，避免连续被减速。
      var bomb = null;
      if (trailIndex > 0 && ref.apexAlt >= 185 && ref.apexX - lastBombX > 2600) {
        bomb = makeBomb(ref.apexX, ref.apexY);
        bombs.push(bomb);
        lastBombX = ref.apexX;
      }

      for (var ti = 0; ti < trailCoins.length; ti++) {
        var c = trailCoins[ti];
        if (bomb && Math.abs(c.x - bomb.x) < 72) continue;
        coins.push(c);
      }

      trails.push({
        index: trailIndex,
        crestX: crestX,
        launchX: launchX,
        landX: ref.landX,
        apexX: ref.apexX,
        apexAlt: ref.apexAlt,
        airTime: ref.airTime,
        bomb: bomb
      });
      trailIndex++;
      cursor = ref.landX + 150;
    }

    fillGround(cursor, maxX - 900);

    coins.sort(function (a, b) { return a.x - b.x; });
    bombs.sort(function (a, b) { return a.x - b.x; });

    return {
      maxX: maxX,
      coins: coins,
      bombs: bombs,
      trails: trails,
      crests: crests
    };
  }

  function resetCourse(course) {
    for (var i = 0; i < course.coins.length; i++) course.coins[i].active = true;
    for (var j = 0; j < course.bombs.length; j++) course.bombs[j].active = true;
  }

  /* ------------------------------------------------------------------ *
   *  角色运动（与画面解耦，浏览器和测试共用同一套物理）
   * ------------------------------------------------------------------ */

  function createPlayer(startX) {
    startX = startX || 0;
    var slope = terrainSlope(startX);
    return {
      x: startX,
      y: terrainY(startX),
      speed: CONFIG.START_SPEED,
      vy: 0,
      onGround: true,
      angle: Math.atan(slope),
      holding: false,
      slowTimer: 0,
      airTime: 0,
      longestAir: 0,
      wasSlow: false
    };
  }

  /* 松开按键：如果正在上坡，就把角色弹射出去。返回事件或 null。 */
  function tryLaunchOnRelease(p) {
    if (!p.onGround) return null;
    var slope = terrainSlope(p.x);
    if (slope > CONFIG.LAUNCH.triggerSlope) return null;
    if (p.speed < CONFIG.LAUNCH.triggerSpeed) return null;
    p.vy = launchVy(slope, p.speed);
    p.onGround = false;
    p.holding = false;
    p.airTime = 0;
    return { type: 'launch', slope: slope, vy: p.vy };
  }

  function advancePlayer(p, dt, holding) {
    var events = [];
    holding = !!holding;

    if (p.holding && !holding) {
      var launch = tryLaunchOnRelease(p);
      if (launch) events.push(launch);
      else p.holding = false;
    } else if (holding !== p.holding) {
      p.holding = holding;
    }

    if (p.slowTimer > 0) {
      p.slowTimer = Math.max(0, p.slowTimer - dt);
      if (p.slowTimer === 0) events.push({ type: 'slowEnd' });
    }

    var slowMul = p.slowTimer > 0 ? CONFIG.BOMB_SLOW_FACTOR : 1;
    var base = baseSpeedAt(p.x) * slowMul;

    if (p.onGround) {
      p.airTime = 0;
      var slope = terrainSlope(p.x);
      var target = base + clamp(slope * 1050, -190, 280);
      if (holding && slope > 0) target += slope * 520;
      target = clamp(target, CONFIG.SPEED_MIN, CONFIG.SPEED_MAX);
      var rate = holding ? 1.45 : 0.95;
      p.speed += (target - p.speed) * (1 - Math.exp(-rate * dt));
      p.speed = clamp(p.speed, CONFIG.SPEED_MIN, CONFIG.SPEED_MAX);

      var nx = p.x + p.speed * dt;
      var vyGround = slope * p.speed;
      var freeY = p.y + vyGround * dt + 0.5 * CONFIG.GROUND_LIFTOFF_GRAVITY * dt * dt;
      var nextGround = terrainY(nx);

      if (freeY < nextGround - 1.25) {
        // 山坡变陡/变缓时，角色自然腾空
        p.onGround = false;
        p.x = nx;
        p.y = freeY;
        p.vy = vyGround + CONFIG.GROUND_LIFTOFF_GRAVITY * dt;
        p.airTime = 0;
        events.push({ type: 'liftoff' });
      } else {
        p.x = nx;
        p.y = nextGround;
        p.vy = terrainSlope(p.x) * p.speed;
      }
    } else {
      p.airTime += dt;
      var airTarget = base * 0.94;
      var drag = p.slowTimer > 0 ? 0.85 : 0.09;
      p.speed += (airTarget - p.speed) * (1 - Math.exp(-drag * dt));
      p.speed = clamp(p.speed, 190, CONFIG.SPEED_MAX);

      var g = holding ? CONFIG.DIVE_GRAVITY : CONFIG.GLIDE_GRAVITY;
      p.vy += g * dt;
      p.x += p.speed * dt;
      p.y += p.vy * dt;

      var ground = terrainY(p.x);
      if (p.y >= ground) {
        p.y = ground;
        var landSlope = terrainSlope(p.x);
        p.onGround = true;
        p.vy = landSlope * p.speed;
        var airTime = p.airTime;
        p.airTime = 0;
        p.longestAir = Math.max(p.longestAir || 0, airTime);

        if (landSlope > 0.04 && holding) {
          var boost = 38;
          p.speed = clamp(p.speed + boost, CONFIG.SPEED_MIN, CONFIG.SPEED_MAX);
          events.push({ type: 'perfectLanding', airTime: airTime, boost: boost });
        } else if (landSlope < -0.04) {
          p.speed = Math.max(CONFIG.SPEED_MIN, p.speed * 0.94);
          events.push({ type: 'hardLanding', airTime: airTime });
        } else {
          events.push({ type: 'landing', airTime: airTime });
        }
        events.push({ type: 'landed', airTime: airTime });
      }
    }

    var targetAngle;
    if (p.onGround) {
      targetAngle = Math.atan(terrainSlope(p.x)) + (holding ? 0.035 : 0);
    } else {
      targetAngle = clamp(Math.atan2(p.vy, Math.max(p.speed, 220)) * 0.62, -0.55, 0.6);
    }
    var angleRate = p.onGround ? 16 : 7;
    p.angle += (targetAngle - p.angle) * (1 - Math.exp(-angleRate * dt));

    return events;
  }

  function applyBomb(p) {
    p.slowTimer = CONFIG.BOMB_SLOW_SECONDS;
    p.speed *= 0.9;
  }

  /* 自动试玩：下坡按住、上坡松开、下落时俯冲。用于菜单演示和数值验证。 */
  function autopilotHolding(p) {
    // 一直按住冲过谷底，进入上坡后再松开，才会触发起飞。
    if (p.onGround) return terrainSlope(p.x) > -0.055;
    // 空中先滑翔着把金币弧线收完，下坠变快时再俯冲落地。
    return p.vy > 360;
  }

  return {
    CONFIG: CONFIG,
    TERRAIN: TERRAIN,
    TAU: TAU,
    clamp: clamp,
    terrainY: terrainY,
    terrainSlope: terrainSlope,
    baseSpeedAt: baseSpeedAt,
    launchVy: launchVy,
    findCrests: findCrests,
    findLaunchPoint: findLaunchPoint,
    simulateFlight: simulateFlight,
    flightYAt: flightYAt,
    buildCourse: buildCourse,
    resetCourse: resetCourse,
    createPlayer: createPlayer,
    tryLaunchOnRelease: tryLaunchOnRelease,
    advancePlayer: advancePlayer,
    applyBomb: applyBomb,
    autopilotHolding: autopilotHolding
  };
});
