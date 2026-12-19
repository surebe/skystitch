// SKYSTITCH — Thread the Rings, Close the Loop, Land the Route.
// Every ring you thread sews a glowing golden stitch-line to the last.
// Land home to close the loop and bank the whole route at a growing multiplier.
// 36 sky rings - 18 landmarks - 12 aircraft - 24 missions - 3 modes - 4 cameras/screens.
import { AIRCRAFT, LANDMARKS, MISSIONS, ROUTES, MODES, buildRings, mulberry32 } from "./data.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize); resize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angNorm(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function headingDeg(h) { return ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360; }
function compassName(deg) { return ["N","NE","E","SE","S","SW","W","NW"][Math.round(deg / 45) % 8]; }

// ---------- scenery (seeded, identical every run) ----------
const rng = mulberry32(20261219);
const islandShape = LANDMARKS.map(() => Array.from({ length: 16 }, () => 0.78 + rng() * 0.38));
const trees = [], buildings = [], fields = [], clouds = [], stormCells = [], birds = [];
LANDMARKS.forEach((lm, li) => {
  const treeCount = { forest: 90, jungle: 110, home: 46, farm: 30, terraces: 26, harbour: 22 }[lm.kind] || 12;
  for (let i = 0; i < treeCount; i++) {
    const a = rng() * TAU, d = Math.sqrt(rng()) * lm.r * 0.82;
    trees.push({ x: lm.x + Math.cos(a) * d, z: lm.z + Math.sin(a) * d, s: 26 + rng() * 30, tone: rng() });
  }
  if (lm.kind === "city" || lm.kind === "harbour") {
    const n = lm.kind === "city" ? 64 : 30;
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * lm.r * 0.66;
      buildings.push({ x: lm.x + Math.cos(a) * d, z: lm.z + Math.sin(a) * d,
        w: 70 + rng() * 110, h: 90 + rng() * (lm.kind === "city" ? 420 : 200), tone: rng() });
    }
  }
  if (lm.kind === "farm" || lm.kind === "terraces") {
    for (let i = 0; i < 22; i++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * lm.r * 0.7;
      fields.push({ x: lm.x + Math.cos(a) * d, z: lm.z + Math.sin(a) * d,
        w: 260 + rng() * 340, d: 200 + rng() * 300, rot: rng() * TAU, tone: rng(), terraces: lm.kind === "terraces" });
    }
  }
});
for (let i = 0; i < 110; i++) clouds.push({ x: (rng() - 0.5) * 30000, z: (rng() - 0.5) * 30000, y: 900 + rng() * 900, s: 260 + rng() * 520, tone: rng() });
for (let i = 0; i < 7; i++) stormCells.push({ x: (rng() - 0.5) * 18000, z: (rng() - 0.5) * 18000, y: 620, r: 900, hit: false });
for (let i = 0; i < 26; i++) birds.push({ cx: (rng() - 0.5) * 16000, cz: (rng() - 0.5) * 16000, r: 500 + rng() * 900, ph: rng() * TAU, y: 380 + rng() * 420 });

// ---------- game state ----------
const S = {
  screen: "title", // title | play | atlas | hangar | end
  mode: MODES[0], routeIdx: 0, aircraftIdx: 0, camera: "chase", dusk: false,
  rings: buildRings(), stitch: 0, pending: 0, score: 0, phase: "thread",
  x: 0, z: -5200, y: 460, heading: 0, speed: 132, throttle: 0.62, bank: 0, pitchVis: 0,
  fuel: 100, timeLeft: 180, elapsed: 0, shake: 0, prop: 0, trail: [], popups: [],
  message: "", messageT: 0, won: false, endTitle: "", muted: false, paused: false,
  nearMisses: 0, bestLoop: 0, visited: new Set(), clickZones: [], t: 0,
};
function activeRing() { return S.rings.find(r => r.route === S.routeIdx && !r.threaded) || null; }
function loopMultiplier() { return 1 + S.stitch * 0.5 + (S.mode.id === "storm" ? 1 : 0); }
function say(msg, secs = 3) { S.message = msg; S.messageT = secs; statusEl.textContent = msg; }
function popup(text, colour = "#ffe45e") { S.popups.push({ text, colour, t: 0 }); }

function resetRun(modeIdx = 0, routeIdx = 0) {
  S.mode = MODES[modeIdx]; S.routeIdx = routeIdx;
  S.rings = buildRings(); S.stitch = 0; S.pending = 0; S.phase = "thread";
  S.x = 0; S.z = -5200; S.y = 460; S.heading = 0; S.speed = 132; S.throttle = 0.62;
  S.bank = 0; S.fuel = 100; S.timeLeft = S.mode.time; S.elapsed = 0;
  S.trail = []; S.popups = []; S.won = false; S.paused = false; S.nearMisses = 0;
  stormCells.forEach(c => { c.hit = false; });
  S.screen = "play";
  say(`${ROUTES[routeIdx].name}: thread 6 rings, then land home to close the loop!`, 4);
}

// ---------- audio (synthesised, no files) ----------
let AC = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (AC || S.muted) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineGain = AC.createGain();
    engineOsc.type = "sawtooth"; engineOsc.frequency.value = 62; engineGain.gain.value = 0.0;
    const filter = AC.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(AC.destination); engineOsc.start();
  } catch { AC = null; }
}
function tone(freq, dur = 0.16, type = "sine", vol = 0.12, when = 0) {
  if (!AC || S.muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function stitchChime(n) { [523, 587, 659, 784, 880, 1047].slice(0, Math.min(n, 6)).forEach((f, i) => tone(f, 0.22, "triangle", 0.13, i * 0.07)); }
function bankFanfare() { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.34, "triangle", 0.14, i * 0.11)); }

