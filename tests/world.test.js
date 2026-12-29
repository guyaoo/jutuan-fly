'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../world.js');

const C = World.CONFIG;
const DT = 1 / 60;

function clonePlayer(p) {
  return {
    x: p.x, y: p.y, speed: p.speed, vy: p.vy, onGround: p.onGround,
    angle: p.angle, holding: p.holding, slowTimer: p.slowTimer,
    airTime: p.airTime, longestAir: p.longestAir, wasSlow: p.wasSlow
  };
}

function simulate(strategy, duration) {
  const course = World.buildCourse();
  const p = World.createPlayer(0);
  let coinIndex = 0;
  let bombIndex = 0;
  let coins = 0;
  let bombsHit = 0;
  let launches = 0;
  let liftoffs = 0;
  let perfect = 0;
  let slowSeconds = 0;
  let maxAltitude = 0;
  let maxSpeed = 0;
  let minSpeed = Infinity;
  let lastHolding = false;
  const frames = Math.round(duration / DT);

  for (let frame = 0; frame < frames; frame++) {
    let holding;
    if (strategy === 'autopilot') {
      holding = World.autopilotHolding(p);
    } else if (strategy === 'always') {
      holding = true;
    } else if (strategy === 'downhill') {
      holding = p.onGround && World.terrainSlope(p.x) > -0.055;
    } else {
      holding = false;
    }
    lastHolding = holding;

    const events = World.advancePlayer(p, DT, holding);
    for (const ev of events) {
      if (ev.type === 'launch') launches++;
      if (ev.type === 'liftoff') liftoffs++;
      if (ev.type === 'perfectLanding') perfect++;
    }

    while (coinIndex < course.coins.length && course.coins[coinIndex].x < p.x - 150) coinIndex++;
    for (let i = coinIndex; i < course.coins.length && course.coins[i].x <= p.x + 150; i++) {
      const c = course.coins[i];
      if (!c.active) continue;
      const nx = Math.max(p.x - 34, Math.min(c.x, p.x + 34));
      const ny = Math.max(p.y - 152, Math.min(c.y, p.y - 20));
      if (Math.hypot(c.x - nx, c.y - ny) <= 25) {
        c.active = false;
        coins++;
      }
    }

    while (bombIndex < course.bombs.length && course.bombs[bombIndex].x < p.x - 150) bombIndex++;
    for (let i = bombIndex; i < course.bombs.length && course.bombs[i].x <= p.x + 150; i++) {
      const b = course.bombs[i];
      if (!b.active) continue;
      if (Math.hypot(b.x - p.x, b.y - (p.y - 84)) <= 57) {
        b.active = false;
        bombsHit++;
        World.applyBomb(p);
      }
    }

    if (p.slowTimer > 0) slowSeconds += DT;
    maxAltitude = Math.max(maxAltitude, World.terrainY(p.x) - p.y);
    maxSpeed = Math.max(maxSpeed, p.speed);
    minSpeed = Math.min(minSpeed, p.speed);
  }

  const distanceM = Math.floor(p.x / C.PX_PER_M);
  return {
    player: p,
    distanceM,
    coins,
    score: distanceM + coins * 10,
    bombsHit,
    launches,
    liftoffs,
    perfect,
    slowSeconds,
    maxAltitude,
    maxSpeed,
    minSpeed,
    lastHolding,
    course
  };
}

test('terrain is smooth, finite and has gentle but visible hills', () => {
  let minSlope = Infinity;
  let maxSlope = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let x = 0; x <= 60000; x += 17) {
    const y = World.terrainY(x);
    const s = World.terrainSlope(x);
    assert.ok(Number.isFinite(y), 'terrainY finite');
    assert.ok(Number.isFinite(s), 'terrainSlope finite');
    assert.ok(Math.abs(s) < 0.55, 'slope stays playable');
    minSlope = Math.min(minSlope, s);
    maxSlope = Math.max(maxSlope, s);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  assert.ok(maxSlope - minSlope > 0.55, 'course has both uphill and downhill sections');
  assert.ok(maxY - minY > 150, 'course has enough vertical shape');
  assert.ok(World.terrainSlope(0) > 0.05, 'start is a gentle downhill for an easy first tuck');

  // Numeric continuity: a 1px step never changes height unexpectedly.
  for (let x = 100; x < 60000; x += 173) {
    assert.ok(Math.abs(World.terrainY(x + 1) - World.terrainY(x)) < 0.6);
  }
});

test('course generation is deterministic', () => {
  const a = World.buildCourse();
  const b = World.buildCourse();
  assert.equal(a.coins.length, b.coins.length);
  assert.equal(a.bombs.length, b.bombs.length);
  assert.equal(a.trails.length, b.trails.length);
  assert.deepEqual(a.bombs.map(o => [o.x, o.y]), b.bombs.map(o => [o.x, o.y]));
  assert.deepEqual(a.coins.slice(0, 80).map(o => [o.x, o.y]), b.coins.slice(0, 80).map(o => [o.x, o.y]));
});

