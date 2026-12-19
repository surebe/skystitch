// SKYSTITCH data: 12 aircraft, 18 landmarks, 24 missions, 6 routes x 6 rings = 36 sky rings.
// World units are metres. x = east, z = north, y = altitude. Home runway sits at the origin island.

export const AIRCRAFT = [
  { name: "Kestrel K-1",   role: "Mail runner",    body: "#e8442e", wing: "#f6c453", speed: 62, turn: 78, climb: 70 },
  { name: "Albatross A-9", role: "Ocean crosser",  body: "#f4f1e6", wing: "#2e6fb7", speed: 74, turn: 58, climb: 66 },
  { name: "Bantam B-2",    role: "Barnstormer",    body: "#f2a007", wing: "#7a2d12", speed: 55, turn: 95, climb: 74 },
  { name: "Condor C-7",    role: "High glider",    body: "#33415c", wing: "#e0e6f2", speed: 68, turn: 64, climb: 92 },
  { name: "Darter D-4",    role: "Ring racer",     body: "#0fa3a3", wing: "#083b4c", speed: 96, turn: 88, climb: 60 },
  { name: "Egret E-3",     role: "Lagoon hopper",  body: "#fdfdfd", wing: "#e88bb0", speed: 58, turn: 82, climb: 78 },
  { name: "Falcon F-11",   role: "Storm courier",  body: "#5b2a86", wing: "#f6c453", speed: 90, turn: 84, climb: 82 },
  { name: "Gull G-6",      role: "Harbour taxi",   body: "#9fd8e8", wing: "#ffffff", speed: 52, turn: 76, climb: 64 },
  { name: "Harrier H-8",   role: "Cliff jumper",   body: "#3d7a3a", wing: "#d9c27a", speed: 72, turn: 90, climb: 88 },
  { name: "Ibis I-5",      role: "River scout",    body: "#e86a92", wing: "#3a2e5c", speed: 64, turn: 80, climb: 72 },
  { name: "Jackdaw J-2",   role: "Night post",     body: "#1d2333", wing: "#f2a007", speed: 78, turn: 70, climb: 68 },
  { name: "Kite K-12",     role: "Loop legend",   body: "#c81d5e", wing: "#ffe45e", speed: 88, turn: 96, climb: 94 },
];

// kind drives how the terrain painter draws each island: volcano, city, farm,
// forest, desert, lagoon, cliffs, harbour, terraces, snow, jungle, home.
export const LANDMARKS = [
  { name: "Home Field",        x: 0,     z: 0,     r: 1500, kind: "home",    hue: "#57a773" },
  { name: "Mount Ember",       x: -5200, z: 6800,  r: 2100, kind: "volcano", hue: "#6b5849" },
  { name: "Lantern Point",     x: 4600,  z: 5200,  r: 1200, kind: "harbour", hue: "#4e9a8f" },
  { name: "Port Saffron",      x: 7200,  z: -1800, r: 1900, kind: "city",    hue: "#c9a86a" },
  { name: "Rice Terraces",     x: -7600, z: -600,  r: 2000, kind: "terraces",hue: "#7fb069" },
  { name: "Whisper Pines",     x: -3400, z: -6200, r: 1800, kind: "forest",  hue: "#2d6a4f" },
  { name: "Glass Lagoon",      x: 3200,  z: -7000, r: 1700, kind: "lagoon",  hue: "#48cae4" },
  { name: "Dune Mother",       x: 9800,  z: 4200,  r: 2200, kind: "desert",  hue: "#e9c46a" },
  { name: "Kite Cliffs",       x: -10200,z: 3800,  r: 1700, kind: "cliffs",  hue: "#9c6644" },
  { name: "Snowcap Sister",    x: 1400,  z: 11200, r: 2000, kind: "snow",    hue: "#e8eef4" },
  { name: "Jade Jungle",       x: -8800, z: -5200, r: 2100, kind: "jungle",  hue: "#1b7a43" },
  { name: "Millbrook Farms",   x: 5600,  z: 9800,  r: 1800, kind: "farm",    hue: "#a7c957" },
  { name: "Coral Atoll",       x: -1800, z: -10800,r: 1500, kind: "lagoon",  hue: "#90e0c8" },
  { name: "Bell Tower Isle",   x: 10200, z: -6400, r: 1400, kind: "city",    hue: "#b08968" },
  { name: "Ember Falls",       x: -11800,z: -1800, r: 1600, kind: "forest",  hue: "#40916c" },
  { name: "Salt Pan Flats",    x: 8600,  z: 8200,  r: 1900, kind: "desert",  hue: "#f1e3c6" },
  { name: "Turtle Bay",        x: -5600, z: 10800, r: 1600, kind: "harbour", hue: "#52b788" },
  { name: "Aurora Ridge",      x: 11800, z: 1200,  r: 1800, kind: "snow",    hue: "#cfd8e6" },
];