// ---------- input ----------
const keys = new Set(); let mouseX = 0.5, mouseY = 0.5, mouseDown = false;
window.addEventListener("keydown", (e) => {
  ensureAudio(); keys.add(e.code);
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (S.screen === "title") {
    if (e.code === "Digit1") resetRun(0, S.routeIdx);
    if (e.code === "Digit2") resetRun(1, S.routeIdx);
    if (e.code === "Digit3") resetRun(2, S.routeIdx);
    if (e.code === "Enter") resetRun(0, S.routeIdx);
    if (e.code === "KeyH") S.screen = "hangar";
    if (e.code === "KeyA") S.screen = "atlas";
    if (e.code === "ArrowRight") S.routeIdx = (S.routeIdx + 1) % ROUTES.length;
    if (e.code === "ArrowLeft") S.routeIdx = (S.routeIdx + ROUTES.length - 1) % ROUTES.length;
  } else if (S.screen === "hangar" || S.screen === "atlas") {
    if (e.code === "Escape" || e.code === "Enter") S.screen = "title";
    if (S.screen === "hangar" && e.code === "ArrowRight") S.aircraftIdx = (S.aircraftIdx + 1) % AIRCRAFT.length;
    if (S.screen === "hangar" && e.code === "ArrowLeft") S.aircraftIdx = (S.aircraftIdx + AIRCRAFT.length - 1) % AIRCRAFT.length;
  } else if (S.screen === "end") {
    if (e.code === "Enter" || e.code === "KeyR") resetRun(MODES.indexOf(S.mode), (S.routeIdx + 1) % ROUTES.length);
    if (e.code === "Escape") S.screen = "title";
  } else if (S.screen === "play") {
    if (e.code === "KeyC") { S.camera = S.camera === "chase" ? "cockpit" : "chase"; say(S.camera === "cockpit" ? "Cockpit view" : "Chase view", 1.4); }
    if (e.code === "KeyP" || e.code === "Escape") S.paused = !S.paused;
    if (e.code === "KeyR") resetRun(MODES.indexOf(S.mode), S.routeIdx);
    if (e.code === "KeyM") { S.muted = !S.muted; if (engineGain) engineGain.gain.value = 0; }
    if (e.code === "KeyT") { S.dusk = !S.dusk; say(S.dusk ? "Dusk patrol" : "Morning patrol", 1.4); }
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("pointermove", (e) => { mouseX = e.clientX / W; mouseY = e.clientY / H; });
canvas.addEventListener("pointerdown", (e) => {
  ensureAudio(); mouseDown = true;
  const zone = S.clickZones.find(z => e.clientX >= z.x && e.clientX <= z.x + z.w && e.clientY >= z.y && e.clientY <= z.y + z.h);
  if (zone) zone.fn();
});
window.addEventListener("pointerup", () => { mouseDown = false; });

// ---------- physics ----------
function update(dt) {
  S.t += dt;
  if (S.messageT > 0) S.messageT -= dt;
  S.popups = S.popups.filter(p => (p.t += dt) < 2.2);
  if (S.screen !== "play" || S.paused) { if (engineGain) engineGain.gain.value *= 0.9; return; }
  const ac = AIRCRAFT[S.aircraftIdx];
  let turn = 0, climb = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) turn -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) turn += 1;
  if (keys.has("ArrowUp")) climb += 1;
  if (keys.has("ArrowDown")) climb -= 1;
  if (mouseDown) { turn += clamp((mouseX - 0.5) * 2.4, -1, 1); climb += clamp((0.5 - mouseY) * 2.0, -1, 1); }
  if (keys.has("KeyW")) S.throttle = clamp(S.throttle + dt * 0.55, 0.08, 1);
  if (keys.has("KeyS")) S.throttle = clamp(S.throttle - dt * 0.55, 0.08, 1);
  const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1.28 : 1;
  const targetSpeed = (58 + S.throttle * 150) * (ac.speed / 72) * boost;
  S.speed = lerp(S.speed, targetSpeed, Math.min(1, dt * 0.8));
  S.heading = angNorm(S.heading + turn * (0.55 + ac.turn / 130) * dt * clamp(S.speed / 130, 0.55, 1.25));
  S.bank = lerp(S.bank, turn * 0.72, Math.min(1, dt * 5));
  const stall = S.speed < 78 ? (78 - S.speed) * 1.5 : 0;
  S.y = clamp(S.y + (climb * (120 + ac.climb * 1.7) - stall - (S.throttle < 0.2 ? 26 : 0)) * dt, 18, 2400);
  S.pitchVis = lerp(S.pitchVis, climb * 0.16 - stall / 500, Math.min(1, dt * 4));
  const v = S.speed * 2.25; // world metres per second
  S.x += Math.sin(S.heading) * v * dt + (S.mode.wind ? S.mode.wind * dt : 0);
  S.z += Math.cos(S.heading) * v * dt;
  S.x = clamp(S.x, -15000, 15000); S.z = clamp(S.z, -15000, 15000);
  S.prop += dt * (14 + S.throttle * 46);
  S.elapsed += dt; S.fuel = Math.max(0, S.fuel - dt * (0.14 + S.throttle * 0.3));
  if (S.mode.time > 0) S.timeLeft -= dt;
  S.shake = Math.max(0, S.shake - dt * 2.4);
  // golden trail: the stitch wake behind the plane
  S.trail.push({ x: S.x, z: S.z, y: S.y });
  if (S.trail.length > 130) S.trail.shift();
  // landmarks visited
  LANDMARKS.forEach((lm, i) => { if (Math.hypot(S.x - lm.x, S.z - lm.z) < lm.r) S.visited.add(i); });
  // ring threading
  const ring = activeRing();
  if (ring && S.phase === "thread") {
    const d = Math.hypot(S.x - ring.x, S.z - ring.z, (S.y - ring.y) * 1.6);
    if (d < 235) {
      ring.threaded = true; S.stitch += 1;
      const gain = 100 + 50 * S.stitch; S.pending += gain;
      popup(`STITCH ${S.stitch}  +${gain}  LOOP ×${loopMultiplier().toFixed(1)}`);
      stitchChime(S.stitch);
      if (S.stitch >= 6) { S.phase = "land"; say("Loop sewn! Fly home and LAND on the runway to bank it.", 5); }
      else say(`Ring threaded — ${6 - S.stitch} to go. Follow the golden thread.`, 2.4);
    }
  }
  // storm cells
  if (S.mode.storm) for (const c of stormCells) {
    if (!c.hit && Math.hypot(S.x - c.x, S.z - c.z) < c.r && Math.abs(S.y - c.y) < 420) {
      c.hit = true; S.shake = 1; S.speed *= 0.82; popup("STORM CELL — hold her steady!", "#9fd8e8"); tone(110, 0.4, "sawtooth", 0.1);
    }
  }
  // birds near miss
  for (const b of birds) {
    const bx = b.cx + Math.cos(S.t * 0.11 + b.ph) * b.r, bz = b.cz + Math.sin(S.t * 0.11 + b.ph) * b.r;
    if (Math.hypot(S.x - bx, S.z - bz) < 130 && Math.abs(S.y - b.y) < 90 && !b.counted) {
      b.counted = true; S.nearMisses += 1; S.pending += 25; popup("BIRD NEAR MISS  +25", "#b7e4c7"); tone(1180, 0.12, "sine", 0.08);
    }
  }
  // landing / ground / clock
  const homeDist = Math.hypot(S.x, S.z);
  if (S.y <= 55 && homeDist < 1750 || S.y <= 30) {
    if (homeDist < 1750 && Math.abs(S.x) < 560 && S.speed < 190) {
      if (S.phase === "land" || S.mode.id === "free") bankLoop();
      else { S.y = 60; say("Too soon — thread all 6 rings before you land the loop!", 3); }
    } else if (homeDist < 1500) { S.y = 60; say("Line up on the runway strip and slow below 175 kt.", 3); }
    else endRun(false, "DITCHED IN THE ARCHIPELAGO");
  }
  if (S.mode.time > 0 && S.timeLeft <= 0) endRun(false, "OUT OF TIME — THE THREAD UNRAVELS");
  if (S.fuel <= 0) endRun(false, "OUT OF FUEL");
  if (engineOsc && !S.muted) {
    engineOsc.frequency.value = 48 + S.throttle * 74;
    engineGain.gain.value = 0.018 + S.throttle * 0.03;
  }
}
function bankLoop() {
  const mult = loopMultiplier();
  const banked = Math.round(S.pending * mult) + (S.mode.time ? Math.max(0, Math.round(S.timeLeft)) * 2 : 0);
  S.score += banked; S.bestLoop = Math.max(S.bestLoop, banked); S.won = true;
  S.endTitle = "LOOP CLOSED — ROUTE BANKED!";
  S.banked = banked; S.bankMult = mult; S.screen = "end"; bankFanfare();
  statusEl.textContent = `Loop closed. Banked ${banked} points at x${mult.toFixed(1)}.`;
}
function endRun(won, title) {
  if (S.screen === "end") return;
  S.won = won; S.endTitle = title; S.banked = 0; S.bankMult = loopMultiplier(); S.screen = "end";
  tone(196, 0.5, "triangle", 0.12); tone(147, 0.7, "triangle", 0.12, 0.22);
}

// ---------- projection ----------
const CAM_BACK = 720, CAM_UP = 210;
function project(x, z, y = 0) {
  const dx = x - S.x, dz = z - S.z;
  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  const rx = fz, rz = -fx;
  const fwd = dx * fx + dz * fz + CAM_BACK;
  const right = dx * rx + dz * rz;
  const focal = H * 1.12;
  const horizon = H * 0.44 + S.pitchVis * H * 0.5 + S.bank * 26;
  return { x: W / 2 + (right / Math.max(fwd, 1)) * focal, y: horizon - ((y - S.y + CAM_UP) / Math.max(fwd, 1)) * focal, fwd, scale: focal / Math.max(fwd, 1) };
}
function poly(points, fill, stroke) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function pill(x, y, w, h, r = 12) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(7,24,42,0.62)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,228,94,0.35)"; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(str, x, y, size, colour = "#ffffff", align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(4,18,32,0.55)"; ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = colour; ctx.fillText(str, x, y);
}