test('course has an early coin trail, early bomb and safe, well-spaced bombs', () => {
  const course = World.buildCourse();
  assert.ok(course.coins.length > 900, 'enough coins for a 60 second run');
  assert.ok(course.trails.length > 20, 'enough hilltop flight trails');
  assert.ok(course.bombs.length > 8, 'bombs appear throughout the course');
  assert.ok(course.coins[0].x < 900, 'first coins are close to the start');
  assert.ok(course.bombs[0].x < 5000, 'first bomb appears early');

  let lastBombX = -Infinity;
  for (const b of course.bombs) {
    const altitude = World.terrainY(b.x) - b.y;
    assert.ok(altitude >= 180, 'bomb floats high enough to be safe on the ground');
    assert.ok(b.y > 40 && b.y < 500, 'bomb stays in a visible air lane');
    assert.ok(b.x - lastBombX > 2500, 'bombs are spaced apart');
    lastBombX = b.x;
  }
  for (const c of course.coins) {
    assert.ok(World.terrainY(c.x) - c.y >= 42, 'no coin is buried in the hill');
  }
  assert.equal(course.coins[0].kind, 'coin');
  assert.equal(course.bombs[0].kind, 'bomb');
});

test('resetCourse makes collected items available again', () => {
  const course = World.buildCourse();
  course.coins[0].active = false;
  course.bombs[0].active = false;
  World.resetCourse(course);
  assert.equal(course.coins[0].active, true);
  assert.equal(course.bombs[0].active, true);
});

test('releasing on an uphill launches the rider into the air', () => {
  const course = World.buildCourse();
  const launchX = course.trails[0].launchX;
  const p = World.createPlayer(launchX);
  p.speed = 640;
  p.holding = true;
  p.onGround = true;
  const events = World.advancePlayer(p, DT, false);
  const launch = events.find(e => e.type === 'launch');
  assert.ok(launch, 'a launch event is emitted');
  assert.equal(p.onGround, false);
  assert.ok(p.vy < -230, 'launch gives a meaningful upward impulse');
  assert.ok(p.holding === false);
});

test('holding on a downhill is faster than not holding', () => {
  const x = 0;
  const held = World.createPlayer(x);
  const free = World.createPlayer(x);
  held.speed = 430;
  free.speed = 430;
  for (let i = 0; i < 45; i++) {
    World.advancePlayer(held, DT, true);
    World.advancePlayer(free, DT, false);
  }
  assert.ok(held.x > free.x + 10, 'tucking accelerates along the opening downhill');
  assert.ok(held.speed > free.speed);
});

test('a slow bomb slows the rider for several seconds', () => {
  const base = World.createPlayer(200);
  base.speed = 620;
  const normal = clonePlayer(base);
  const slowed = clonePlayer(base);
  World.applyBomb(slowed);
  assert.equal(slowed.slowTimer, C.BOMB_SLOW_SECONDS);
  assert.ok(slowed.speed < base.speed, 'impact immediately removes a little speed');
  for (let i = 0; i < 90; i++) {
    World.advancePlayer(normal, DT, true);
    World.advancePlayer(slowed, DT, true);
  }
  assert.ok(slowed.slowTimer > 2, 'slow effect lasts multiple seconds');
  assert.ok(slowed.speed < normal.speed * 0.8, 'slowed rider is clearly slower');
  assert.ok(slowed.x < normal.x - 30, 'slowed rider covers less ground');
});

test('60 second autopilot run is healthy, rewarding and skill-based', () => {
  const auto = simulate('autopilot', C.DURATION);
  const never = simulate('never', C.DURATION);

  assert.ok(auto.distanceM > 800, `autopilot covers a real course (got ${auto.distanceM}m)`);
  assert.ok(auto.coins > 300, `autopilot collects plenty of coins (got ${auto.coins})`);
  assert.ok(auto.launches > 15, `repeated launches are possible (got ${auto.launches})`);
  assert.ok(auto.perfect > 5, `tuck landings are rewarded (got ${auto.perfect})`);
  assert.ok(auto.maxAltitude > 180, 'rider can genuinely glide high above the hills');
  assert.ok(auto.maxAltitude < 460, 'flight never leaves the visible scene');
  assert.ok(auto.maxSpeed <= C.SPEED_MAX + 1, 'speed is capped');
  assert.ok(auto.minSpeed >= 180, 'speed never collapses');
  assert.ok(auto.slowSeconds > 0 && auto.slowSeconds < 15, 'bombs are a real but occasional setback');
  assert.ok(auto.bombsHit >= 1, 'an autopilot run meets at least one bomb');
  assert.ok(auto.distanceM > never.distanceM + 60, 'tucking and launching beats never pressing');
  assert.ok(auto.coins > never.coins + 40, 'gliding through the air collects noticeably more coins');
  assert.ok(auto.score > never.score + 350, 'skilled tuck-and-glide play earns a clearly better score');
  assert.equal(auto.score, auto.distanceM + auto.coins * 10, 'score is distance + 10 per coin');
});

test('repeated 60 second runs from a fresh course stay consistent', () => {
  const a = simulate('autopilot', 12);
  const b = simulate('autopilot', 12);
  assert.ok(Math.abs(a.distanceM - b.distanceM) <= 1);
  assert.equal(a.coins, b.coins);
  assert.ok(a.distanceM > 140 && a.coins > 60);
});