export const MISSIONS = [
  "First Stitch", "Harbour Hop", "Volcano Kiss", "Terrace Ribbon", "Lagoon Loop",
  "Dune Runner", "Cliff Threader", "Snowcap Circuit", "Jungle Post", "Farm Gate Run",
  "Coral Crown", "Bell Tower Toll", "Falls Flyby", "Salt Flat Sprint", "Turtle Taxi",
  "Aurora Chase", "Six-Ring Seam", "Golden Hemline", "Storm Courier I", "Storm Courier II",
  "Dusk Delivery", "Dawn Patrol", "The Long Seam", "Loop Legend",
];

// Six routes, each a loop out of Home Field through six rings and back to the runway.
// Ring anchors lean on landmarks so the stitch-line visibly tours recognisable terrain.
export const ROUTES = [
  { name: "Lantern Loop",   colour: "#f6c453", anchors: [2, 11, 9, 16, 1, 0] },
  { name: "Saffron Seam",   colour: "#ff8fa3", anchors: [3, 7, 15, 11, 2, 0] },
  { name: "Terrace Ribbon", colour: "#95d5b2", anchors: [4, 8, 16, 1, 2, 0] },
  { name: "Lagoon Hemline", colour: "#48cae4", anchors: [6, 13, 3, 7, 2, 0] },
  { name: "Jungle Post",    colour: "#b7e4c7", anchors: [10, 14, 4, 5, 12, 0] },
  { name: "Aurora Circuit", colour: "#cdb4db", anchors: [17, 15, 9, 1, 8, 0] },
];

export const MODES = [
  { id: "route", name: "ROUTE RUN",     blurb: "Thread 6 rings, land home, bank the loop. 3:00 on the clock.", time: 180, wind: 0,  storm: 0 },
  { id: "storm", name: "STORM COURIER", blurb: "Crosswind, storm cells, 2:30. Bigger loop multiplier.",       time: 150, wind: 14, storm: 7 },
  { id: "free",  name: "FREE FLIGHT",   blurb: "No clock. Tour all 18 landmarks, stitch for joy.",            time: 0,   wind: 0,  storm: 0 },
];

// Deterministic scenery seed so every run and screenshot is the same archipelago.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build the 36 rings: each route ring floats off its anchor landmark at a
// hand-tuned bearing/height so the tour climbs, dives and turns home.
export function buildRings() {
  const rings = [];
  const lifts = [420, 760, 1050, 640, 380, 300];
  ROUTES.forEach((route, ri) => {
    route.anchors.forEach((anchorIdx, si) => {
      const a = LANDMARKS[anchorIdx];
      const ang = (ri * 1.13 + si * 2.24) % (Math.PI * 2);
      const off = si === 5 ? 0 : a.r * 0.55;
      rings.push({
        route: ri, step: si, name: `${route.name} ${si + 1}`,
        x: a.x + Math.cos(ang) * off,
        z: a.z + Math.sin(ang) * off + (si === 5 ? 2600 : 0),
        y: lifts[si], r: 178, threaded: false,
      });
    });
  });
  return rings;
}