// ---------- world rendering ----------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (S.dusk) { g.addColorStop(0, "#2b2a5e"); g.addColorStop(0.42, "#b8547a"); g.addColorStop(0.62, "#f2a65a"); g.addColorStop(1, "#1d4e5f"); }
  else { g.addColorStop(0, "#2e7fc2"); g.addColorStop(0.4, "#7ec8e8"); g.addColorStop(0.6, "#cdeffb"); g.addColorStop(1, "#1a6f8e"); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with halo, placed by heading so it swings as you turn
  const sunAz = angNorm(0.7 - S.heading);
  const sx = W / 2 + Math.sin(sunAz) * W * 0.85, sy = H * (S.dusk ? 0.4 : 0.16);
  if (Math.cos(sunAz) > -0.2) {
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
    halo.addColorStop(0, S.dusk ? "rgba(255,190,90,0.95)" : "rgba(255,246,190,0.95)");
    halo.addColorStop(0.25, "rgba(255,214,110,0.45)"); halo.addColorStop(1, "rgba(255,214,110,0)");
    ctx.fillStyle = halo; ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.beginPath(); ctx.arc(sx, sy, S.dusk ? 44 : 34, 0, TAU);
    ctx.fillStyle = S.dusk ? "#ffb35c" : "#fff3b0"; ctx.fill();
  }
  // distant mountain silhouettes on the horizon
  ctx.beginPath();
  const horizon = H * 0.44 + S.pitchVis * H * 0.5;
  ctx.moveTo(0, horizon + 6);
  for (let i = 0; i <= 24; i++) {
    const px = (i / 24) * W;
    const peak = Math.abs(Math.sin(i * 2.7 + S.heading * 3)) * H * 0.075 + Math.sin(i * 5.1) * 8;
    ctx.lineTo(px, horizon + 4 - peak);
  }
  ctx.lineTo(W, horizon + 8); ctx.closePath();
  ctx.fillStyle = S.dusk ? "rgba(62,48,96,0.55)" : "rgba(74,124,158,0.5)"; ctx.fill();
}
function drawSea() {
  const horizon = H * 0.44 + S.pitchVis * H * 0.5;
  const g = ctx.createLinearGradient(0, horizon, 0, H);
  if (S.dusk) { g.addColorStop(0, "#7a5a7e"); g.addColorStop(0.25, "#2c5f73"); g.addColorStop(1, "#123c4e"); }
  else { g.addColorStop(0, "#8fd4e8"); g.addColorStop(0.22, "#2a9db8"); g.addColorStop(1, "#0d5f7d"); }
  ctx.fillStyle = g; ctx.fillRect(0, horizon, W, H - horizon);
  // sun glitter + wave dashes on a world grid
  ctx.lineWidth = 2;
  for (let gx = -6; gx <= 6; gx++) for (let gz = 0; gz < 9; gz++) {
    const wx = Math.round(S.x / 900) * 900 + gx * 900 + Math.sin(gx * 7 + gz * 3) * 160;
    const wz = Math.round(S.z / 900) * 900 + gz * 900;
    const p = project(wx, wz, 0);
    if (p.fwd < 200 || p.y < horizon || p.y > H + 30) continue;
    const wdt = clamp(p.scale * 130, 4, 90);
    ctx.strokeStyle = `rgba(255,255,255,${clamp(0.34 - p.fwd / 30000, 0.05, 0.3)})`;
    ctx.beginPath(); ctx.moveTo(p.x - wdt / 2, p.y); ctx.lineTo(p.x + wdt / 2, p.y); ctx.stroke();
  }
}
function islandPoints(lm, li, lift = 0) {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU, r = lm.r * islandShape[li][i];
    pts.push(project(lm.x + Math.cos(a) * r, lm.z + Math.sin(a) * r, lift));
  }
  return pts;
}
function drawLandmarks() {
  const order = LANDMARKS.map((lm, i) => ({ lm, i, d: Math.hypot(S.x - lm.x, S.z - lm.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { lm, i, d } of order) {
    if (d > 26000) continue;
    const c = project(lm.x, lm.z, 0);
    if (c.fwd < -lm.r) continue;
    // sandy rim, then grass body, then a soft inner shade
    poly(islandPoints(lm, i), S.dusk ? "#c9a06b" : "#eed9a3");
    const inner = islandPoints({ ...lm, r: lm.r * 0.88 }, i, 14);
    poly(inner, lm.hue);
    const core = islandPoints({ ...lm, r: lm.r * 0.55 }, i, 30);
    poly(core, "rgba(255,255,255,0.10)");
    if (lm.kind === "volcano" || lm.kind === "snow") drawPeak(lm);
    if (lm.kind === "lagoon") {
      const lag = islandPoints({ ...lm, r: lm.r * 0.52 }, i, 22);
      poly(lag, S.dusk ? "#3f8ea6" : "#a5ecf5");
    }
  }
  // fields and terraces
  for (const f of fields) {
    const c = project(f.x, f.z, 18); if (c.fwd < 150 || c.fwd > 20000) continue;
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => {
      const lx = a * f.w, lz = b * f.d;
      return project(f.x + lx * Math.cos(f.rot) - lz * Math.sin(f.rot), f.z + lx * Math.sin(f.rot) + lz * Math.cos(f.rot), 18);
    });
    poly(corners, f.terraces
      ? ["#95d5b2", "#74c69d", "#52b788", "#40916c"][Math.floor(f.tone * 4)]
      : ["#d9ed92", "#b5e48c", "#99d98c", "#e9c46a"][Math.floor(f.tone * 4)]);
  }
  drawRunway();
  // buildings, trees, lighthouses far-to-near
  const objs = [];
  for (const b of buildings) objs.push({ ...b, kind: "building", d: Math.hypot(S.x - b.x, S.z - b.z) });
  for (const t of trees) objs.push({ ...t, kind: "tree", d: Math.hypot(S.x - t.x, S.z - t.z) });
  objs.sort((a, b) => b.d - a.d);
  for (const o of objs) {
    if (o.d > 17000) continue;
    const base = project(o.x, o.z, 16);
    if (base.fwd < 160 || base.x < -160 || base.x > W + 160) continue;
    if (o.kind === "tree") {
      const s = clamp(o.s * base.scale, 1.5, 46);
      ctx.fillStyle = o.tone > 0.5 ? "#1b5e3b" : "#2d7a4f";
      ctx.beginPath(); ctx.moveTo(base.x, base.y - s * 1.7); ctx.lineTo(base.x - s * 0.55, base.y); ctx.lineTo(base.x + s * 0.55, base.y); ctx.closePath(); ctx.fill();
    } else {
      const wdt = clamp(o.w * base.scale, 2, 120), hgt = clamp(o.h * base.scale, 3, 260);
      ctx.fillStyle = ["#f4e9d8", "#e8d5b5", "#d9c7a7", "#f2d8c9"][Math.floor(o.tone * 4)];
      ctx.fillRect(base.x - wdt / 2, base.y - hgt, wdt, hgt);
      ctx.fillStyle = ["#b8543f", "#8c5a3c", "#6b7f9e", "#a63d40"][Math.floor(o.tone * 4)];
      ctx.beginPath(); ctx.moveTo(base.x - wdt * 0.58, base.y - hgt); ctx.lineTo(base.x, base.y - hgt - wdt * 0.34); ctx.lineTo(base.x + wdt * 0.58, base.y - hgt); ctx.closePath(); ctx.fill();
      if (wdt > 14) { // lit windows
        ctx.fillStyle = S.dusk ? "rgba(255,214,110,0.95)" : "rgba(70,110,150,0.8)";
        for (let wy = 0; wy < 3; wy++) for (let wx = 0; wx < 2; wx++)
          ctx.fillRect(base.x - wdt * 0.3 + wx * wdt * 0.36, base.y - hgt * (0.78 - wy * 0.24), Math.max(2, wdt * 0.16), Math.max(2, hgt * 0.1));
      }
    }
  }
  drawLighthouse(4600, 5200, "Lantern Point");
  drawLighthouse(980, -1150, "Home Field");
  // landmark name labels when close enough to read
  for (const lm of LANDMARKS) {
    const d = Math.hypot(S.x - lm.x, S.z - lm.z);
    if (d > 9500 || d < 400) continue;
    const p = project(lm.x, lm.z, 260);
    if (p.fwd < 300 || p.x < 60 || p.x > W - 60) continue;
    text(lm.name.toUpperCase(), p.x, p.y, clamp(19 - d / 900, 11, 17), "rgba(255,255,255,0.92)", "center", 800);
  }
}
function drawPeak(lm) {
  const peakH = lm.kind === "volcano" ? 1250 : 1050;
  const peak = project(lm.x, lm.z, peakH);
  const left = project(lm.x - lm.r * 0.72, lm.z, 10), right = project(lm.x + lm.r * 0.72, lm.z, 10);
  if (peak.fwd < 200) return;
  poly([left, peak, right], lm.kind === "volcano" ? "#7a5c48" : "#8fa3b8");
  const snowL = project(lm.x - lm.r * 0.24, lm.z, peakH * 0.72), snowR = project(lm.x + lm.r * 0.24, lm.z, peakH * 0.72);
  poly([snowL, peak, snowR], lm.kind === "volcano" ? "#4a3630" : "#ffffff");
  if (lm.kind === "volcano") {
    ctx.strokeStyle = "#ff7b33"; ctx.lineWidth = Math.max(2, peak.scale * 26); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(peak.x, peak.y + 4);
    ctx.quadraticCurveTo(peak.x + peak.scale * 180, peak.y + peak.scale * 520, peak.x + peak.scale * 90, peak.y + peak.scale * 980);
    ctx.stroke();
    for (let i = 0; i < 5; i++) { // smoke puffs
      const puff = project(lm.x + i * 130, lm.z - i * 60, peakH + 130 + i * 150);
      ctx.beginPath(); ctx.arc(puff.x, puff.y, clamp(puff.scale * (90 + i * 46), 3, 70), 0, TAU);
      ctx.fillStyle = "rgba(240,240,245,0.5)"; ctx.fill();
    }
  }
}
function drawLighthouse(x, z, _name) {
  const base = project(x, z, 10); if (base.fwd < 200 || base.fwd > 20000) return;
  const top = project(x, z, 330);
  const wdt = clamp(base.scale * 54, 2, 30);
  for (let i = 0; i < 4; i++) {
    const y0 = lerp(base.y, top.y, i / 4), y1 = lerp(base.y, top.y, (i + 1) / 4);
    ctx.fillStyle = i % 2 ? "#e8442e" : "#ffffff";
    ctx.fillRect(base.x - wdt / 2 + i * wdt * 0.05, y1, wdt - i * wdt * 0.1, y0 - y1);
  }
  ctx.beginPath(); ctx.arc(top.x, top.y - 4, Math.max(3, wdt * 0.42), 0, TAU);
  ctx.fillStyle = "#ffe45e"; ctx.fill();
  const beamA = S.t * 0.7;
  ctx.beginPath(); ctx.moveTo(top.x, top.y - 4);
  ctx.lineTo(top.x + Math.cos(beamA) * base.scale * 900, top.y - 4 + Math.sin(beamA) * base.scale * 160);
  ctx.lineTo(top.x + Math.cos(beamA) * base.scale * 900, top.y + base.scale * 220);
  ctx.closePath(); ctx.fillStyle = "rgba(255,228,94,0.16)"; ctx.fill();
}
function drawRunway() {
  const c = project(0, 0, 20); if (c.fwd < -1800) return;
  const quad = [project(-105, -1450, 20), project(105, -1450, 20), project(105, 1450, 20), project(-105, 1450, 20)];
  poly(quad, "#3c4654", "rgba(255,255,255,0.7)");
  // centreline dashes + threshold stripes + edge lights
  for (let i = 0; i < 12; i++) {
    const z0 = -1320 + i * 230;
    poly([project(-9, z0, 22), project(9, z0, 22), project(9, z0 + 120, 22), project(-9, z0 + 120, 22)], "#ffffff");
  }
  for (const endZ of [-1380, 1380]) for (let i = -3; i <= 3; i++)
    poly([project(i * 26 - 8, endZ, 22), project(i * 26 + 8, endZ, 22), project(i * 26 + 8, endZ + (endZ < 0 ? 150 : -150), 22), project(i * 26 - 8, endZ + (endZ < 0 ? 150 : -150), 22)], "#ffffff");
  for (let i = 0; i <= 10; i++) for (const side of [-125, 125]) {
    const p = project(side, -1450 + i * 290, 26);
    if (p.fwd < 120) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 13, 1.5, 6), 0, TAU);
    ctx.fillStyle = S.phase === "land" ? "#7CFC9A" : "#ffe45e"; ctx.fill();
  }
  // hangars + tower beside the strip
  for (let i = 0; i < 3; i++) {
    const hx = 420 + i * 330, hz = -700 + i * 620;
    const b = project(hx, hz, 20), t = project(hx, hz, 190);
    if (b.fwd < 200) continue;
    const wdt = clamp(b.scale * 300, 4, 170);
    ctx.fillStyle = ["#b8543f", "#2e6fb7", "#3d7a3a"][i];
    ctx.beginPath(); ctx.arc(b.x, b.y, wdt / 2, Math.PI, 0); ctx.lineTo(b.x + wdt / 2, b.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(10,20,34,0.75)";
    ctx.beginPath(); ctx.arc(b.x, b.y, wdt * 0.34, Math.PI, 0); ctx.closePath(); ctx.fill();
    void t;
  }
  if (S.phase === "land") { // home beacon pillar
    const base = project(0, 0, 20), top = project(0, 0, 1500);
    if (base.fwd > 100) {
      const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
      grad.addColorStop(0, "rgba(124,252,154,0)"); grad.addColorStop(1, "rgba(124,252,154,0.5)");
      ctx.fillStyle = grad;
      const wdt = clamp(base.scale * 240, 6, 120);
      ctx.fillRect(base.x - wdt / 2, top.y, wdt, base.y - top.y);
      text("▼ LAND HOME ▼", base.x, top.y - 18, 20, "#7CFC9A", "center", 900);
    }
  }
}

function drawStitchAndRings() {
  const route = ROUTES[S.routeIdx];
  // stitched segments between threaded rings of this route (golden seam in the sky)
  const threaded = S.rings.filter(r => r.route === S.routeIdx && r.threaded);
  ctx.lineCap = "round";
  const seam = [...threaded.map(r => project(r.x, r.z, r.y)), { x: W / 2, y: H * 0.6, fwd: 9999 }];
  if (threaded.length) {
    ctx.setLineDash([16, 12]); ctx.lineWidth = 5; ctx.strokeStyle = "rgba(255,196,0,0.9)";
    ctx.shadowColor = "#ffc400"; ctx.shadowBlur = 14;
    ctx.beginPath();
    seam.forEach((p, i) => { if (p.fwd > 60) i && seam[i - 1].fwd > 60 ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
    ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
  }
  // stitch wake: dashed golden ribbon trailing the plane
  if (S.trail.length > 4) {
    ctx.setLineDash([14, 10]); ctx.lineWidth = 4.5; ctx.strokeStyle = "rgba(255,214,64,0.85)";
    ctx.shadowColor = "#ffc400"; ctx.shadowBlur = 10;
    ctx.beginPath(); let started = false;
    for (let i = 0; i < S.trail.length; i += 3) {
      const p = project(S.trail[i].x, S.trail[i].z, S.trail[i].y);
      if (p.fwd < 90 || p.y > H + 60) { started = false; continue; }
      started ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); started = true;
    }
    ctx.lineTo(W / 2, H * 0.62); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
  }
  // the needle thread: plane -> next ring
  const ring = activeRing();
  if (ring && S.phase === "thread") {
    const p = project(ring.x, ring.z, ring.y);
    if (p.fwd > 80) {
      ctx.setLineDash([7, 9]); ctx.lineWidth = 4.5; ctx.strokeStyle = "rgba(255,214,64,0.95)";
      ctx.beginPath(); ctx.moveTo(W / 2, H * 0.58); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // rings far-to-near; active ring huge and pulsing, other routes faint
  const sorted = [...S.rings].sort((a, b) =>
    Math.hypot(S.x - b.x, S.z - b.z) - Math.hypot(S.x - a.x, S.z - a.z));
  for (const r of sorted) {
    const p = project(r.x, r.z, r.y);
    if (p.fwd < 90 || p.fwd > 24000 || p.x < -300 || p.x > W + 300) continue;
    const isActive = ring === r, sameRoute = r.route === S.routeIdx;
    const radius = clamp(r.r * p.scale, 3, 330) * (isActive ? 1 + Math.sin(S.t * 4) * 0.045 : 1);
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, TAU);
    ctx.lineWidth = clamp(radius * 0.13, 2, 26);
    ctx.strokeStyle = r.threaded ? "rgba(124,252,154,0.95)"
      : isActive ? "#ffc400" : sameRoute ? "rgba(255,196,0,0.55)" : "rgba(255,255,255,0.28)";
    if (isActive) { ctx.shadowColor = "#ffc400"; ctx.shadowBlur = 26; }
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.86, 0, TAU);
    ctx.lineWidth = Math.max(1.5, radius * 0.035);
    ctx.strokeStyle = isActive ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.4)"; ctx.stroke();
    // stitch ticks around the hoop
    if (radius > 26) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + S.t * (isActive ? 0.35 : 0);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * radius * 0.93, p.y + Math.sin(a) * radius * 0.93);
      ctx.lineTo(p.x + Math.cos(a) * radius * 1.08, p.y + Math.sin(a) * radius * 1.08);
      ctx.lineWidth = Math.max(2, radius * 0.05);
      ctx.strokeStyle = r.threaded ? "#7CFC9A" : "#fff3b0"; ctx.stroke();
    }
    if ((isActive || sameRoute) && radius > 20) {
      const dist = Math.round(Math.hypot(S.x - r.x, S.z - r.z) / 100) / 10;
      text(isActive ? `RING ${r.step + 1}/6 · ${dist} km` : `${r.step + 1}`, p.x, Math.max(p.y - radius - 20, isActive ? 142 : 0),
        isActive ? 21 : 15, isActive ? "#ffe45e" : "rgba(255,255,255,0.85)", "center", 900);
    }
  }
  void route;
}
function drawCloudsAndBirds() {
  const sorted = [...clouds].sort((a, b) => Math.hypot(S.x - b.x, S.z - b.z) - Math.hypot(S.x - a.x, S.z - a.z));
  for (const c of sorted) {
    const p = project(c.x, c.z, c.y);
    if (p.fwd < 300 || p.fwd > 26000 || p.x < -400 || p.x > W + 400) continue;
    const s = clamp(c.s * p.scale, 4, 320);
    ctx.fillStyle = S.dusk ? "rgba(255,205,190,0.82)" : "rgba(255,255,255,0.88)";
    for (const [ox, oy, orr] of [[-0.55, 0.08, 0.42], [0, -0.14, 0.58], [0.55, 0.06, 0.46], [0.18, 0.14, 0.5]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s, orr * s, orr * s * 0.52, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = "rgba(120,160,200,0.35)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 0.22, s * 0.72, s * 0.2, 0, 0, TAU); ctx.fill();
  }
  if (S.mode.storm) for (const c of stormCells) {
    const p = project(c.x, c.z, c.y + 260);
    if (p.fwd < 300 || p.fwd > 20000) continue;
    const s = clamp(700 * p.scale, 8, 380);
    ctx.fillStyle = "rgba(52,58,84,0.88)";
    for (const [ox, oy, orr] of [[-0.5, 0.1, 0.5], [0, -0.18, 0.66], [0.52, 0.08, 0.52]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s, orr * s, orr * s * 0.55, 0, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = "rgba(160,210,255,0.55)"; ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const rx = p.x - s * 0.6 + i * s * 0.2;
      ctx.beginPath(); ctx.moveTo(rx, p.y + s * 0.3); ctx.lineTo(rx - 8, p.y + s * 0.85); ctx.stroke();
    }
    text("STORM", p.x, p.y - s * 0.62, 15, "#9fd8e8", "center", 900);
  }
  // birds: little flapping Vs
  ctx.strokeStyle = "rgba(20,34,52,0.85)"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  for (const b of birds) {
    const bx = b.cx + Math.cos(S.t * 0.11 + b.ph) * b.r, bz = b.cz + Math.sin(S.t * 0.11 + b.ph) * b.r;
    const p = project(bx, bz, b.y);
    if (p.fwd < 200 || p.fwd > 9000) continue;
    const s = clamp(p.scale * 26, 2, 20), flap = Math.sin(S.t * 9 + b.ph * 7) * s * 0.5;
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * s * 1.7, oy = Math.abs(k - 2) * s * 0.55;
      ctx.beginPath();
      ctx.moveTo(p.x + ox - s, p.y + oy - flap); ctx.lineTo(p.x + ox, p.y + oy); ctx.lineTo(p.x + ox + s, p.y + oy - flap);
      ctx.stroke();
    }
  }
}

// ---------- the aircraft (chase view, large and detailed) ----------
function drawPlaneChase() {
  const ac = AIRCRAFT[S.aircraftIdx];
  const cx = W / 2 + (S.shake ? (Math.random() - 0.5) * 14 * S.shake : 0);
  const cy = H * 0.63 + Math.sin(S.t * 2.1) * 4 + (S.shake ? (Math.random() - 0.5) * 10 * S.shake : 0);
  const u = Math.min(W, H) / 720; // unit
  // shadow on the ground far below
  const sh = project(S.x, S.z, 4);
  if (sh.fwd > 90 && sh.y < H + 80) {
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, 90 * u * clamp(600 / Math.max(S.y, 60), 0.25, 1.4), 20 * u, 0, 0, TAU);
    ctx.fillStyle = "rgba(6,30,44,0.34)"; ctx.fill();
  }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(S.bank * 0.85); ctx.scale(u, u);
  const wingspan = 470, wingY = 6;
  // main wing with taper, ailerons and livery stripes
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, wingY - 40, 0, wingY + 46);
    grad.addColorStop(0, ac.wing); grad.addColorStop(1, shade(ac.wing, -38));
    ctx.beginPath();
    ctx.moveTo(side * 34, wingY - 34);
    ctx.lineTo(side * wingspan / 2, wingY - 66);
    ctx.quadraticCurveTo(side * (wingspan / 2 + 16), wingY - 58, side * (wingspan / 2 + 8), wingY - 34);
    ctx.lineTo(side * 44, wingY + 40);
    ctx.quadraticCurveTo(side * 30, wingY + 48, side * 30, wingY + 30);
    ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = "rgba(10,24,40,0.45)"; ctx.lineWidth = 2.5; ctx.stroke();
    // stripe + roundel + aileron line
    ctx.beginPath();
    ctx.moveTo(side * 150, wingY - 46); ctx.lineTo(side * 196, wingY - 52); ctx.lineTo(side * 150, wingY + 22); ctx.lineTo(side * 112, wingY + 26);
    ctx.closePath(); ctx.fillStyle = ac.body; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 168, wingY - 12, 21, 0, TAU); ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 168, wingY - 12, 14, 0, TAU); ctx.fillStyle = ac.body; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 168, wingY - 12, 6.5, 0, TAU); ctx.fillStyle = "#ffe45e"; ctx.fill();
    ctx.beginPath(); ctx.moveTo(side * 92, wingY + 30); ctx.lineTo(side * (wingspan / 2 - 6), wingY - 30);
    ctx.strokeStyle = "rgba(10,24,40,0.35)"; ctx.lineWidth = 2; ctx.stroke();
    // wingtip light
    ctx.beginPath(); ctx.arc(side * (wingspan / 2 + 6), wingY - 46, 6, 0, TAU);
    ctx.fillStyle = side < 0 ? "#ff4444" : "#44ff88"; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
  }
  // fuselage: nose up-screen, tail toward viewer
  const bodyGrad = ctx.createLinearGradient(-46, 0, 46, 0);
  bodyGrad.addColorStop(0, shade(ac.body, -46)); bodyGrad.addColorStop(0.42, ac.body);
  bodyGrad.addColorStop(0.58, shade(ac.body, 34)); bodyGrad.addColorStop(1, shade(ac.body, -52));
  ctx.beginPath();
  ctx.moveTo(0, -168);
  ctx.quadraticCurveTo(30, -150, 38, -84);
  ctx.quadraticCurveTo(46, -10, 40, 74);
  ctx.quadraticCurveTo(34, 128, 16, 150);
  ctx.lineTo(-16, 150);
  ctx.quadraticCurveTo(-34, 128, -40, 74);
  ctx.quadraticCurveTo(-46, -10, -38, -84);
  ctx.quadraticCurveTo(-30, -150, 0, -168);
  ctx.closePath(); ctx.fillStyle = bodyGrad; ctx.fill();
  ctx.strokeStyle = "rgba(10,24,40,0.5)"; ctx.lineWidth = 2.5; ctx.stroke();
  // spine stripe
  ctx.beginPath(); ctx.moveTo(0, -166); ctx.quadraticCurveTo(7, -60, 6, 146); ctx.lineTo(-6, 146); ctx.quadraticCurveTo(-7, -60, 0, -166);
  ctx.closePath(); ctx.fillStyle = ac.wing; ctx.fill();
  // canopy with sky reflection
  const canGrad = ctx.createLinearGradient(-24, -108, 24, -40);
  canGrad.addColorStop(0, "#bdeaff"); canGrad.addColorStop(0.55, "#3a7ca8"); canGrad.addColorStop(1, "#173d5c");
  ctx.beginPath(); ctx.ellipse(0, -72, 24, 42, 0, 0, TAU); ctx.fillStyle = canGrad; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-8, -88, 8, 20, -0.35, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fill();
  // pilot helmet dot
  ctx.beginPath(); ctx.arc(0, -58, 10, 0, TAU); ctx.fillStyle = "#f6c453"; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -58, 10, Math.PI * 1.08, Math.PI * 1.92); ctx.fillStyle = "#173d5c"; ctx.fill();
  // tail fin + stabilisers
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12, 104); ctx.lineTo(side * 118, 138); ctx.quadraticCurveTo(side * 126, 150, side * 112, 154);
    ctx.lineTo(side * 14, 142); ctx.closePath();
    ctx.fillStyle = ac.wing; ctx.fill(); ctx.strokeStyle = "rgba(10,24,40,0.45)"; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-7, 84); ctx.quadraticCurveTo(0, 40, 9, 84); ctx.lineTo(11, 150); ctx.lineTo(-11, 150); ctx.closePath();
  ctx.fillStyle = ac.body; ctx.fill(); ctx.strokeStyle = "rgba(10,24,40,0.5)"; ctx.stroke();
  text("SKY", 0, 118, 13, "#ffffff", "center", 900);
  // exhaust shimmer + prop blur at the nose
  ctx.beginPath(); ctx.ellipse(0, -172, 66, 13, 0, 0, TAU);
  ctx.fillStyle = "rgba(230,242,250,0.4)"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -172, 66, 13, 0, 0, TAU);
  ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 2.5; ctx.stroke();
  const pa = S.prop;
  ctx.strokeStyle = "rgba(24,34,48,0.75)"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * 62, -172 + Math.sin(pa) * 11); ctx.lineTo(-Math.cos(pa) * 62, -172 - Math.sin(pa) * 11); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -172, 9, 0, TAU); ctx.fillStyle = "#22303f"; ctx.fill();
  ctx.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
// side-view mini aircraft for hangar cards
function drawPlaneSide(x, y, s, ac, flip = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * flip, s);
  // tail fin + tailplane
  ctx.beginPath(); ctx.moveTo(-44, -2); ctx.lineTo(-58, -27); ctx.quadraticCurveTo(-52, -30, -44, -26);
  ctx.lineTo(-32, -6); ctx.closePath(); ctx.fillStyle = ac.wing; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-46, 4); ctx.lineTo(-62, 13); ctx.lineTo(-48, 14); ctx.lineTo(-34, 7); ctx.closePath();
  ctx.fillStyle = ac.wing; ctx.fill();
  // fuselage, slim with a tapered tail and rounded nose
  const fg = ctx.createLinearGradient(0, -14, 0, 12);
  fg.addColorStop(0, shade(ac.body, 30)); fg.addColorStop(0.55, ac.body); fg.addColorStop(1, shade(ac.body, -42));
  ctx.beginPath();
  ctx.moveTo(-52, 1); ctx.quadraticCurveTo(-34, -9, 2, -11);
  ctx.quadraticCurveTo(38, -12, 54, -5); ctx.quadraticCurveTo(62, -1, 54, 4);
  ctx.quadraticCurveTo(34, 10, -2, 9); ctx.quadraticCurveTo(-38, 8, -52, 1);
  ctx.closePath(); ctx.fillStyle = fg; ctx.fill();
  ctx.strokeStyle = "rgba(10,24,40,0.4)"; ctx.lineWidth = 1.6; ctx.stroke();
  // cheatline stripe + roundel
  ctx.beginPath(); ctx.moveTo(-46, 3); ctx.quadraticCurveTo(0, 6, 50, 1); ctx.lineTo(50, 5);
  ctx.quadraticCurveTo(0, 10, -46, 7); ctx.closePath(); ctx.fillStyle = ac.wing; ctx.fill();
  ctx.beginPath(); ctx.arc(-24, -2, 6.4, 0, TAU); ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.beginPath(); ctx.arc(-24, -2, 4.2, 0, TAU); ctx.fillStyle = ac.body; ctx.fill();
  ctx.beginPath(); ctx.arc(-24, -2, 1.9, 0, TAU); ctx.fillStyle = "#ffe45e"; ctx.fill();
  // main wing sweeping down-forward
  ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(-20, 29); ctx.quadraticCurveTo(-14, 32, -6, 30);
  ctx.lineTo(20, 8); ctx.closePath(); ctx.fillStyle = ac.wing; ctx.fill();
  ctx.strokeStyle = "rgba(10,24,40,0.4)"; ctx.stroke();
  // canopy + pilot
  ctx.beginPath(); ctx.ellipse(17, -11, 14, 6.8, -0.1, 0, TAU); ctx.fillStyle = "#9fd8e8"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(15, -11, 3.6, 0, TAU); ctx.fillStyle = "#f6c453"; ctx.fill();
  // prop disc + spinner
  ctx.beginPath(); ctx.ellipse(60, -2, 3.2, 21, 0, 0, TAU); ctx.fillStyle = "rgba(220,238,248,0.45)"; ctx.fill();
  ctx.strokeStyle = "rgba(24,34,48,0.75)"; ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(60, -21); ctx.lineTo(60, 17); ctx.stroke();
  ctx.beginPath(); ctx.arc(57, -2, 4.2, 0, TAU); ctx.fillStyle = "#22303f"; ctx.fill();
  ctx.restore();
}


// The golden stitch wake: a dashed seam ribbon streaming from the tail,
// stitch ticks across it — the route being sewn, visible in every chase frame.
function drawStitchWake() {
  if (S.screen !== "play" && S.screen !== "end") return;
  const cx = W / 2, cy = H * 0.63 + 128 * Math.min(W, H) / 720;
  ctx.save(); ctx.lineCap = "round";
  for (const [width, colour, dash] of [[13, "rgba(255,170,0,0.28)", [22, 16]], [6, "rgba(255,214,64,0.95)", [22, 16]]]) {
    ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = colour;
    ctx.shadowColor = "#ffc400"; ctx.shadowBlur = width > 8 ? 16 : 8;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.bezierCurveTo(cx - S.bank * 220 - 60, cy + H * 0.13, cx - S.bank * 420 + 90, cy + H * 0.26, cx - S.bank * 560 - 40, H + 30);
    ctx.stroke();
  }
  ctx.setLineDash([]); ctx.shadowBlur = 0;
  // stitch ticks crossing the seam
  ctx.strokeStyle = "#fff3b0"; ctx.lineWidth = 3.4;
  for (let i = 1; i <= 6; i++) {
    const f = i / 7, x = cx - S.bank * 480 * f + Math.sin(f * 5.2) * 46 * f, y = cy + (H - cy) * f * 0.92;
    ctx.beginPath(); ctx.moveTo(x - 15, y - 7); ctx.lineTo(x + 15, y + 7); ctx.stroke();
  }
  ctx.restore();
}

// ---------- cockpit ----------
function gauge(x, y, r, label, value, frac, colour = "#7CFC9A") {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = "#101c2a"; ctx.fill();
  ctx.strokeStyle = "rgba(255,228,94,0.55)"; ctx.lineWidth = 2.5; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = i % 5 ? 1.6 : 3; ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.strokeStyle = colour; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.11, 0, TAU); ctx.fillStyle = "#e8eef4"; ctx.fill();
  text(label, x, y + r * 0.52, Math.max(11, r * 0.3), "#ffe45e", "center", 900);
  text(value, x, y - r * 0.48, Math.max(12, r * 0.36), "#ffffff", "center", 900);
}
function drawCockpit() {
  const ac = AIRCRAFT[S.aircraftIdx];
  // nose + prop blur
  ctx.beginPath();
  ctx.moveTo(W / 2 - 92, H); ctx.quadraticCurveTo(W / 2 - 40, H * 0.66, W / 2, H * 0.63);
  ctx.quadraticCurveTo(W / 2 + 40, H * 0.66, W / 2 + 92, H); ctx.closePath();
  const ng = ctx.createLinearGradient(W / 2 - 92, 0, W / 2 + 92, 0);
  ng.addColorStop(0, shade(ac.body, -50)); ng.addColorStop(0.5, ac.body); ng.addColorStop(1, shade(ac.body, -56));
  ctx.fillStyle = ng; ctx.fill();
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.665, 84, 13, 0, 0, TAU);
  ctx.fillStyle = "rgba(230,242,250,0.26)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = 3; ctx.stroke();
  // windshield pillars
  ctx.fillStyle = "#14202f";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * W * 0.5, H); ctx.lineTo(W / 2 + side * W * 0.4, H * 0.3);
    ctx.lineTo(W / 2 + side * W * 0.44, H * 0.27); ctx.lineTo(W / 2 + side * W * 0.5, H * 0.66);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(0, 0, W, 26);
  // dashboard
  const dashY = H * 0.78;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, dashY + 40);
  ctx.quadraticCurveTo(W / 2, dashY - 66, W, dashY + 40); ctx.lineTo(W, H); ctx.closePath();
  const dg = ctx.createLinearGradient(0, dashY - 60, 0, H);
  dg.addColorStop(0, "#2a3a4e"); dg.addColorStop(0.3, "#182636"); dg.addColorStop(1, "#0c1622");
  ctx.fillStyle = dg; ctx.fill();
  ctx.strokeStyle = "rgba(255,228,94,0.5)"; ctx.lineWidth = 3; ctx.stroke();
  const r = Math.min(W, H) * 0.082, gy = dashY + r * 0.88;
  gauge(W * 0.14, gy, r, "ALT ft", String(Math.round(S.y * 3.28)), S.y / 2400);
  gauge(W * 0.29, gy, r, "SPD kt", String(Math.round(S.speed)), S.speed / 260, "#9fd8e8");
  // artificial horizon centre
  const hx = W / 2, hy = gy, hr = r * 1.18;
  ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-S.bank * 0.85);
  ctx.fillStyle = "#3a8fc2"; ctx.fillRect(-hr * 1.4, -hr * 1.4 + S.pitchVis * 160, hr * 2.8, hr * 1.4);
  ctx.fillStyle = "#8a6a44"; ctx.fillRect(-hr * 1.4, S.pitchVis * 160, hr * 2.8, hr * 1.4);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(-hr * 1.4, S.pitchVis * 160 - 2, hr * 2.8, 4);
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.strokeStyle = "rgba(255,228,94,0.6)"; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = "#ffe45e"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(hx - hr * 0.62, hy); ctx.lineTo(hx - hr * 0.2, hy); ctx.lineTo(hx, hy + 10);
  ctx.lineTo(hx + hr * 0.2, hy); ctx.lineTo(hx + hr * 0.62, hy); ctx.stroke();
  text("HORIZON", hx, hy + hr * 0.42, 13, "#ffe45e", "center", 900);
  gauge(W * 0.71, gy, r, "HDG °", String(headingDeg(S.heading)).padStart(3, "0"), headingDeg(S.heading) / 360, "#ffb3c8");
  gauge(W * 0.86, gy, r, "STITCH", `${S.stitch}/6`, S.stitch / 6, "#ffc400");
  // yoke
  ctx.save(); ctx.translate(W / 2, H * 1.02); ctx.rotate(S.bank * 0.7);
  ctx.strokeStyle = "#0a141f"; ctx.lineWidth = 15; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(0, 0, 54, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -30); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -40, 15, 0, TAU); ctx.fillStyle = "#e8442e"; ctx.fill();
  text("SKY", 0, -40, 10, "#ffffff", "center", 900);
  ctx.restore();
  // warning lights row
  const lights = [["FUEL", S.fuel < 25], ["STALL", S.speed < 82], ["LOOP", S.phase === "land"], ["STORM", S.mode.id === "storm"]];
  lights.forEach(([label, on], i) => {
    const lx = W / 2 - 168 + i * 112, ly = dashY - 34;
    ctx.beginPath(); ctx.roundRect(lx - 46, ly - 15, 92, 30, 8);
    ctx.fillStyle = on ? "#c81d1d" : "rgba(16,28,42,0.9)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.stroke();
    text(label, lx, ly + 1, 14, on ? "#ffffff" : "rgba(255,255,255,0.55)", "center", 900);
  });
}

// ---------- HUD (transparent, edge-hugging) ----------
function drawHUD() {
  const deg = headingDeg(S.heading);
  // top-left: title + route
  pill(14, 12, 342, 64);
  text("SKYSTITCH", 30, 33, 25, "#ffe45e", "left", 900);
  text(`${ROUTES[S.routeIdx].name} · ${S.mode.name}`, 30, 60, 15.5, "#ffffff", "left", 700);
  // top-centre compass tape
  const cw = 380, cx0 = W / 2 - cw / 2;
  pill(cx0, 12, cw, 52);
  for (let hd = Math.floor((deg - 60) / 15) * 15; hd <= deg + 60; hd += 15) {
    const d = hd - deg, x = W / 2 + d * 2.55;
    const hdN = ((hd % 360) + 360) % 360;
    ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillRect(x - 1, 20, 2, hdN % 45 === 0 ? 16 : 9);
    if (hdN % 45 === 0) text(compassName(hdN), x, 50, 15, hdN === 0 ? "#ffe45e" : "#ffffff", "center", 900);
  }
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 12); ctx.lineTo(W / 2 + 8, 12); ctx.lineTo(W / 2, 24); ctx.closePath();
  ctx.fillStyle = "#ffc400"; ctx.fill();
  text(`${String(deg).padStart(3, "0")}°`, W / 2 - cw / 2 + 38, 38, 17, "#ffe45e", "center", 900);
  // top-right: clock + score
  pill(W - 252, 12, 238, 64);
  const clock = S.mode.time ? `${Math.max(0, Math.floor(S.timeLeft / 60))}:${String(Math.max(0, Math.floor(S.timeLeft % 60))).padStart(2, "0")}` : "FREE";
  text(`⏱ ${clock}`, W - 232, 33, 24, S.timeLeft < 30 && S.mode.time ? "#ff8fa3" : "#ffffff", "left", 900);
  text(`SCORE ${S.score} · PENDING ${S.pending}`, W - 232, 60, 15.5, "#ffe45e", "left", 800);
  // left edge ALT tape, right edge SPD tape
  if (S.camera !== "cockpit") {
    tape(14, H * 0.3, "ALT", Math.round(S.y * 3.28), "ft", S.y / 2400, "#7CFC9A");
    tape(W - 104, H * 0.3, "SPD", Math.round(S.speed), "kt", S.speed / 260, "#9fd8e8");
  }
  // bottom-left: stitch / loop / fuel
  if (S.camera !== "cockpit") { pill(14, H - 118, 330, 104);
  text(`🧵 STITCH ${S.stitch}/6   LOOP ×${loopMultiplier().toFixed(1)}`, 30, H - 94, 20, "#ffc400", "left", 900);
  for (let i = 0; i < 6; i++) {
    ctx.beginPath(); ctx.arc(44 + i * 42, H - 62, 14, 0, TAU);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = i < S.stitch ? "#7CFC9A" : i === S.stitch && S.phase === "thread" ? "#ffc400" : "rgba(255,255,255,0.4)";
    ctx.stroke();
    text(String(i + 1), 44 + i * 42, H - 61, 13, "#ffffff", "center", 900);
  }
  ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(30, H - 36, 290, 11);
  ctx.fillStyle = S.fuel < 25 ? "#ff5964" : "#7CFC9A"; ctx.fillRect(30, H - 36, 290 * S.fuel / 100, 11);
  text(`FUEL ${Math.round(S.fuel)}%`, 326, H - 30, 13, "#ffffff", "right", 800);
  // bottom-right minimap: the loop being sewn
  } else drawMinimap(W - 232, 92, 150);
  if (S.camera !== "cockpit") drawMinimap(W - 232, H - 232, 218);
  // centre reticle + next-ring pointer
  ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.46, 17, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 30, H * 0.46); ctx.lineTo(W / 2 - 20, H * 0.46);
  ctx.moveTo(W / 2 + 20, H * 0.46); ctx.lineTo(W / 2 + 30, H * 0.46); ctx.stroke();
  const target = S.phase === "land" ? { x: 0, z: 0, label: "HOME RUNWAY" }
    : activeRing() ? { ...activeRing(), label: `RING ${activeRing().step + 1}` } : null;
  if (target) {
    const bearing = Math.atan2(target.x - S.x, target.z - S.z);
    const rel = angNorm(bearing - S.heading);
    const dist = (Math.hypot(target.x - S.x, target.z - S.z) / 1000).toFixed(1);
    const ax = W / 2 + Math.sin(rel) * 120, ay = H * 0.46 - Math.cos(rel) * 74;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(rel);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12); ctx.closePath();
    ctx.fillStyle = S.phase === "land" ? "#7CFC9A" : "#ffc400"; ctx.fill(); ctx.restore();
    text(`${target.label} ${dist} km`, W / 2, H * 0.46 + 108, 16.5, "#ffe45e", "center", 900);
  }
  // message + popups + controls hint
  if (S.messageT > 0) {
    ctx.font = "800 20px system-ui, sans-serif";
    const mw = ctx.measureText(S.message).width + 44;
    pill(W / 2 - mw / 2, 78, mw, 42);
    text(S.message, W / 2, 100, 20, "#ffffff", "center", 800);
  }
  S.popups.forEach((p, i) => {
    const a = 1 - p.t / 2.2, y = H * 0.845 - p.t * 34 - i * 8;
    ctx.globalAlpha = Math.max(0, a);
    text(p.text, W / 2, y, 31, p.colour, "center", 900);
    ctx.globalAlpha = 1;
  });
  if (S.camera !== "cockpit") { pill(W / 2 - 320, H - 40, 640, 30);
    text("Arrows steer · W/S throttle · SHIFT boost · C cockpit · P pause",
      W / 2, H - 24, 14.5, "rgba(255,255,255,0.92)", "center", 700); }
  if (S.paused) {
    ctx.fillStyle = "rgba(6,18,32,0.55)"; ctx.fillRect(0, 0, W, H);
    text("PAUSED", W / 2, H / 2 - 30, 54, "#ffe45e", "center", 900);
    text("P to resume · R restart · ←→↑↓ fly · C cockpit", W / 2, H / 2 + 26, 20, "#ffffff", "center", 700);
  }
}
function tape(x, y, label, value, unit, frac, colour) {
  pill(x, y, 90, 190);
  text(label, x + 45, y + 24, 16, colour, "center", 900);
  text(String(value), x + 45, y + 56, 27, "#ffffff", "center", 900);
  text(unit, x + 45, y + 82, 14, "rgba(255,255,255,0.8)", "center", 700);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(x + 34, y + 100, 22, 72);
  const fh = clamp(frac, 0, 1) * 72;
  ctx.fillStyle = colour; ctx.fillRect(x + 34, y + 172 - fh, 22, fh);
}
function drawMinimap(x, y, size) {
  pill(x, y, size, size);
  const toMap = (wx, wz) => [x + size / 2 + wx / 30000 * size, y + size / 2 - wz / 30000 * size];
  for (const lm of LANDMARKS) {
    const [mx, my] = toMap(lm.x, lm.z);
    ctx.beginPath(); ctx.arc(mx, my, Math.max(3, lm.r / 30000 * size), 0, TAU);
    ctx.fillStyle = lm.hue; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  }
  // stitched seam on the map
  const routeRings = S.rings.filter(r => r.route === S.routeIdx);
  ctx.setLineDash([5, 4]); ctx.lineWidth = 2.6; ctx.strokeStyle = "#ffc400";
  ctx.beginPath();
  const [hx, hy] = toMap(0, 0); ctx.moveTo(hx, hy);
  for (const r of routeRings) { const [mx, my] = toMap(r.x, r.z); ctx.lineTo(mx, my); }
  ctx.lineTo(hx, hy); ctx.stroke(); ctx.setLineDash([]);
  for (const r of routeRings) {
    const [mx, my] = toMap(r.x, r.z);
    ctx.beginPath(); ctx.arc(mx, my, 5.5, 0, TAU);
    ctx.fillStyle = r.threaded ? "#7CFC9A" : "#ffc400"; ctx.fill();
    ctx.strokeStyle = "#0b2239"; ctx.lineWidth = 1.4; ctx.stroke();
  }
  const [px, py] = toMap(S.x, S.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(S.heading);
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.restore();
  text("ROUTE MAP", x + size / 2, y + size - 14, 13.5, "#ffe45e", "center", 900);
}

// ---------- full screens ----------
function drawWorld() {
  ctx.save();
  if (S.shake) ctx.translate((Math.random() - 0.5) * 12 * S.shake, (Math.random() - 0.5) * 9 * S.shake);
  drawSky(); drawSea(); drawLandmarks(); drawCloudsAndBirds(); drawStitchAndRings();
  ctx.restore();
  if (S.camera === "cockpit" && S.screen === "play") drawCockpit();
  else { drawStitchWake(); drawPlaneChase(); }
}
function drawTitle() {
  S.heading = Math.sin(S.t * 0.05) * 0.4; S.x = -900; S.z = -5600; S.y = 520;
  drawWorld();
  ctx.fillStyle = "rgba(6,20,38,0.34)"; ctx.fillRect(0, 0, W, H);
  text("SKYSTITCH", W / 2, H * 0.17, Math.min(104, W * 0.085), "#ffe45e", "center", 900);
  text("Thread the Rings · Close the Loop · Land the Route", W / 2, H * 0.17 + 66, 27, "#ffffff", "center", 800);
  text("Every ring you thread sews a golden stitch-line to the last — land home to bank the whole route.",
    W / 2, H * 0.17 + 104, 19, "#cdeffb", "center", 700);
  // breadth band
  const band = "36 SKY RINGS   ·   18 LANDMARKS   ·   12 AIRCRAFT   ·   24 MISSIONS   ·   6 ROUTES";
  ctx.font = "900 21px system-ui, sans-serif";
  const bw = ctx.measureText(band).width + 52;
  ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2, H * 0.42, bw, 48, 12);
  ctx.fillStyle = "rgba(7,24,42,0.92)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,228,94,0.35)"; ctx.lineWidth = 1.5; ctx.stroke();
  text(band, W / 2, H * 0.42 + 25, 21, "#7CFC9A", "center", 900);
  // mode cards (clickable)
  S.clickZones = [];
  MODES.forEach((m, i) => {
    const cw = Math.min(360, W * 0.3), ch = 128, x = W / 2 + (i - 1) * (cw + 22) - cw / 2, y = H * 0.53;
    ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 18);
    ctx.fillStyle = i === 0 ? "rgba(255,196,0,0.92)" : "rgba(10,32,54,0.78)"; ctx.fill();
    ctx.strokeStyle = "#ffe45e"; ctx.lineWidth = 2.5; ctx.stroke();
    text(`${i + 1} · ${m.name}`, x + cw / 2, y + 34, 25, i === 0 ? "#17304a" : "#ffe45e", "center", 900);
    wrapText(m.blurb, x + cw / 2, y + 72, cw - 36, 17, i === 0 ? "#17304a" : "#ffffff");
    S.clickZones.push({ x, y, w: cw, h: ch, fn: () => resetRun(i, S.routeIdx) });
  });
  text(`Route:  ← ${ROUTES[S.routeIdx].name} →   ·   H Hangar (12 aircraft)   ·   A Route Atlas   ·   ENTER fly`,
    W / 2, H * 0.53 + 172, 19.5, "#ffffff", "center", 800);
  text("Arrow keys steer + climb/dive · W/S throttle · SHIFT boost · mouse hold to steer · C cockpit · T dusk",
    W / 2, H - 34, 16.5, "rgba(255,255,255,0.92)", "center", 700);
}
function wrapText(str, cx, y, maxW, size, colour) {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  const words = str.split(" "); let line = "", lines = [];
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { lines.push(line); line = ""; }
    line += w + " ";
  }
  lines.push(line);
  lines.forEach((l, i) => text(l.trim(), cx, y + i * (size + 5), size, colour, "center", 700));
}
function drawAtlas() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0d4a6e"); g.addColorStop(1, "#082f4a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sea chart grid
  ctx.strokeStyle = "rgba(160,220,245,0.16)"; ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.moveTo(i * W / 13, 0); ctx.lineTo(i * W / 13, H); ctx.stroke(); }
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(0, i * H / 8); ctx.lineTo(W, i * H / 8); ctx.stroke(); }
  text("ROUTE ATLAS — THE STITCHED ARCHIPELAGO", W / 2, 42, 34, "#ffe45e", "center", 900);
  text("36 sky rings · 6 routes · 18 landmarks · every loop starts and lands at Home Field",
    W / 2, 78, 19, "#cdeffb", "center", 700);
  const mapX = 70, mapY = 108, mapW = W - 420, mapH = H - 150;
  const toMap = (wx, wz) => [mapX + (wx + 15000) / 30000 * mapW, mapY + (15000 - wz) / 30000 * mapH];
  ctx.beginPath(); ctx.roundRect(mapX, mapY, mapW, mapH, 20);
  ctx.fillStyle = "rgba(18,96,132,0.55)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,228,94,0.6)"; ctx.lineWidth = 2.5; ctx.stroke();
  // islands
  LANDMARKS.forEach((lm, li) => {
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, r = lm.r * islandShape[li][i];
      const [mx, my] = toMap(lm.x + Math.cos(a) * r, lm.z + Math.sin(a) * r);
      i ? ctx.lineTo(mx, my) : ctx.moveTo(mx, my);
    }
    ctx.closePath(); ctx.fillStyle = lm.hue; ctx.fill();
    ctx.strokeStyle = "#eed9a3"; ctx.lineWidth = 3; ctx.stroke();
    const [cx, cy] = toMap(lm.x, lm.z);
    if (lm.kind === "volcano" || lm.kind === "snow") text("▲", cx, cy - 4, 26, lm.kind === "volcano" ? "#ff7b33" : "#ffffff", "center", 900);
  });
  // six route seams
  ROUTES.forEach((route, ri) => {
    const rings = S.rings.filter(r => r.route === ri);
    ctx.setLineDash([7, 5]); ctx.lineWidth = ri === S.routeIdx ? 4 : 2.4;
    ctx.strokeStyle = route.colour; ctx.globalAlpha = ri === S.routeIdx ? 1 : 0.62;
    ctx.beginPath();
    const [hx, hy] = toMap(0, 0); ctx.moveTo(hx, hy);
    for (const r of rings) { const [mx, my] = toMap(r.x, r.z); ctx.lineTo(mx, my); }
    ctx.lineTo(hx, hy); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const r of rings) {
      const [mx, my] = toMap(r.x, r.z);
      ctx.beginPath(); ctx.arc(mx, my, ri === S.routeIdx ? 9 : 6.5, 0, TAU);
      ctx.fillStyle = "#ffc400"; ctx.fill(); ctx.strokeStyle = "#0b2239"; ctx.lineWidth = 2; ctx.stroke();
      if (ri === S.routeIdx) text(String(r.step + 1), mx, my + 0.5, 11, "#17304a", "center", 900);
    }
  });
  for (const lm of LANDMARKS) {
    const [cx, cy] = toMap(lm.x, lm.z);
    text(lm.name, cx, cy + lm.r / 30000 * mapH + 13, 14.5, "#ffffff", "center", 800);
  }
  const [hx, hy] = toMap(0, 0);
  text("★ HOME FIELD", hx + 62, hy - 20, 17, "#ffe45e", "left", 900);
  // legend panel
  const lx = W - 322;
  pill(lx, 108, 292, H - 150);
  text("6 ROUTES", lx + 24, 140, 23, "#ffe45e", "left", 900);
  ROUTES.forEach((route, ri) => {
    const y = 182 + ri * 44;
    ctx.fillStyle = route.colour; ctx.fillRect(lx + 24, y - 9, 34, 9);
    text(`${route.name}`, lx + 70, y - 3, 18.5, ri === S.routeIdx ? "#ffffff" : "rgba(255,255,255,0.78)", "left", 800);
    text("6 rings", lx + 70, y + 17, 14, "rgba(255,255,255,0.66)", "left", 700);
  });
  const ly = 182 + 6 * 44 + 16;
  text("HOW A LOOP PAYS", lx + 24, ly, 20, "#ffe45e", "left", 900);
  ["Thread ring 1 → +150 pending", "Each stitch pays more…", "6 stitches → LOOP ×4.0", "Land home to bank it all.", "Crash or clock = thread lost."].forEach((s, i) =>
    text(s, lx + 24, ly + 36 + i * 27, 16.5, "#ffffff", "left", 700));
  text("ESC / ENTER — back", lx + 24, H - 66, 16, "#9fd8e8", "left", 800);
}
function drawHangar() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#1c2f47"); g.addColorStop(0.72, "#2c4258"); g.addColorStop(1, "#141f2e");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // hangar ribs + floor
  ctx.strokeStyle = "rgba(160,200,230,0.18)"; ctx.lineWidth = 7;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath(); ctx.arc(W * 0.36, H * 1.04, 300 + i * 130, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,228,94,0.13)"; ctx.fillRect(0, H - 58, W, 4);
  text("THE HANGAR — 12 AIRCRAFT", 36, 42, 34, "#ffe45e", "left", 900);
  text("Pick your stitcher with the arrow keys · bars: speed / turn / climb · every livery flies differently", 36, 78, 18, "#cdeffb", "left", 700);
  S.clickZones = [];
  const gridW = W * 0.665, cardW = (gridW - 36 - 2 * 14) / 3, cardH = (H - 150 - 3 * 12) / 4;
  AIRCRAFT.forEach((ac, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 36 + col * (cardW + 14), y = 104 + row * (cardH + 12);
    const sel = i === S.aircraftIdx;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 14);
    ctx.fillStyle = sel ? "rgba(255,196,0,0.16)" : "rgba(10,26,44,0.72)"; ctx.fill();
    ctx.strokeStyle = sel ? "#ffc400" : "rgba(160,200,230,0.35)"; ctx.lineWidth = sel ? 3.5 : 1.6; ctx.stroke();
    drawPlaneSide(x + cardW * 0.5, y + cardH * 0.4, Math.min(cardW / 150, 1.9), ac);
    text(ac.name, x + 14, y + cardH - 42, 17.5, sel ? "#ffe45e" : "#ffffff", "left", 900);
    text(ac.role, x + 14, y + cardH - 19, 13.5, "rgba(255,255,255,0.75)", "left", 700);
    // stat pips: speed / turn / climb
    [ac.speed, ac.turn, ac.climb].forEach((v, k) => {
      const bx = x + cardW - 78, by = y + cardH - 48 + k * 15;
      ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.fillRect(bx, by, 62, 7);
      ctx.fillStyle = ["#9fd8e8", "#7CFC9A", "#ffb3c8"][k]; ctx.fillRect(bx, by, 62 * v / 100, 7);
    });
    if (sel) text("★ YOURS", x + cardW - 14, y + 20, 15, "#ffc400", "right", 900);
    S.clickZones.push({ x, y, w: cardW, h: cardH, fn: () => { S.aircraftIdx = i; tone(880, 0.1, "triangle", 0.08); } });
  });
  // mission ledger
  const lx = W * 0.695, lw = W - lx - 30;
  pill(lx, 104, lw, H - 150);
  text("MISSION LEDGER — 24", lx + 22, 136, 22, "#ffe45e", "left", 900);
  MISSIONS.forEach((m, i) => {
    const y = 172 + i * ((H - 230) / 24);
    const done = i < S.stitch + (S.won ? 6 : 0);
    text(`${String(i + 1).padStart(2, "0")}  ${m}`, lx + 22, y, 15.5, done ? "#7CFC9A" : "rgba(255,255,255,0.88)", "left", 700);
    text(done ? "✓" : "·", lx + lw - 26, y, 16, done ? "#7CFC9A" : "rgba(255,255,255,0.4)", "center", 900);
  });
  text("ESC / ENTER — back to the sky", 36, H - 28, 16.5, "#9fd8e8", "left", 800);
}
function drawEnd() {
  drawWorld();
  ctx.fillStyle = "rgba(6,20,38,0.52)"; ctx.fillRect(0, 0, W, H);
  const pw = Math.min(680, W * 0.86), px = W / 2 - pw / 2, py = H * 0.16, ph = H * 0.62;
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 24);
  ctx.fillStyle = "rgba(9,30,52,0.92)"; ctx.fill();
  ctx.strokeStyle = S.won ? "#7CFC9A" : "#ff8fa3"; ctx.lineWidth = 3.5; ctx.stroke();
  text(S.won ? "🧵 LOOP CLOSED!" : "✂ THREAD LOST", W / 2, py + 58, 42, S.won ? "#7CFC9A" : "#ff8fa3", "center", 900);
  text(S.endTitle, W / 2, py + 104, 20, "#ffffff", "center", 800);
  const rows = [
    ["Route", ROUTES[S.routeIdx].name],
    ["Rings threaded", `${S.stitch} / 6`],
    ["Loop multiplier", `×${(S.bankMult || loopMultiplier()).toFixed(1)}`],
    ["Banked this loop", S.won ? `${S.banked} pts` : "0 pts"],
    ["Bird near misses", String(S.nearMisses)],
    ["Landmarks visited", `${S.visited.size} / 18`],
    ["Total score", `${S.score} pts`],
  ];
  rows.forEach(([k, v], i) => {
    const y = py + 152 + i * 40;
    text(k, px + 56, y, 19, "rgba(255,255,255,0.8)", "left", 700);
    text(v, px + pw - 56, y, 21, "#ffe45e", "right", 900);
  });
  text("ENTER — next route · ESC — title", W / 2, py + ph - 34, 18, "#9fd8e8", "center", 800);
}

// ---------- shot scenes + bot invariants ----------
const params = new URLSearchParams(location.search);
function setupShot(name) {
  S.screen = "play"; S.paused = false;
  if (name === "atlas") { S.screen = "atlas"; S.routeIdx = 0; return; }
  if (name === "hangar") { S.screen = "hangar"; S.aircraftIdx = 0; return; }
  resetRun(name === "cockpit" ? 0 : 0, 0);
  if (name === "stitch") {
    // mid-seam: 3 rings threaded, golden wake behind, ring 4 big ahead over Lantern Point
    const ring = S.rings.find(r => r.route === 0 && r.step === 3);
    S.rings.filter(r => r.route === 0 && r.step < 3).forEach(r => { r.threaded = true; });
    S.stitch = 3; S.pending = 600; S.phase = "thread";
    S.x = ring.x + 980; S.z = ring.z - 260; S.y = ring.y + 24;
    S.heading = Math.atan2(ring.x - S.x, ring.z - S.z);
    S.speed = 148; S.throttle = 0.66; S.bank = -0.24; S.dusk = false; S.camera = "chase";
    S.timeLeft = 124; S.fuel = 78;
    S.trail = [];
    for (let i = 0; i < 60; i++) {
      const back = i * 42, sway = Math.sin(i * 0.22) * 190 * (i / 60);
      S.trail.unshift({ x: S.x - Math.sin(S.heading) * back + Math.cos(S.heading) * sway,
        z: S.z - Math.cos(S.heading) * back - Math.sin(S.heading) * sway, y: S.y - i * 2.2 });
    }
    popup("STITCH 3  +600  LOOP ×2.5");
    say("Thread the ring — sew the golden route home!", 99);
  }
  if (name === "cockpit") {
    const ring = S.rings.find(r => r.route === 0 && r.step === 4); // Mount Ember ring
    S.rings.filter(r => r.route === 0 && r.step < 4).forEach(r => { r.threaded = true; });
    S.stitch = 4; S.pending = 950; S.dusk = true; S.camera = "cockpit";
    S.x = ring.x - 1150; S.z = ring.z - 1250; S.y = ring.y + 46;
    S.heading = Math.atan2(ring.x - S.x, ring.z - S.z);
    S.speed = 156; S.throttle = 0.72; S.bank = 0.18; S.timeLeft = 96; S.fuel = 64;
    S.trail = [];
    popup("STITCH 4  LOOP ×3.0");
    say("Dusk over Mount Ember — instruments lit, ring ahead.", 99);
  }
}
function runBot() {
  const checks = [];
  const ok = (name, cond) => checks.push(`${cond ? "PASS" : "FAIL"} ${name}`);
  ok("36 rings", buildRings().length === 36);
  ok("18 landmarks", LANDMARKS.length === 18);
  ok("12 aircraft", AIRCRAFT.length === 12);
  ok("24 missions", MISSIONS.length === 24);
  ok("6 routes x 6", ROUTES.length === 6 && ROUTES.every(r => r.anchors.length === 6));
  resetRun(0, 0);
  // autopilot: steer at the active ring, then home; count stitches banked
  let steps = 0;
  while (S.screen === "play" && steps < 60 * 240) {
    const target = S.phase === "land" ? { x: 0, z: 0, y: Math.hypot(S.x, S.z) < 1300 ? 0 : 340 } : activeRing();
    if (!target) break;
    const desired = Math.atan2(target.x - S.x, target.z - S.z);
    const rel = angNorm(desired - S.heading);
    keys.clear();
    if (rel > 0.04) keys.add("ArrowRight"); else if (rel < -0.04) keys.add("ArrowLeft");
    if (S.y < target.y - 26) keys.add("ArrowUp"); else if (S.y > target.y + 26) keys.add("ArrowDown");
    if (S.phase === "land") { S.throttle = 0.3; if (Math.hypot(S.x, S.z) < 900) keys.add("ArrowDown"); }
    else S.throttle = 0.85;
    update(1 / 60); steps++;
    if (!Number.isFinite(S.x + S.z + S.y + S.speed)) break;
  }
  ok("autopilot finite state", Number.isFinite(S.x + S.z + S.y));
  ok(`autopilot stitches (${S.stitch}/6)`, S.stitch >= 4);
  ok(`autopilot outcome screen=${S.screen} won=${S.won}`, S.screen === "end");
  window.__skystitch = { checks, stitch: S.stitch, won: S.won, score: S.score, steps, end: S.endTitle, timeLeft: Math.round(S.timeLeft), fuel: Math.round(S.fuel), x: Math.round(S.x), z: Math.round(S.z), y: Math.round(S.y) };
  console.log("[skystitch bot]", checks.join(" | "));
  statusEl.textContent = checks.join("; ") + ` | end=${S.endTitle} t=${Math.round(S.timeLeft)} fuel=${Math.round(S.fuel)} pos=${Math.round(S.x)},${Math.round(S.z)},${Math.round(S.y)}`;
  S.screen = "title";
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (!params.has("shot")) update(dt);
  else { S.t += dt; S.prop += dt * 30; S.popups.forEach(p => { p.t = Math.min(p.t + dt * 0.25, 0.9); }); }
  S.clickZones = S.screen === "title" || S.screen === "hangar" ? S.clickZones : [];
  if (S.screen === "title") drawTitle();
  else if (S.screen === "atlas") drawAtlas();
  else if (S.screen === "hangar") drawHangar();
  else if (S.screen === "end") { drawEnd(); }
  else { drawWorld(); drawHUD(); }
  requestAnimationFrame(frame);
}
if (params.has("shot")) setupShot(params.get("shot"));
if (params.has("bot")) runBot();
requestAnimationFrame(frame);
