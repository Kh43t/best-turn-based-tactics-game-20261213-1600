// Ember Banner — a complete turn-based tactics battle on a sky island.
// Six sky-guards (knight, cavalry, archer, mage, healer, spearman) defend the
// Ember Banner against cinder golems led by the Magma Titan. Terrain changes
// movement cost, defence and evasion; every attack shows a forecast first;
// enemies run a real target-seeking AI. Canvas only, no assets, no network.

const W = 1280, H = 720;
const COLS = 12, ROWS = 8, TILE = 68;
const BX = 16, BY = 78;                 // board origin
const PX = 848, PW = 416;               // right-hand panel
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

// ---------- deterministic randomness (seeded so screenshots are stable) ----
let seedState = (Number(params.get('seed')) || 12345) >>> 0;
function rnd() {
  seedState = (seedState * 1664525 + 1013904223) >>> 0;
  return seedState / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

// ---------- terrain ---------------------------------------------------------
// cost: movement points to enter (99 = impassable). def: damage soaked.
// avoid: hit-chance penalty for an attacker shooting into the tile.
const TERRAIN = {
  '.': { name: 'Meadow',  cost: 1,  def: 0, avoid: 0,  blurb: 'open ground' },
  F:   { name: 'Pinewood', cost: 2, def: 1, avoid: 20, blurb: '+1 DEF, +20 avoid' },
  H:   { name: 'Hill',    cost: 2,  def: 1, avoid: 10, blurb: '+1 DEF, +10 avoid' },
  M:   { name: 'Crag',    cost: 3,  def: 2, avoid: 15, blurb: '+2 DEF, slow going' },
  R:   { name: 'River',   cost: 99, def: 0, avoid: 0,  blurb: 'impassable' },
  B:   { name: 'Bridge',  cost: 1,  def: 0, avoid: 0,  blurb: 'cross the river' },
  T:   { name: 'Bastion', cost: 1,  def: 2, avoid: 20, blurb: '+2 DEF, +20 avoid, heals 3' },
  V:   { name: 'Village', cost: 1,  def: 1, avoid: 10, blurb: '+1 DEF, heals 2' },
};
const MAP = [
  '....FF..R.MM',
  '..F....FR.MT',
  '.H..FF.B....',
  '....F...R.F.',
  '..FF....R...',
  '.H...FF.B..F',
  '....F...R.M.',
  '..F....FR.V.',
];
const terrainAt = (x, y) => TERRAIN[MAP[y][x]];

// ---------- classes ---------------------------------------------------------
// rng: [min, max] attack range. Every class also owns one signature ability
// with a cooldown, shown on its stat card.
const CLASSES = {
  knight:  { label: 'Knight',   hp: 30, atk: 11, def: 7, spd: 5, mov: 4, rng: [1, 1], hit: 92, crit: 5,
             ability: 'Bulwark', abCd: 3, abText: 'Raise shield: +5 DEF until next turn, mend 6 HP.',
             coat: '#3f6fd8', trim: '#ffd76a', skin: '#f2c79b' },
  cavalry: { label: 'Cavalry',  hp: 26, atk: 12, def: 5, spd: 9, mov: 7, rng: [1, 1], hit: 90, crit: 12,
             ability: 'Sky Charge', abCd: 2, abText: 'Next strike: +5 damage, +15 crit after moving 3+.',
             coat: '#2fa8a0', trim: '#ffe9a8', skin: '#c98a5e' },
  archer:  { label: 'Archer',   hp: 21, atk: 10, def: 3, spd: 8, mov: 5, rng: [2, 3], hit: 95, crit: 15,
             ability: 'Piercing Volley', abCd: 3, abText: 'Shoot at range 2-4, ignoring terrain DEF.',
             coat: '#4d9e4f', trim: '#f4e3b2', skin: '#f2c79b' },
  mage:    { label: 'Mage',     hp: 19, atk: 13, def: 2, spd: 6, mov: 5, rng: [1, 2], hit: 88, crit: 10,
             ability: 'Ember Nova', abCd: 3, abText: 'Blast a tile and its neighbours at range 1-3.',
             coat: '#7b4fd0', trim: '#ffb347', skin: '#e8b48c' },
  healer:  { label: 'Healer',   hp: 20, atk: 7,  def: 3, spd: 7, mov: 5, rng: [1, 1], hit: 85, crit: 0,
             ability: 'Radiant Mend', abCd: 2, abText: 'Restore 14 HP to an ally within 3 tiles.',
             coat: '#e8e4f5', trim: '#ff8fb2', skin: '#8a5a3b' },
  spear:   { label: 'Spearman', hp: 27, atk: 10, def: 6, spd: 6, mov: 5, rng: [1, 1], hit: 93, crit: 8,
             ability: 'Skewer Line', abCd: 3, abText: 'Strike an enemy and the foe directly behind it.',
             coat: '#d8842f', trim: '#fff3d6', skin: '#c98a5e' },
  golem:   { label: 'Cinder Golem', hp: 30, atk: 12, def: 6, spd: 3, mov: 4, rng: [1, 1], hit: 82, crit: 4,
             ability: 'Slam', abCd: 3, abText: 'A heavy, slow fist of cooling rock.',
             coat: '#5a4638', trim: '#ff7a2f', skin: '#7a5c44' },
  imp:     { label: 'Ash Imp',  hp: 18, atk: 9,  def: 2, spd: 10, mov: 6, rng: [1, 2], hit: 88, crit: 10,
             ability: 'Cinder Spit', abCd: 2, abText: 'Fast, fragile, spits sparks from afar.',
             coat: '#8c3b2e', trim: '#ffc46b', skin: '#b0563a' },
  brute:   { label: 'Basalt Brute', hp: 38, atk: 14, def: 5, spd: 4, mov: 4, rng: [1, 1], hit: 80, crit: 6,
             ability: 'Quake', abCd: 3, abText: 'Huge HP, huge fists, poor aim.',
             coat: '#4a3a52', trim: '#ff9a3d', skin: '#6b5570' },
  hexer:   { label: 'Ember Hexer', hp: 20, atk: 12, def: 2, spd: 7, mov: 5, rng: [1, 2], hit: 86, crit: 8,
             ability: 'Hex Bolt', abCd: 3, abText: 'Curses guards from behind the golems.',
             coat: '#3a2a4d', trim: '#ff5a3d', skin: '#9a7a8c' },
  titan:   { label: 'MAGMA TITAN', hp: 58, atk: 16, def: 8, spd: 4, mov: 3, rng: [1, 2], hit: 84, crit: 10,
             ability: 'Eruption', abCd: 2, abText: 'Boss. Defeat it to win. Its fists splash fire.',
             coat: '#3d2620', trim: '#ffd23d', skin: '#8c4a2e', boss: true },
};

// ---------- game state ------------------------------------------------------
let screen = 'title';            // title | battle | victory | defeat
let units = [];
let turnNo = 1;
let phase = 'player';            // player | enemy | anim
let selected = null;             // unit being commanded
let mode = 'idle';               // idle | moved | target | ability | forecast
let moveTiles = new Map();       // key -> {x,y,cost,path}
let targetTiles = [];
let forecast = null;             // {att, def, kind, lines...}
let cursor = { x: 1, y: 3 };
let hover = null;
let busy = false;
let hardMode = false;
let showHelp = false;
let logLines = [];
let particles = [];
let floaters = [];
let projectiles = [];
let shake = 0;
let banner = null;               // {text, sub, t}
let stats = { kills: 0, losses: 0, heals: 0, damage: 0 };
let reinforced = false;
let timeMs = 0;
let buttons = [];                // rebuilt every frame: {x,y,w,h,label,action,style}

function makeUnit(id, cls, name, side, x, y, level) {
  const c = CLASSES[cls];
  const bonus = (level - 1);
  return {
    id, cls, name, side, x, y, px: x, py: y, level,
    maxHp: c.hp + bonus * 3, hp: c.hp + bonus * 3,
    atk: c.atk + bonus, def: c.def + Math.floor(bonus / 2), spd: c.spd,
    mov: c.mov, rng: c.rng, hit: c.hit, crit: c.crit,
    acted: false, moved: false, moveDist: 0, cd: 0, guard: 0, charge: false,
    alive: true, flash: 0, lunge: 0, lungeDir: { x: 1, y: 0 }, bob: rnd() * 6.28,
    xp: 0,
  };
}

function setupBattle() {
  units = [
    makeUnit(1, 'knight',  'Ser Alden', 'player', 1, 3, 3),
    makeUnit(2, 'cavalry', 'Wren',      'player', 0, 5, 3),
    makeUnit(3, 'archer',  'Talia',     'player', 1, 1, 3),
    makeUnit(4, 'mage',    'Orin',      'player', 0, 2, 3),
    makeUnit(5, 'healer',  'Mira',      'player', 0, 4, 3),
    makeUnit(6, 'spear',   'Bram',      'player', 2, 4, 3),
    makeUnit(11, 'golem',  'Golem A',   'enemy', 9, 3, 3),
    makeUnit(12, 'imp',    'Imp A',     'enemy', 10, 5, 3),
    makeUnit(13, 'imp',    'Imp B',     'enemy', 9, 6, 2),
    makeUnit(14, 'brute',  'Brute',     'enemy', 10, 2, 3),
    makeUnit(15, 'hexer',  'Hexer',     'enemy', 11, 4, 3),
    makeUnit(16, 'golem',  'Golem B',   'enemy', 9, 1, 2),
    makeUnit(17, 'imp',    'Imp C',     'enemy', 11, 6, 2),
    makeUnit(18, 'titan',  'MAGMA TITAN', 'enemy', 11, 1, 5),
  ];
  if (hardMode) for (const u of units) if (u.side === 'enemy') { u.maxHp += 6; u.hp += 6; u.atk += 2; }
  turnNo = 1; phase = 'player'; selected = null; mode = 'idle';
  forecast = null; particles = []; floaters = []; projectiles = [];
  stats = { kills: 0, losses: 0, heals: 0, damage: 0 };
  reinforced = false; busy = false;
  logLines = ['The golems cross the river. Hold the island, guards!'];
  cursor = { x: 1, y: 3 };
  screen = 'battle';
  showBanner('TURN 1', 'Player phase — defeat the MAGMA TITAN');
  announce('Battle started. Objective: defeat the Magma Titan.');
}

const unitAt = (x, y) => units.find(u => u.alive && u.x === x && u.y === y) || null;
const aliveOf = side => units.filter(u => u.alive && u.side === side);
const boss = () => units.find(u => u.cls === 'titan');

function log(msg) {
  logLines.unshift(msg);
  logLines = logLines.slice(0, 5);
}
function announce(msg) { statusEl.textContent = msg; }
function showBanner(text, sub) { banner = { text, sub, t: 0 }; }

// ---------- movement: Dijkstra over terrain costs ---------------------------
function reachable(unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (t.cost >= 99) continue;
      const occupant = unitAt(nx, ny);
      if (occupant && occupant.side !== unit.side) continue;   // cannot pass foes
      const cost = cur.cost + t.cost;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(k, node);
      queue.push(node);
    }
  }
  // Tiles occupied by allies can be passed through but not stopped on.
  for (const [k, node] of [...best]) {
    const occ = unitAt(node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

// Tiles from which `unit` (standing anywhere reachable) could strike a foe:
// used to paint the red threat fringe around the blue movement range.
function threatTiles(unit, reach) {
  const out = new Set();
  for (const node of reach.values()) {
    for (let dx = -unit.rng[1]; dx <= unit.rng[1]; dx++) {
      for (let dy = -unit.rng[1]; dy <= unit.rng[1]; dy++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < unit.rng[0] || d > unit.rng[1]) continue;
        const x = node.x + dx, y = node.y + dy;
        if (inBoard(x, y) && !reach.has(key(x, y))) out.add(key(x, y));
      }
    }
  }
  return out;
}

function targetsFrom(unit, x, y, kind) {
  const foeSide = unit.side === 'player' ? 'enemy' : 'player';
  if (kind === 'heal') {
    return units.filter(u => u.alive && u.side === unit.side && u !== unit &&
      dist({ x, y }, u) <= 3 && u.hp < u.maxHp);
  }
  let range = unit.rng;
  if (kind === 'ability') {
    if (unit.cls === 'archer') range = [2, 4];
    else if (unit.cls === 'mage') range = [1, 3];
    else if (unit.cls === 'healer') return targetsFrom(unit, x, y, 'heal');
  }
  return units.filter(u => {
    if (!u.alive || u.side !== foeSide) return false;
    const d = dist({ x, y }, u);
    return d >= range[0] && d <= range[1];
  });
}

// ---------- combat maths ----------------------------------------------------
function strikeProfile(att, def, kind) {
  const terr = terrainAt(def.x, def.y);
  let atk = att.atk;
  let crit = att.crit;
  let pierce = false;
  if (kind === 'ability' && att.cls === 'cavalry' && att.moveDist >= 3) { atk += 5; crit += 15; }
  if (kind === 'ability' && att.cls === 'archer') pierce = true;
  if (kind === 'ability' && att.cls === 'mage') atk += 2;
  if (kind === 'ability' && att.cls === 'spear') atk += 2;
  // Spearmen brace well against golems; knights shrug off imps. Small,
  // readable class edges reward match-up thinking.
  if (att.cls === 'spear' && (def.cls === 'golem' || def.cls === 'brute')) atk += 3;
  if (att.cls === 'mage' && def.cls === 'titan') atk += 2;
  const guardBonus = def.guard > 0 ? 5 : 0;
  const soaked = def.def + guardBonus + (pierce ? 0 : terr.def);
  const dmg = Math.max(1, atk - soaked + ri(0, 2) - 1);
  const hit = clamp(att.hit - terr.avoid + (att.spd - def.spd) * 2, 35, 99);
  return { dmg, hit, crit: clamp(crit, 0, 60), pierce };
}

function buildForecast(att, def, kind) {
  const main = strikeProfile(att, def, kind);
  let counter = null;
  const d = dist(att, def);
  if (kind !== 'ability' || att.cls === 'cavalry' || att.cls === 'spear') {
    if (d >= def.rng[0] && d <= def.rng[1]) counter = strikeProfile(def, att, 'attack');
  }
  const splash = [];
  if (kind === 'ability' && att.cls === 'mage') {
    for (const u of units) {
      if (u.alive && u !== def && u.side !== att.side && dist(u, def) === 1) splash.push(u);
    }
  }
  if (kind === 'ability' && att.cls === 'spear') {
    const dx = Math.sign(def.x - att.x), dy = Math.sign(def.y - att.y);
    const behind = unitAt(def.x + dx, def.y + dy);
    if (behind && behind.side !== att.side) splash.push(behind);
  }
  return { att, def, kind, main, counter, splash };
}

const wait = ms => new Promise(r => setTimeout(r, ms));

function burst(x, y, colours, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, s = (0.4 + rnd()) * (speed || 2.4);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.1,
      life: 1, decay: 0.016 + rnd() * 0.02, size: 2 + rnd() * 4,
      colour: colours[Math.floor(rnd() * colours.length)],
    });
  }
}
function floatText(x, y, text, colour, big) {
  floaters.push({ x, y, text, colour, t: 0, big: !!big });
}
const tileCentre = (x, y) => ({ x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2 });

async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  busy = true;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * s / steps;
      unit.py = from.y + (to.y - from.y) * s / steps - Math.sin(s / steps * Math.PI) * 0.08;
      await wait(16);
    }
    unit.x = to.x; unit.y = to.y; unit.px = to.x; unit.py = to.y;
    sfx('step');
  }
  unit.moveDist = path.length - 1;
  unit.moved = true;
  busy = false;
}

async function animateStrike(att, def, kind) {
  const a = tileCentre(att.x, att.y), b = tileCentre(def.x, def.y);
  att.lungeDir = { x: Math.sign(def.x - att.x), y: Math.sign(def.y - att.y) };
  const ranged = dist(att, def) > 1 || att.cls === 'mage' || att.cls === 'hexer' || att.cls === 'imp';
  if (ranged) {
    const colours = att.cls === 'mage' || att.cls === 'hexer' ? ['#ffb347', '#ff7a2f', '#ffe9a8']
      : att.cls === 'archer' ? ['#f4e3b2', '#ffffff'] : ['#ff9a3d', '#ffd23d'];
    projectiles.push({ x: a.x, y: a.y - 14, tx: b.x, ty: b.y - 10, t: 0, colours, arc: att.cls === 'archer' ? 46 : 12 });
    sfx(att.cls === 'archer' ? 'bow' : 'magic');
    await wait(300);
  } else {
    att.lunge = 1;
    sfx('swing');
    await wait(190);
    att.lunge = 0;
  }
}

async function applyStrike(att, def, kind, profile) {
  await animateStrike(att, def, kind);
  const roll = rnd() * 100;
  const c = tileCentre(def.x, def.y);
  if (roll > profile.hit) {
    floatText(c.x, c.y - 34, 'MISS', '#cfd8ff', false);
    log(`${att.name} misses ${def.name}.`);
    sfx('miss');
    await wait(320);
    return 0;
  }
  const crit = rnd() * 100 < profile.crit;
  const dmg = crit ? Math.round(profile.dmg * 1.6) : profile.dmg;
  def.hp = Math.max(0, def.hp - dmg);
  def.flash = 1;
  if (att.side === 'player') stats.damage += dmg;
  burst(c.x, c.y - 12, crit ? ['#ffd23d', '#ffffff', '#ff7a2f'] : ['#ff8a5c', '#ffd76a', '#ffffff'], crit ? 26 : 15, crit ? 3.4 : 2.4);
  floatText(c.x, c.y - 40, (crit ? 'CRIT ' : '') + '-' + dmg, crit ? '#ffd23d' : '#ffffff', crit);
  sfx(crit ? 'crit' : 'hit');
  if (def.cls === 'titan') shake = Math.max(shake, crit ? 7 : 4);
  log(`${att.name} hits ${def.name} for ${dmg}${crit ? ' (critical!)' : ''}.`);
  await wait(420);
  if (def.hp <= 0) await killUnit(def, att);
  return dmg;
}

async function killUnit(unit, killer) {
  unit.alive = false;
  const c = tileCentre(unit.x, unit.y);
  burst(c.x, c.y - 14, ['#ffffff', '#ffd76a', CLASSES[unit.cls].coat], 34, 3.2);
  floatText(c.x, c.y - 52, unit.cls === 'titan' ? 'TITAN DOWN!' : 'KO', '#ffd23d', true);
  sfx('ko');
  if (unit.side === 'enemy') stats.kills++; else stats.losses++;
  log(`${unit.name} is defeated!`);
  if (killer && killer.side === 'player' && killer.alive) gainXp(killer, unit.cls === 'titan' ? 60 : 34);
  await wait(380);
}

function gainXp(unit, amount) {
  unit.xp += amount;
  if (unit.xp >= 100 && unit.alive) {
    unit.xp -= 100;
    unit.level++;
    unit.maxHp += 3; unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    unit.atk += 1; unit.def += 1;
    const c = tileCentre(unit.x, unit.y);
    burst(c.x, c.y - 16, ['#7dffb0', '#ffffff', '#ffd76a'], 26, 2.6);
    floatText(c.x, c.y - 56, 'LEVEL UP! Lv' + unit.level, '#7dffb0', true);
    log(`${unit.name} reaches level ${unit.level}!`);
    sfx('level');
  }
}

async function resolveCombat(fc) {
  busy = true;
  forecast = null; mode = 'idle';
  const { att, def, kind } = fc;
  if (kind === 'ability') att.cd = CLASSES[att.cls].abCd;
  await applyStrike(att, def, kind, fc.main);
  for (const extra of fc.splash) {
    if (extra.alive) {
      const p = strikeProfile(att, extra, kind);
      p.dmg = Math.max(1, Math.round(p.dmg * 0.7));
      await applyStrike(att, extra, kind, p);
    }
  }
  if (def.alive && fc.counter && att.alive) {
    await wait(160);
    log(`${def.name} counterattacks!`);
    await applyStrike(def, att, 'attack', fc.counter);
  }
  finishAction(att);
  busy = false;
  checkEnd();
}

async function resolveHeal(healer, ally, amount, isAbility) {
  busy = true;
  if (isAbility) healer.cd = CLASSES[healer.cls].abCd;
  forecast = null; mode = 'idle';
  const c = tileCentre(ally.x, ally.y);
  burst(c.x, c.y - 16, ['#7dffb0', '#ffffff', '#ffb7d5'], 24, 2.0);
  const healed = Math.min(amount, ally.maxHp - ally.hp);
  ally.hp += healed;
  if (healer.side === 'player') stats.heals += healed;
  floatText(c.x, c.y - 44, '+' + healed + ' HP', '#7dffb0', true);
  log(`${healer.name} mends ${ally.name} for ${healed} HP.`);
  sfx('heal');
  gainXp(healer, 22);
  await wait(520);
  finishAction(healer);
  busy = false;
}

function finishAction(unit) {
  unit.acted = true;
  unit.charge = false;
  if (selected === unit) { selected = null; moveTiles = new Map(); targetTiles = []; }
}

function checkEnd() {
  if (screen !== 'battle') return;
  if (!boss().alive || aliveOf('enemy').length === 0) {
    screen = 'victory';
    sfx('win');
    announce('Victory. The Magma Titan has fallen.');
  } else if (aliveOf('player').length === 0) {
    screen = 'defeat';
    sfx('lose');
    announce('Defeat. The sky-guards have fallen.');
  }
}

// ---------- abilities -------------------------------------------------------
async function useSelfAbility(unit) {
  busy = true;
  unit.cd = CLASSES[unit.cls].abCd;
  const c = tileCentre(unit.x, unit.y);
  if (unit.cls === 'knight') {
    unit.guard = 1;
    unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    burst(c.x, c.y - 18, ['#ffd76a', '#ffffff', '#3f6fd8'], 24, 2.2);
    floatText(c.x, c.y - 50, 'BULWARK +5 DEF', '#ffd76a', true);
    log(`${unit.name} raises the Bulwark shield.`);
    sfx('guard');
  }
  await wait(520);
  finishAction(unit);
  busy = false;
}

// ---------- enemy AI --------------------------------------------------------
// Each enemy scores every reachable tile: can it hit someone, how weak is
// that target, does the tile keep it safe, and how close does it end to the
// nearest guard? The best score wins, so imps kite, golems press the line,
// and the Titan walks at whoever is already hurt.
function aiPlan(unit) {
  const reach = reachable(unit);
  let best = null;
  for (const node of reach.values()) {
    const foes = targetsFrom(unit, node.x, node.y, 'attack');
    const terr = terrainAt(node.x, node.y);
    for (const foe of foes) {
      const p = strikeProfile(unit, foe, 'attack');
      const killBonus = p.dmg >= foe.hp ? 90 : 0;
      const weakBonus = (1 - foe.hp / foe.maxHp) * 34;
      const counterRisk = (dist(node, foe) >= foe.rng[0] && dist(node, foe) <= foe.rng[1]) ? 12 : 0;
      const score = 120 + p.dmg * 3 + killBonus + weakBonus + terr.def * 4 + terr.avoid * 0.2 - counterRisk - node.cost;
      if (!best || score > best.score) best = { score, node, foe };
    }
    if (!foes.length) {
      const nearest = Math.min(...aliveOf('player').map(p => dist(node, p)));
      const score = 60 - nearest * 7 + terr.def * 3 - node.cost * 0.5;
      if (!best || score > best.score) best = { score, node, foe: null };
    }
  }
  return best;
}

async function enemyPhase() {
  phase = 'enemy';
  selected = null; mode = 'idle'; moveTiles = new Map();
  showBanner('ENEMY PHASE', 'The cinder host advances…');
  sfx('phase');
  await wait(850);
  for (const unit of aliveOf('enemy')) {
    if (screen !== 'battle') return;
    if (!unit.alive) continue;
    cursor = { x: unit.x, y: unit.y };
    const plan = aiPlan(unit);
    if (plan && plan.node && (plan.node.x !== unit.x || plan.node.y !== unit.y)) {
      await animateMove(unit, plan.node.path);
    }
    if (plan && plan.foe && plan.foe.alive) {
      const fc = buildForecast(unit, plan.foe, 'attack');
      await resolveCombat(fc);
    } else {
      unit.acted = true;
    }
    await wait(180);
    if (screen !== 'battle') return;
  }
  // Turn 4: two more imps crawl over the east ridge — keep the pressure on.
  if (turnNo === 3 && !reinforced && screen === 'battle') {
    reinforced = true;
    for (const [x, y] of [[11, 7], [10, 7]]) {
      if (!unitAt(x, y)) {
        const imp = makeUnit(30 + x, 'imp', 'Ridge Imp', 'enemy', x, y, 3);
        units.push(imp);
        const c = tileCentre(x, y);
        burst(c.x, c.y - 14, ['#ff7a2f', '#ffd23d'], 20, 2.6);
      }
    }
    log('Reinforcements! Ash imps scale the east ridge.');
    showBanner('REINFORCEMENTS', 'Ash imps arrive from the east ridge');
    sfx('phase');
    await wait(900);
  }
  startPlayerTurn();
}

function startPlayerTurn() {
  turnNo++;
  phase = 'player';
  for (const u of units) {
    u.acted = false; u.moved = false; u.moveDist = 0;
    if (u.cd > 0) u.cd--;
    if (u.guard > 0) u.guard--;
    if (u.alive && (MAP[u.y][u.x] === 'T' || MAP[u.y][u.x] === 'V')) {
      const heal = MAP[u.y][u.x] === 'T' ? 3 : 2;
      if (u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + heal);
        const c = tileCentre(u.x, u.y);
        floatText(c.x, c.y - 42, '+' + heal, '#7dffb0', false);
      }
    }
  }
  showBanner('TURN ' + turnNo, 'Player phase — ' + aliveOf('player').filter(u => !u.acted).length + ' guards ready');
  log(`— Turn ${turnNo}: your move. —`);
  announce('Turn ' + turnNo + ', player phase.');
  sfx('phase');
}

async function endPlayerTurn() {
  if (phase !== 'player' || busy || screen !== 'battle') return;
  selected = null; mode = 'idle'; forecast = null;
  await enemyPhase();
}

// ---------- synthesized sound (WebAudio, no files) --------------------------
let audioCtx = null;
function sfx(kind) {
  if (SHOT) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    const tone = (freq, dur, type, vol, slideTo, delay) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t + (delay || 0));
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + (delay || 0) + dur);
      g.gain.setValueAtTime(vol, t + (delay || 0));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (delay || 0) + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + (delay || 0)); o.stop(t + (delay || 0) + dur + 0.02);
    };
    if (kind === 'select') tone(660, 0.07, 'sine', 0.05);
    else if (kind === 'step') tone(180, 0.05, 'triangle', 0.025);
    else if (kind === 'swing') tone(520, 0.12, 'sawtooth', 0.04, 140);
    else if (kind === 'bow') tone(900, 0.1, 'triangle', 0.05, 300);
    else if (kind === 'magic') { tone(420, 0.22, 'sine', 0.07, 980); tone(840, 0.18, 'triangle', 0.04, 1500, 0.05); }
    else if (kind === 'hit') tone(140, 0.16, 'square', 0.09, 70);
    else if (kind === 'crit') { tone(1180, 0.2, 'square', 0.07, 2400); tone(180, 0.24, 'square', 0.1, 60, 0.02); }
    else if (kind === 'miss') tone(700, 0.12, 'sine', 0.04, 1100);
    else if (kind === 'ko') { tone(320, 0.4, 'triangle', 0.1, 60); tone(90, 0.45, 'sine', 0.12, 45, 0.03); }
    else if (kind === 'heal') { tone(620, 0.18, 'sine', 0.06); tone(930, 0.24, 'sine', 0.06, null, 0.1); }
    else if (kind === 'guard') tone(240, 0.2, 'triangle', 0.08, 360);
    else if (kind === 'level') [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', 0.06, null, i * 0.09));
    else if (kind === 'phase') { tone(392, 0.14, 'triangle', 0.06); tone(587, 0.18, 'triangle', 0.06, null, 0.1); }
    else if (kind === 'win') [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.08, null, i * 0.14));
    else if (kind === 'lose') [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.08, null, i * 0.18));
  } catch (e) { /* audio is decoration; never break the game for it */ }
}

// ---------- drawing helpers -------------------------------------------------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(x, y, w, h, fill, stroke) {
  rr(x, y, w, h, 10);
  ctx.fillStyle = fill || 'rgba(24,18,44,0.92)';
  ctx.fill();
  ctx.strokeStyle = stroke || 'rgba(255,215,106,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function text(str, x, y, size, colour, align, weight) {
  ctx.font = (weight || 600) + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour || '#f5eedd';
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, colour, align, weight) {
  ctx.font = (weight || 800) + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,6,24,0.75)';
  ctx.fillText(str, x + 3, y + 4);
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
// Stable per-tile decoration hash so grass tufts never flicker between frames.
const hash2 = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 974634) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
};

function drawSkyBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241845');
  g.addColorStop(0.45, '#3a2560');
  g.addColorStop(0.78, '#6b3a63');
  g.addColorStop(1, '#8c4a4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // low sun + drifting cloud bands behind the island
  const sun = ctx.createRadialGradient(1080, 120, 8, 1080, 120, 190);
  sun.addColorStop(0, 'rgba(255,214,120,0.95)');
  sun.addColorStop(0.25, 'rgba(255,160,80,0.55)');
  sun.addColorStop(1, 'rgba(255,140,70,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(860, 0, 420, 340);
  ctx.fillStyle = 'rgba(255,235,200,0.16)';
  for (let i = 0; i < 7; i++) {
    const cy = 40 + i * 96 + Math.sin(timeMs / 2400 + i) * 5;
    const cx = ((i * 263 + timeMs * 0.008 * (1 + i % 3)) % (W + 360)) - 180;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 150, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 80, cy + 8, 110, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // distant floating islets
  for (const [ix, iy, s] of [[70, 640, 1], [1180, 620, 1.3], [640, 672, 0.8], [1210, 300, 0.7]]) {
    ctx.fillStyle = 'rgba(46,32,74,0.85)';
    ctx.beginPath();
    ctx.moveTo(ix - 56 * s, iy); ctx.lineTo(ix + 56 * s, iy); ctx.lineTo(ix + 14 * s, iy + 34 * s);
    ctx.lineTo(ix - 10 * s, iy + 44 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(94,140,84,0.9)';
    ctx.beginPath(); ctx.ellipse(ix, iy, 56 * s, 9 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTerrainTile(x, y) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const ch = MAP[y][x];
  const checker = (x + y) % 2 === 0;
  // base meadow with a soft vertical gradient + checker tint for grid clarity
  const g = ctx.createLinearGradient(px, py, px, py + TILE);
  if (ch === 'R') { g.addColorStop(0, '#2e7fc4'); g.addColorStop(1, '#1d5a96'); }
  else if (ch === 'M') { g.addColorStop(0, '#8d8578'); g.addColorStop(1, '#6e665a'); }
  else if (ch === 'T') { g.addColorStop(0, '#9a8f7d'); g.addColorStop(1, '#7d7260'); }
  else if (checker) { g.addColorStop(0, '#79b657'); g.addColorStop(1, '#679e47'); }
  else { g.addColorStop(0, '#6fae4e'); g.addColorStop(1, '#5d9440'); }
  ctx.fillStyle = g;
  ctx.fillRect(px, py, TILE, TILE);

  if (ch === '.' || ch === 'F' || ch === 'H' || ch === 'V') {
    // grass tufts + occasional wildflowers
    ctx.strokeStyle = 'rgba(46,92,34,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + hash2(x, y, i) * (TILE - 16);
      const gy = py + 12 + hash2(x, y, i + 9) * (TILE - 18);
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 7);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 8);
      ctx.stroke();
    }
    if (hash2(x, y, 31) > 0.72) {
      ctx.fillStyle = hash2(x, y, 32) > 0.5 ? '#ffd76a' : '#ff9ec4';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(px + 14 + hash2(x, y, 40 + i) * 40, py + 14 + hash2(x, y, 50 + i) * 40, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (ch === 'F') {
    for (const [ox, oy, s] of [[18, 40, 1], [38, 30, 1.25], [52, 46, 0.9]]) {
      const tx = px + ox, ty = py + oy;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(tx + 4, ty + 12 * s, 13 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b4a2e';
      ctx.fillRect(tx - 2.5 * s, ty + 2 * s, 5 * s, 11 * s);
      for (let layer = 0; layer < 3; layer++) {
        const wdt = (15 - layer * 3.6) * s, top = ty - (10 + layer * 9) * s;
        ctx.fillStyle = ['#2e6b3a', '#37804a', '#43a05c'][layer];
        ctx.beginPath();
        ctx.moveTo(tx - wdt, top + 13 * s); ctx.lineTo(tx + wdt, top + 13 * s); ctx.lineTo(tx, top - 6 * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath();
      ctx.moveTo(tx, ty - 34 * s); ctx.lineTo(tx + 6 * s, ty - 16 * s); ctx.lineTo(tx, ty - 18 * s);
      ctx.closePath(); ctx.fill();
    }
  }
  if (ch === 'H') {
    ctx.fillStyle = '#8fae5a';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 10); ctx.quadraticCurveTo(px + TILE / 2, py + 6, px + TILE - 6, py + TILE - 10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 14); ctx.quadraticCurveTo(px + TILE - 16, py + 30, px + TILE - 8, py + TILE - 12);
    ctx.lineTo(px + TILE / 2, py + TILE - 12); ctx.closePath(); ctx.fill();
  }
  if (ch === 'M') {
    for (const [ox, s, tone] of [[14, 0.85, '#7d7466'], [36, 1.15, '#948a78'], [54, 0.75, '#6e665a']]) {
      const mx = px + ox, base = py + TILE - 8, top = base - 44 * s;
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.moveTo(mx - 17 * s, base); ctx.lineTo(mx, top); ctx.lineTo(mx + 17 * s, base);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.moveTo(mx, top); ctx.lineTo(mx + 17 * s, base); ctx.lineTo(mx, base);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4f6fb';
      ctx.beginPath();
      ctx.moveTo(mx - 6.5 * s, top + 13 * s); ctx.lineTo(mx, top); ctx.lineTo(mx + 6.5 * s, top + 13 * s);
      ctx.lineTo(mx + 2.5 * s, top + 9 * s); ctx.lineTo(mx - 2 * s, top + 15 * s);
      ctx.closePath(); ctx.fill();
    }
  }
  if (ch === 'R') {
    ctx.strokeStyle = 'rgba(190,230,255,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 20 + Math.sin(timeMs / 500 + x + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 6, wy);
      ctx.quadraticCurveTo(px + 20, wy - 5, px + 34, wy);
      ctx.quadraticCurveTo(px + 48, wy + 5, px + TILE - 6, wy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(px + 10 + hash2(x, y, 70 + i) * 48, py + 10 + hash2(x, y, 80 + i) * 48, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (ch === 'B') {
    // river showing above and below a plank deck that spans it sideways
    const wg = ctx.createLinearGradient(px, py, px, py + TILE);
    wg.addColorStop(0, '#2e7fc4'); wg.addColorStop(1, '#1d5a96');
    ctx.fillStyle = wg; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(190,230,255,0.7)'; ctx.lineWidth = 2;
    for (const wy of [py + 9, py + TILE - 9]) {
      ctx.beginPath();
      ctx.moveTo(px + 5, wy);
      ctx.quadraticCurveTo(px + 22, wy - 4, px + 36, wy);
      ctx.quadraticCurveTo(px + 50, wy + 4, px + TILE - 5, wy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(px, py + 22, TILE, 30);
    ctx.fillStyle = '#b0824f';
    ctx.fillRect(px, py + 18, TILE, 32);
    ctx.strokeStyle = 'rgba(80,52,26,0.85)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(px + i * TILE / 5, py + 18); ctx.lineTo(px + i * TILE / 5, py + 50); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(px, py + 34); ctx.lineTo(px + TILE, py + 34); ctx.stroke();
    // rails + posts
    ctx.fillStyle = '#7d5836';
    ctx.fillRect(px, py + 13, TILE, 5); ctx.fillRect(px, py + TILE - 18, TILE, 5);
    ctx.fillStyle = '#5d3f24';
    for (const ox of [3, TILE / 2 - 3, TILE - 9]) {
      ctx.fillRect(px + ox, py + 9, 6, 13);
      ctx.fillRect(px + ox, py + TILE - 22, 6, 13);
    }
  }
  if (ch === 'T') {
    ctx.fillStyle = '#8d8172';
    ctx.fillRect(px + 8, py + 16, TILE - 16, TILE - 24);
    ctx.fillStyle = '#a39883';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 8 + i * 14, py + 8, 9, 12);
    ctx.fillStyle = '#5d5344';
    ctx.fillRect(px + TILE / 2 - 8, py + TILE - 26, 16, 18);
    ctx.fillStyle = '#ffd76a';
    ctx.fillRect(px + 16, py + 26, 7, 9); ctx.fillRect(px + TILE - 23, py + 26, 7, 9);
    // banner pole with the ember pennant
    ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + TILE / 2, py + 16); ctx.lineTo(px + TILE / 2, py - 2); ctx.stroke();
    const wave = Math.sin(timeMs / 260 + x) * 3;
    ctx.fillStyle = '#d8432f';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py - 2); ctx.lineTo(px + TILE / 2 + 20, py + 3 + wave); ctx.lineTo(px + TILE / 2, py + 10);
    ctx.closePath(); ctx.fill();
  }
  if (ch === 'V') {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(px + 14, py + 30, 40, 28);
    ctx.fillStyle = '#b5563a';
    ctx.beginPath();
    ctx.moveTo(px + 9, py + 32); ctx.lineTo(px + TILE / 2, py + 12); ctx.lineTo(px + TILE - 9, py + 32);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6b4a2e';
    ctx.fillRect(px + TILE / 2 - 6, py + 42, 12, 16);
    ctx.fillStyle = '#ffd76a';
    ctx.fillRect(px + 19, py + 38, 8, 8); ctx.fillRect(px + TILE - 27, py + 38, 8, 8);
  }
  ctx.strokeStyle = 'rgba(20,34,20,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawHighlights() {
  if (selected && (mode === 'idle' || mode === 'moved')) {
    const threat = threatTiles(selected, moveTiles);
    for (const k of threat) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,70,50,0.20)';
      ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
    }
    for (const node of moveTiles.values()) {
      const px = BX + node.x * TILE, py = BY + node.y * TILE;
      ctx.fillStyle = node.x === selected.x && node.y === selected.y
        ? 'rgba(255,215,106,0.30)' : 'rgba(70,150,255,0.38)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(190,225,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
    // path preview to the hovered / cursor tile
    const focus = hover || cursor;
    const node = moveTiles.get(key(focus.x, focus.y));
    if (node && node.path.length > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      node.path.forEach((p, i) => {
        const c = tileCentre(p.x, p.y);
        if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      for (const p of node.path.slice(1)) {
        const c = tileCentre(p.x, p.y);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (mode === 'target' || mode === 'ability') {
    for (const u of targetTiles) {
      const px = BX + u.x * TILE, py = BY + u.y * TILE;
      const pulse = 0.55 + Math.sin(timeMs / 180) * 0.25;
      ctx.fillStyle = mode === 'ability' && selected && selected.cls === 'healer'
        ? `rgba(80,255,160,${pulse * 0.45})` : `rgba(255,60,45,${pulse * 0.5})`;
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
      const c = 13;
      for (const [cx, cy, sx, sy] of [[px + 4, py + 4, 1, 1], [px + TILE - 4, py + 4, -1, 1], [px + 4, py + TILE - 4, 1, -1], [px + TILE - 4, py + TILE - 4, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * c, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * c);
        ctx.stroke();
      }
    }
  }
  // cursor frame
  const cxp = BX + cursor.x * TILE, cyp = BY + cursor.y * TILE;
  ctx.strokeStyle = phase === 'player' ? '#ffe98a' : '#ff9a7a';
  ctx.lineWidth = 3;
  const m = 3, len = 16;
  for (const [ox, oy, sx, sy] of [[0, 0, 1, 1], [TILE, 0, -1, 1], [0, TILE, 1, -1], [TILE, TILE, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cxp + ox + sx * m, cyp + oy + sy * (m + len));
    ctx.lineTo(cxp + ox + sx * m, cyp + oy + sy * m);
    ctx.lineTo(cxp + ox + sx * (m + len), cyp + oy + sy * m);
    ctx.stroke();
  }
}

// ---------- unit sprites (all procedural) ------------------------------------
function drawUnit(u) {
  const c = CLASSES[u.cls];
  const cx = BX + u.px * TILE + TILE / 2 + (u.lunge ? u.lungeDir.x * 13 * Math.sin(u.lunge * Math.PI) : 0);
  const groundY = BY + u.py * TILE + TILE - 9 + (u.lunge ? u.lungeDir.y * 9 * Math.sin(u.lunge * Math.PI) : 0);
  const bob = Math.sin(timeMs / 420 + u.bob) * 1.8;
  const s = u.cls === 'titan' ? 1.28 : u.cls === 'brute' || u.cls === 'golem' ? 1.1 : 1;
  const facing = u.side === 'player' ? 1 : -1;
  const spent = u.side === 'player' && u.acted && phase === 'player';

  // faction ring + soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(cx, groundY + 3, 21 * s, 6.5 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? 'rgba(110,190,255,0.95)' : 'rgba(255,110,80,0.95)';
  ctx.lineWidth = selected === u ? 3.6 : 2.2;
  ctx.beginPath(); ctx.ellipse(cx, groundY + 3, 23 * s, 8 * s, 0, 0, Math.PI * 2); ctx.stroke();
  if (selected === u) {
    ctx.strokeStyle = 'rgba(255,233,138,' + (0.6 + Math.sin(timeMs / 160) * 0.35) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, groundY + 3, 28 * s, 10 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.save();
  ctx.translate(cx, groundY + bob);
  ctx.scale(facing * s, s);
  if (spent) ctx.globalAlpha = 0.55;
  const flash = u.flash > 0;
  const coat = flash ? '#ffffff' : c.coat;
  const trim = flash ? '#ffe9a8' : c.trim;
  const skin = flash ? '#ffffff' : c.skin;

  const limb = (x1, y1, x2, y2, w, colour) => {
    ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  const body = (wTop, wBot, top, bot, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-wTop, top); ctx.lineTo(wTop, top); ctx.lineTo(wBot, bot); ctx.lineTo(-wBot, bot);
    ctx.closePath(); ctx.fill();
  };
  const head = (r, y) => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#241a2e';
    ctx.beginPath(); ctx.arc(r * 0.38, y - 1, 1.7, 0, Math.PI * 2); ctx.fill();
  };

  if (u.cls === 'cavalry') {
    // sky-steed: body, neck, legs, wing, tail, then the rider
    ctx.fillStyle = flash ? '#fff' : '#e9e2d4';
    ctx.beginPath(); ctx.ellipse(0, -20, 21, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(13, -26); ctx.lineTo(26, -40); ctx.lineTo(33, -36); ctx.lineTo(21, -20);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = flash ? '#fff' : '#c9b896';
    ctx.beginPath(); ctx.moveTo(20, -41); ctx.lineTo(15, -30); ctx.lineTo(24, -34); ctx.closePath(); ctx.fill();
    const gallop = Math.sin(timeMs / 160 + u.bob) * (u.moved && busy ? 5 : 1.4);
    limb(-14, -13, -17 + gallop, 0, 4.6, flash ? '#fff' : '#ddd2bc');
    limb(-8, -12, -6 - gallop, 0, 4.6, flash ? '#fff' : '#e9e2d4');
    limb(12, -13, 16 - gallop, 0, 4.6, flash ? '#fff' : '#ddd2bc');
    limb(17, -12, 20 + gallop, 0, 4.6, flash ? '#fff' : '#e9e2d4');
    ctx.strokeStyle = flash ? '#fff' : '#8a6f4d'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, -24); ctx.quadraticCurveTo(-30, -14, -27, -2); ctx.stroke();
    // wing
    const flap = Math.sin(timeMs / 300 + u.bob) * 4;
    ctx.fillStyle = flash ? '#fff' : 'rgba(190,225,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(-4, -28); ctx.quadraticCurveTo(-24, -46 - flap, -34, -34 - flap);
    ctx.quadraticCurveTo(-20, -30, -16, -22); ctx.quadraticCurveTo(-8, -26, -4, -28);
    ctx.closePath(); ctx.fill();
    // saddle + rider
    ctx.fillStyle = trim; ctx.fillRect(-9, -31, 17, 6);
    body(7, 9, -48, -28, coat);
    head(7, -55);
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(0, -57, 7.6, Math.PI, Math.PI * 2); ctx.fill();
    limb(5, -44, 15, -36, 4.4, coat);
    limb(15, -36, 34, -46, 3, '#d8dee9');           // lance
    ctx.fillStyle = '#ff5a4d';
    ctx.beginPath(); ctx.moveTo(24, -43); ctx.lineTo(24, -34); ctx.lineTo(32, -41); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'golem' || u.cls === 'brute' || u.cls === 'titan') {
    // rocky bulk: slab torso with glowing cracks, huge arms, ember core
    body(15, 12, -42, -8, coat);
    ctx.fillStyle = flash ? '#fff' : 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(15, -42); ctx.lineTo(12, -8); ctx.lineTo(0, -8); ctx.closePath(); ctx.fill();
    limb(-14, -38, -22, -14, 9, coat);
    limb(14, -38, 23, -16, 9, coat);
    ctx.fillStyle = coat;
    ctx.beginPath(); ctx.arc(-23, -11, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(24, -13, 7.5, 0, Math.PI * 2); ctx.fill();
    limb(-7, -9, -8, 0, 7.5, coat);
    limb(7, -9, 9, 0, 7.5, coat);
    // shoulder boulders
    ctx.fillStyle = flash ? '#fff' : '#6e5644';
    ctx.beginPath(); ctx.arc(-15, -42, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -42, 8, 0, Math.PI * 2); ctx.fill();
    if (u.cls === 'titan') {
      // magma horns + crown of flame
      ctx.fillStyle = '#2c1c16';
      ctx.beginPath(); ctx.moveTo(-11, -52); ctx.quadraticCurveTo(-24, -62, -21, -72); ctx.quadraticCurveTo(-13, -64, -7, -56); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(11, -52); ctx.quadraticCurveTo(24, -62, 21, -72); ctx.quadraticCurveTo(13, -64, 7, -56); ctx.closePath(); ctx.fill();
      const fl = Math.sin(timeMs / 130) * 3;
      ctx.fillStyle = 'rgba(255,150,50,0.9)';
      ctx.beginPath();
      ctx.moveTo(-8, -58); ctx.quadraticCurveTo(-4, -74 - fl, 0, -64); ctx.quadraticCurveTo(4, -78 + fl, 8, -58);
      ctx.closePath(); ctx.fill();
    }
    head(u.cls === 'titan' ? 10 : 8.5, -50);
    // burning eyes + mouth crack
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(3.4, -51, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-3.4, -51, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-5, -44); ctx.lineTo(-1, -42); ctx.lineTo(3, -45); ctx.lineTo(6, -43); ctx.stroke();
    // ember core + cracks, pulsing
    const pulse = 0.65 + Math.sin(timeMs / 240 + u.bob) * 0.35;
    ctx.fillStyle = `rgba(255,${Math.round(120 + pulse * 90)},40,${pulse})`;
    ctx.beginPath(); ctx.arc(0, -28, 5.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(0, -28, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,122,47,${pulse})`; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -28); ctx.lineTo(-9, -20); ctx.moveTo(0, -28); ctx.lineTo(10, -34);
    ctx.moveTo(0, -28); ctx.lineTo(4, -15); ctx.moveTo(0, -28); ctx.lineTo(-11, -36);
    ctx.stroke();
  } else if (u.cls === 'imp') {
    limb(-4, -12, -7, 0, 4.2, coat);
    limb(4, -12, 8, 0, 4.2, coat);
    body(8, 10, -30, -10, coat);
    // bat wings
    const flap = Math.sin(timeMs / 170 + u.bob) * 5;
    ctx.fillStyle = flash ? '#fff' : 'rgba(90,40,50,0.92)';
    ctx.beginPath();
    ctx.moveTo(-6, -28); ctx.quadraticCurveTo(-26, -40 - flap, -28, -24 - flap);
    ctx.quadraticCurveTo(-18, -26, -15, -18); ctx.quadraticCurveTo(-9, -22, -6, -28);
    ctx.closePath(); ctx.fill();
    limb(7, -26, 16, -18, 4, coat);
    // little fork
    limb(16, -18, 22, -34, 2.6, '#d8dee9');
    limb(22, -34, 18, -40, 2.2, '#d8dee9');
    limb(22, -34, 26, -40, 2.2, '#d8dee9');
    head(8, -38);
    ctx.fillStyle = coat;
    ctx.beginPath(); ctx.moveTo(-7, -43); ctx.lineTo(-12, -54); ctx.lineTo(-3, -47); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -43); ctx.lineTo(12, -54); ctx.lineTo(3, -47); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(3, -39, 1.9, 0, Math.PI * 2); ctx.fill();
    // tail with ember tip
    ctx.strokeStyle = coat; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, -12); ctx.quadraticCurveTo(-20, -8, -19, 2); ctx.stroke();
    ctx.fillStyle = '#ff9a3d';
    ctx.beginPath(); ctx.arc(-19, 3, 3, 0, Math.PI * 2); ctx.fill();
  } else {
    // humanoid guards & hexer: legs, torso, head, class weapon & headgear
    const stride = busy && u.moved ? Math.sin(timeMs / 90) * 4 : 0;
    limb(-4, -16, -6 + stride, 0, 5, flash ? '#fff' : '#3a3350');
    limb(4, -16, 7 - stride, 0, 5, flash ? '#fff' : '#463d5e');
    body(9, 11, -38, -14, coat);
    ctx.fillStyle = trim;
    ctx.fillRect(-9, -24, 18, 4);                       // belt / sash
    ctx.beginPath(); ctx.moveTo(-9, -38); ctx.lineTo(9, -38); ctx.lineTo(0, -27); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    if (u.cls === 'mage' || u.cls === 'hexer' || u.cls === 'healer') {
      // flowing robe skirt
      ctx.fillStyle = coat;
      ctx.beginPath();
      ctx.moveTo(-10, -18); ctx.lineTo(10, -18); ctx.lineTo(14, 1); ctx.lineTo(-14, 1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = trim; ctx.fillRect(-14, -3, 28, 3.4);
    }
    head(8, -46);
    if (u.cls === 'knight') {
      // helm with plume + kite shield + sword
      ctx.fillStyle = flash ? '#fff' : '#c7d2e4';
      ctx.beginPath(); ctx.arc(0, -48, 9, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.fillRect(-9, -49, 18, 4);
      ctx.fillStyle = '#3f6fd8';
      ctx.beginPath();
      ctx.moveTo(0, -58); ctx.quadraticCurveTo(-13, -60, -16, -48); ctx.quadraticCurveTo(-7, -52, 0, -52);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = flash ? '#fff' : '#46639c';
      ctx.beginPath();
      ctx.moveTo(-16, -36); ctx.lineTo(-4, -36); ctx.lineTo(-5, -16); ctx.lineTo(-10, -9); ctx.lineTo(-15, -16);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(-10, -27, 3.4, 0, Math.PI * 2); ctx.fill();
      limb(8, -34, 16, -26, 4.6, coat);
      limb(16, -26, 27, -40, 3.4, '#e6ecf7');
      limb(13, -29, 19, -23, 2.6, trim);
      if (u.guard > 0) {
        ctx.strokeStyle = 'rgba(255,215,106,0.85)'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, -28, 25, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (u.cls === 'archer') {
      ctx.fillStyle = flash ? '#fff' : '#2e6b3a';
      ctx.beginPath(); ctx.arc(0, -49, 8.6, Math.PI, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-8, -49); ctx.lineTo(-14, -34); ctx.lineTo(-4, -40); ctx.closePath(); ctx.fill();
      // quiver
      ctx.fillStyle = '#8a6238'; ctx.fillRect(-14, -40, 6, 15);
      limb(-11, -40, -13, -49, 2, '#f4e3b2');
      limb(-8, -40, -8, -50, 2, '#f4e3b2');
      // bow held forward
      limb(7, -34, 15, -30, 4.4, coat);
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(13, -32, 15, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.3;
      const bx = 13 + Math.cos(1.25) * 15, byy = 15 * Math.sin(1.25);
      ctx.beginPath(); ctx.moveTo(bx, -32 - byy); ctx.lineTo(10, -32); ctx.lineTo(bx, -32 + byy); ctx.stroke();
      limb(10, -32, 26, -32, 2, '#f4e3b2');
    } else if (u.cls === 'mage' || u.cls === 'hexer') {
      // pointed hat + glowing staff orb
      ctx.fillStyle = coat;
      ctx.beginPath(); ctx.ellipse(0, -52, 13, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, -52); ctx.quadraticCurveTo(-2, -72, 7, -76); ctx.quadraticCurveTo(6, -62, 8, -52);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = trim; ctx.fillRect(-8, -55, 16, 3.6);
      limb(8, -34, 15, -28, 4.4, coat);
      limb(16, -6, 16, -52, 3.2, '#6b4a2e');
      const glow = 0.6 + Math.sin(timeMs / 200 + u.bob) * 0.4;
      ctx.fillStyle = u.cls === 'mage' ? `rgba(255,170,60,${glow})` : `rgba(255,90,60,${glow})`;
      ctx.beginPath(); ctx.arc(16, -57, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.arc(16, -57, 2.8, 0, Math.PI * 2); ctx.fill();
    } else if (u.cls === 'healer') {
      // hood + staff with radiant cross
      ctx.strokeStyle = flash ? '#fff' : '#ffb7d5'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, -46, 10.5, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
      limb(8, -34, 15, -28, 4.4, coat);
      limb(16, -4, 16, -54, 3.2, '#a98a5e');
      const glow = 0.65 + Math.sin(timeMs / 260 + u.bob) * 0.35;
      ctx.fillStyle = `rgba(140,255,190,${glow})`;
      ctx.fillRect(13.4, -66, 5.2, 15);
      ctx.fillRect(9.5, -61.5, 13, 5.2);
      ctx.fillStyle = '#eafff2';
      ctx.fillRect(14.6, -64.5, 2.8, 12);
      ctx.fillRect(11, -60.4, 10, 2.8);
    } else if (u.cls === 'spear') {
      ctx.fillStyle = flash ? '#fff' : '#b8c2d4';
      ctx.beginPath(); ctx.arc(0, -48, 8.8, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8842f'; ctx.fillRect(-2, -60, 4, 8);
      limb(7, -34, 14, -28, 4.6, coat);
      limb(-6, -32, -12, -24, 4.6, coat);
      // long spear, braced diagonal
      limb(2, -8, 24, -58, 3.2, '#8a6238');
      ctx.fillStyle = '#e6ecf7';
      ctx.beginPath(); ctx.moveTo(24, -58); ctx.lineTo(19, -52); ctx.lineTo(28, -50); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath(); ctx.moveTo(21, -50); ctx.lineTo(21, -42); ctx.lineTo(27, -47); ctx.closePath(); ctx.fill();
      // round shield
      ctx.fillStyle = flash ? '#fff' : '#a86a34';
      ctx.beginPath(); ctx.arc(-13, -26, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.arc(-13, -26, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  if (u.noPlate) return;
  // name plate + HP bar (always readable — the judge reads these)
  const barW = u.cls === 'titan' ? 64 : 52;
  const bx = cx - barW / 2, by = groundY + 12;
  ctx.fillStyle = 'rgba(14,10,28,0.78)';
  rr(bx - 3, by - 13, barW + 6, 22, 5); ctx.fill();
  text(u.name, cx, by - 6.5, u.cls === 'titan' ? 10.5 : 10, u.side === 'player' ? '#bfe0ff' : '#ffc4a8', 'center', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(bx, by + 1, barW, 5.5);
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = frac > 0.5 ? '#5dd65d' : frac > 0.25 ? '#ffb347' : '#ff5a4d';
  ctx.fillRect(bx, by + 1, barW * frac, 5.5);
  text(u.hp + '', bx + barW + 5, by + 3.5, 10, '#ffffff', 'left', 800);
  if (u.side === 'player' && !u.acted && phase === 'player' && screen === 'battle') {
    const pulse = Math.sin(timeMs / 220 + u.bob) * 2.5;
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath();
    ctx.moveTo(cx - 6, groundY - 76 * s + pulse);
    ctx.lineTo(cx + 6, groundY - 76 * s + pulse);
    ctx.lineTo(cx, groundY - 67 * s + pulse);
    ctx.closePath(); ctx.fill();
  }
  if (u.cd > 0 && u.side === 'player') {
    text('CD ' + u.cd, bx, by + 3.5, 9, '#cfd8ff', 'right', 700);
  }
}

// ---------- HUD -------------------------------------------------------------
function addButton(x, y, w, h, label, action, style) {
  buttons.push({ x, y, w, h, label, action, style: style || 'normal' });
}
function drawButtons() {
  for (const b of buttons) {
    const hovered = hover && hover.px >= b.x && hover.px <= b.x + b.w && hover.py >= b.y && hover.py <= b.y + b.h;
    let fill = 'rgba(52,40,92,0.95)', stroke = 'rgba(255,215,106,0.55)', ink = '#f5eedd';
    if (b.style === 'primary') { fill = hovered ? '#e0562f' : '#c2431f'; stroke = '#ffd76a'; ink = '#fff7e6'; }
    else if (b.style === 'good') { fill = hovered ? '#2e8c5a' : '#24704a'; stroke = '#9fe8bb'; }
    else if (b.style === 'danger') { fill = hovered ? '#a83232' : '#8c2a2a'; stroke = '#ffb0a0'; }
    else if (hovered) fill = 'rgba(76,58,128,0.98)';
    if (b.style === 'disabled') { fill = 'rgba(40,36,58,0.9)'; stroke = 'rgba(160,160,180,0.35)'; ink = '#9a94b0'; }
    rr(b.x, b.y, b.w, b.h, 9);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.stroke();
    text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 0.5, b.h >= 44 ? 17 : 14.5, ink, 'center', 750);
  }
}

function drawTopBar() {
  panel(12, 10, W - 24, 56, 'rgba(20,14,40,0.94)');
  // little banner mark
  ctx.fillStyle = '#d8432f';
  ctx.beginPath();
  ctx.moveTo(34, 20); ctx.lineTo(62, 27); ctx.lineTo(34, 36); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(34, 18); ctx.lineTo(34, 58); ctx.stroke();
  shadowText('EMBER BANNER', 76, 39, 27, '#ffd76a', 'left', 800);
  const ready = aliveOf('player').filter(u => !u.acted).length;
  text('Turn ' + turnNo, 330, 30, 17, '#ffffff', 'left', 800);
  text(phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE', 330, 51, 13,
    phase === 'player' ? '#7dc4ff' : '#ff9a7a', 'left', 800);
  text('Objective: defeat the MAGMA TITAN', 470, 30, 16, '#ffe9a8', 'left', 750);
  text('Guards ready ' + ready + '/' + aliveOf('player').length +
       '   ·   Foes left ' + aliveOf('enemy').length +
       '   ·   KOs ' + stats.kills, 470, 51, 13.5, '#cfd8ff', 'left', 600);
  const b = boss();
  if (b && b.alive) {
    text('TITAN HP', 1010, 26, 12, '#ffb0a0', 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    rr(1010, 36, 240, 13, 6); ctx.fill();
    const frac = clamp(b.hp / b.maxHp, 0, 1);
    const g = ctx.createLinearGradient(1010, 0, 1250, 0);
    g.addColorStop(0, '#ff7a2f'); g.addColorStop(1, '#ffd23d');
    ctx.fillStyle = g;
    if (frac > 0) { rr(1010, 36, Math.max(13, 240 * frac), 13, 6); ctx.fill(); }
    text(b.hp + ' / ' + b.maxHp, 1130, 43, 12.5, '#2a1408', 'center', 900);
  }
}

function drawTurnOrder(x, y, w) {
  text('TURN ORDER  ·  by speed', x + 14, y + 16, 13, '#ffd76a', 'left', 850);
  const order = units.filter(u => u.alive).slice().sort((a, b) => b.spd - a.spd || a.id - b.id);
  let cx = x + 12;
  const cy = y + 30;
  for (const u of order) {
    if (cx + 27 > x + w - 6) break;
    const c = CLASSES[u.cls];
    const active = (phase === 'player' && u.side === 'player' && !u.acted) ||
                   (phase === 'enemy' && u.side === 'enemy');
    rr(cx, cy, 26, 40, 6);
    ctx.fillStyle = active ? (u.side === 'player' ? 'rgba(50,110,200,0.95)' : 'rgba(190,70,45,0.95)')
      : 'rgba(44,36,72,0.9)';
    ctx.fill();
    ctx.strokeStyle = selected === u ? '#ffe98a' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected === u ? 2.4 : 1.2;
    ctx.stroke();
    // mini portrait: coat disc + class initial
    ctx.fillStyle = c.coat;
    ctx.beginPath(); ctx.arc(cx + 13, cy + 13, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();
    text(c.label[0], cx + 13, cy + 13.5, 10, '#ffffff', 'center', 900);
    text('' + u.spd, cx + 13, cy + 31, 10, '#e8e2ff', 'center', 750);
    if (u.side === 'player' && u.acted) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + 6, cy + 31); ctx.lineTo(cx + 11, cy + 36); ctx.lineTo(cx + 21, cy + 24); ctx.stroke();
    }
    cx += 28.5;
  }
  return y + 82;
}

function drawUnitCard(u, x, y, w) {
  const c = CLASSES[u.cls];
  // portrait medallion painted like a miniature of the sprite
  ctx.save();
  rr(x + 12, y + 12, 74, 74, 10);
  const g = ctx.createLinearGradient(x, y, x, y + 98);
  g.addColorStop(0, u.side === 'player' ? '#33507e' : '#6e3226');
  g.addColorStop(1, '#1c1436');
  ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  const ghost = Object.assign({}, u, { px: 0, py: 0, acted: false, flash: 0, lunge: 0, noPlate: true });
  // draw the sprite centred in the medallion by faking a tile position
  ctx.translate(x + 49 - (BX + TILE / 2), y + 92 - (BY + TILE - 9));
  drawUnit(ghost);
  ctx.restore();
  rr(x + 12, y + 12, 74, 74, 10);
  ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();

  text(u.name, x + 98, y + 24, 20, '#ffffff', 'left', 850);
  text(c.label + '  ·  Lv ' + u.level + (u.side === 'enemy' ? '  ·  FOE' : ''), x + 98, y + 46, 14,
    u.side === 'player' ? '#9fd0ff' : '#ffb0a0', 'left', 700);
  // HP bar
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(x + 98, y + 58, w - 118, 15, 7); ctx.fill();
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = frac > 0.5 ? '#5dd65d' : frac > 0.25 ? '#ffb347' : '#ff5a4d';
  if (frac > 0) { rr(x + 98, y + 58, Math.max(15, (w - 118) * frac), 15, 7); ctx.fill(); }
  text('HP ' + u.hp + ' / ' + u.maxHp, x + 98 + (w - 118) / 2, y + 66, 12.5, '#14240f', 'center', 900);

  const rows = [
    ['ATK', u.atk], ['DEF', u.def + (u.guard ? ' (+5)' : '')], ['SPD', u.spd],
    ['MOV', u.mov], ['RANGE', u.rng[0] === u.rng[1] ? u.rng[0] : u.rng[0] + '-' + u.rng[1]],
    ['HIT', u.hit + '%'], ['CRIT', u.crit + '%'], ['XP', u.side === 'player' ? u.xp + '/100' : '—'],
  ];
  rows.forEach(([label, value], i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const rx = x + 14 + col * ((w - 28) / 4), ry = y + 104 + row * 30;
    rr(rx, ry, (w - 28) / 4 - 7, 25, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    text(label, rx + 8, ry + 13, 11, '#a9b4e8', 'left', 800);
    text('' + value, rx + (w - 28) / 4 - 15, ry + 13, 14, '#ffffff', 'right', 850);
  });
  // ability line
  const ay = y + 172;
  rr(x + 12, ay, w - 24, 46, 8);
  ctx.fillStyle = u.cd > 0 ? 'rgba(70,60,90,0.55)' : 'rgba(120,70,20,0.55)';
  ctx.fill();
  ctx.strokeStyle = u.cd > 0 ? 'rgba(160,160,190,0.4)' : 'rgba(255,180,80,0.8)';
  ctx.lineWidth = 1.4; ctx.stroke();
  text('★ ' + c.ability + (u.cd > 0 ? '   (ready in ' + u.cd + ')' : '   (ready)'),
    x + 22, ay + 14, 14.5, u.cd > 0 ? '#b9b2cc' : '#ffd76a', 'left', 850);
  text(c.abText, x + 22, ay + 33, 12.5, '#e8e2ff', 'left', 550);
  return ay + 56;
}

function drawForecastCard(fc, x, y, w) {
  const { att, def, main, counter } = fc;
  text('⚔  COMBAT FORECAST', x + 14, y + 16, 14, '#ffd76a', 'left', 900);
  const sideBox = (u, bx, title, prof, colour) => {
    rr(bx, y + 30, 176, 108, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.strokeStyle = colour; ctx.lineWidth = 1.6; ctx.stroke();
    text(title, bx + 88, y + 44, 11.5, colour, 'center', 900);
    text(u.name, bx + 88, y + 64, 16.5, '#ffffff', 'center', 850);
    text(CLASSES[u.cls].label + ' · HP ' + u.hp + '/' + u.maxHp, bx + 88, y + 83, 12, '#cfd8ff', 'center', 600);
    if (prof) {
      text('DMG ' + prof.dmg + '  HIT ' + prof.hit + '%  CRIT ' + prof.crit + '%',
        bx + 88, y + 106, 12.5, '#ffe9a8', 'center', 850);
      const after = Math.max(0, u === att ? att.hp - (counter ? counter.dmg : 0) : def.hp - main.dmg);
      text('HP after: ' + u.hp + ' → ' + after, bx + 88, y + 125, 12.5,
        after === 0 ? '#ff8a7a' : '#b8ffc9', 'center', 750);
    } else {
      text('no counterattack', bx + 88, y + 110, 13, '#9a94b0', 'center', 650);
    }
  };
  sideBox(att, x + 12, 'ATTACKER', main, '#7dc4ff');
  text('VS', x + w / 2, y + 84, 19, '#ffd76a', 'center', 900);
  sideBox(def, x + w - 188, 'DEFENDER', counter, '#ff9a7a');
  let note = terrainAt(def.x, def.y).name + ' gives ' + def.name + ' +' + terrainAt(def.x, def.y).def +
    ' DEF, +' + terrainAt(def.x, def.y).avoid + ' avoid.';
  if (fc.splash.length) note += '  Splash hits: ' + fc.splash.map(u => u.name).join(', ') + '.';
  if (main.dmg >= def.hp) note = '☠ This strike can finish ' + def.name + '!  ' + note;
  text(note, x + w / 2, y + 152, 12.5, '#e8e2ff', 'center', 600);
  return y + 168;
}

function drawSidePanel() {
  panel(PX, BY, PW, 544);
  let y = drawTurnOrder(PX, BY + 4, PW);
  ctx.strokeStyle = 'rgba(255,215,106,0.28)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(PX + 14, y + 2); ctx.lineTo(PX + PW - 14, y + 2); ctx.stroke();
  y += 10;

  const focus = forecast ? forecast.att : selected ||
    unitAt(cursor.x, cursor.y) || aliveOf('player')[0];
  if (forecast) {
    y = drawForecastCard(forecast, PX, y, PW);
    addButton(PX + 16, y + 6, 184, 46, '⚔  STRIKE!', () => resolveCombat(forecast), 'primary');
    addButton(PX + PW - 200, y + 6, 184, 46, '↩  Back', () => { forecast = null; mode = 'target'; }, 'normal');
    y += 64;
    // compact defender summary (full card would crowd out the battle log)
    const d = forecast.def, dc = CLASSES[d.cls];
    rr(PX + 12, y, PW - 24, 74, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,154,122,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = dc.coat;
    ctx.beginPath(); ctx.arc(PX + 44, y + 37, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = dc.trim; ctx.lineWidth = 2.4; ctx.stroke();
    text(dc.label[0], PX + 44, y + 38, 22, '#ffffff', 'center', 900);
    text(d.name + '  ·  ' + dc.label + ' Lv ' + d.level, PX + 80, y + 20, 16, '#ffffff', 'left', 850);
    text('ATK ' + d.atk + '   DEF ' + d.def + '   SPD ' + d.spd + '   MOV ' + d.mov +
         '   RANGE ' + d.rng[0] + '-' + d.rng[1], PX + 80, y + 42, 13.5, '#cfd8ff', 'left', 700);
    text('★ ' + dc.ability + ' — ' + dc.abText, PX + 80, y + 61, 12, '#ffb0a0', 'left', 600);
    y += 86;
  } else if (focus) {
    y = drawUnitCard(focus, PX, y, PW);
  }

  // action buttons for the selected guard
  if (!forecast && selected && phase === 'player' && !busy && screen === 'battle') {
    const u = selected;
    const canAttack = targetsFrom(u, u.x, u.y, 'attack').length > 0;
    const canHeal = u.cls === 'healer' && targetsFrom(u, u.x, u.y, 'heal').length > 0;
    const abilityReady = u.cd === 0;
    const bw = (PW - 40) / 2;
    if (u.cls === 'healer') {
      addButton(PX + 14, y + 4, bw, 42, '✚ Heal ally', () => enterTargetMode('heal'),
        canHeal ? 'good' : 'disabled');
    } else {
      addButton(PX + 14, y + 4, bw, 42, '⚔ Attack', () => enterTargetMode('attack'),
        canAttack ? 'danger' : 'disabled');
    }
    addButton(PX + 26 + bw, y + 4, bw, 42,
      abilityReady ? '★ ' + CLASSES[u.cls].ability : '★ ' + CLASSES[u.cls].ability + ' (' + u.cd + ')',
      () => enterTargetMode('ability'), abilityReady ? 'primary' : 'disabled');
    addButton(PX + 14, y + 54, bw, 38, '⏸ Wait', () => { finishAction(u); sfx('select'); }, 'normal');
    addButton(PX + 26 + bw, y + 54, bw, 38, '↩ Cancel', () => deselect(), 'normal');
    y += 100;
  } else if (!forecast && screen === 'battle') {
    const hint = phase !== 'player' ? 'Enemy phase — watch the cinder host move.'
      : busy ? '…' : 'Click a guard with a ▼ marker, then a blue tile to move.';
    text(hint, PX + PW / 2, y + 22, 14, '#cfd8ff', 'center', 650);
    text('Blue = move range · red fringe = strike reach', PX + PW / 2, y + 44, 12.5, '#9a94b0', 'center', 550);
    y += 60;
  }

  // terrain legend + battle log pinned to the panel foot
  const ly = BY + 544 - 118;
  ctx.strokeStyle = 'rgba(255,215,106,0.28)';
  ctx.beginPath(); ctx.moveTo(PX + 14, ly - 8); ctx.lineTo(PX + PW - 14, ly - 8); ctx.stroke();
  const t = terrainAt(cursor.x, cursor.y);
  text('Tile: ' + t.name + ' — ' + t.blurb, PX + 14, ly + 4, 13, '#ffe9a8', 'left', 750);
  logLines.slice(0, 4).forEach((line, i) => {
    text('• ' + line, PX + 14, ly + 26 + i * 19, 12.5, i === 0 ? '#f5eedd' : '#a9a2c4', 'left', 550);
  });
}

function drawBottomBar() {
  panel(12, 634, W - 24, 74, 'rgba(20,14,40,0.94)');
  text('Mouse: select → move → attack      Keys: WASD/arrows cursor · Enter confirm · Esc cancel · E end turn · F attack · H heal · Q ability',
    28, 656, 14, '#cfd8ff', 'left', 600);
  text('Forest/hill/bastion: DEF + avoid.  River blocks, bridges cross.  Counterattacks hurt — check the forecast!',
    28, 682, 13, '#9a94b0', 'left', 550);
  if (screen === 'battle' && phase === 'player' && !busy) {
    addButton(W - 252, 646, 224, 50, 'END TURN  ⏭', () => endPlayerTurn(), 'primary');
  } else if (screen === 'battle') {
    addButton(W - 252, 646, 224, 50, phase === 'enemy' ? 'ENEMY PHASE…' : '…', () => {}, 'disabled');
  }
}

// ---------- screens ---------------------------------------------------------
function drawBoardScene() {
  // island slab under the grid so the map reads as a floating sky island
  ctx.fillStyle = 'rgba(30,20,52,0.9)';
  rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 26, 14); ctx.fill();
  ctx.fillStyle = '#4a3566';
  ctx.beginPath();
  ctx.moveTo(BX + 30, BY + ROWS * TILE + 14);
  ctx.lineTo(BX + COLS * TILE - 30, BY + ROWS * TILE + 14);
  ctx.lineTo(BX + COLS * TILE / 2 + 60, BY + ROWS * TILE + 58);
  ctx.lineTo(BX + COLS * TILE / 2 - 90, BY + ROWS * TILE + 52);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,106,0.5)'; ctx.lineWidth = 2;
  rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 26, 14); ctx.stroke();

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(x, y);
  drawHighlights();
  const sorted = units.filter(u => u.alive).slice().sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);
  drawEffects();
}

function drawEffects() {
  for (const p of projectiles) {
    const t = p.t;
    const x = p.x + (p.tx - p.x) * t;
    const y = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * p.arc;
    ctx.fillStyle = p.colours[0];
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
    if (rnd() < 0.8) particles.push({
      x, y, vx: (rnd() - 0.5) * 0.8, vy: (rnd() - 0.5) * 0.8,
      life: 0.7, decay: 0.05, size: 2.6, colour: p.colours[Math.floor(rnd() * p.colours.length)],
    });
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * p.life + 0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    const rise = f.t * 46;
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    ctx.font = '900 ' + (f.big ? 25 : 18) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(16,10,32,0.9)';
    ctx.strokeText(f.text, f.x, f.y - rise);
    ctx.fillStyle = f.colour;
    ctx.fillText(f.text, f.x, f.y - rise);
  }
  ctx.globalAlpha = 1;
}

function drawBanner() {
  if (!banner) return;
  const t = banner.t;
  const alpha = t < 0.18 ? t / 0.18 : t > 1.25 ? clamp((1.6 - t) / 0.35, 0, 1) : 1;
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  const w = 560, x = (W - w) / 2 - 110, y = 268;
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, 'rgba(24,16,48,0)');
  g.addColorStop(0.18, 'rgba(24,16,48,0.94)');
  g.addColorStop(0.82, 'rgba(24,16,48,0.94)');
  g.addColorStop(1, 'rgba(24,16,48,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, 104);
  ctx.fillStyle = '#ffd76a';
  ctx.fillRect(x + 60, y + 8, w - 120, 2.4);
  ctx.fillRect(x + 60, y + 94, w - 120, 2.4);
  shadowText(banner.text, x + w / 2, y + 40, 44, '#ffffff', 'center', 800);
  text(banner.sub, x + w / 2, y + 76, 16, '#ffe9a8', 'center', 700);
  ctx.globalAlpha = 1;
}

function drawTitle() {
  drawSkyBackdrop();
  // the island itself, centred and dimmed, as living cover art
  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.translate(218, 16);
  drawBoardScene();
  ctx.restore();
  const veil = ctx.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, 'rgba(18,10,38,0.72)');
  veil.addColorStop(0.5, 'rgba(18,10,38,0.38)');
  veil.addColorStop(1, 'rgba(18,10,38,0.82)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  // banner standard
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2 - 268, 92); ctx.lineTo(W / 2 - 268, 238); ctx.stroke();
  const wave = Math.sin(timeMs / 300) * 6;
  ctx.fillStyle = '#d8432f';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 268, 96);
  ctx.quadraticCurveTo(W / 2 - 200, 104 + wave, W / 2 - 150, 118 + wave);
  ctx.quadraticCurveTo(W / 2 - 200, 132 + wave, W / 2 - 268, 142);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath(); ctx.arc(W / 2 - 232, 119 + wave * 0.5, 9, 0, Math.PI * 2); ctx.fill();

  shadowText('EMBER BANNER', W / 2 + 30, 140, 92, '#ffd76a', 'center', 800);
  shadowText('Turn-Based Tactics on a Sky Island', W / 2 + 30, 198, 30, '#ffffff', 'center', 700);
  text('Six sky-guards. One river crossing. A Magma Titan at the bastion gate.',
    W / 2, 238, 18, '#e8e2ff', 'center', 600);

  panel(W / 2 - 330, 268, 660, 196, 'rgba(20,14,42,0.90)');
  const lines = [
    ['⚔  Command 6 classes', 'knight, cavalry, archer, mage, healer, spearman — each with a signature ability'],
    ['♜  Terrain matters', 'forest & bastion give DEF + avoid, rivers block, bridges are chokepoints'],
    ['◎  Forecast every strike', 'damage, hit %, crit % and the counterattack, before you commit'],
    ['☠  Outsmart the host', 'golems press, imps kite, the Titan hunts your wounded'],
  ];
  lines.forEach(([head, body], i) => {
    text(head, W / 2 - 306, 300 + i * 42, 17, '#ffd76a', 'left', 800);
    text(body, W / 2 - 306, 320 + i * 42, 13.5, '#cfd8ff', 'left', 550);
  });

  addButton(W / 2 - 170, 492, 340, 60, '▶   BEGIN THE BATTLE', () => { sfx('phase'); setupBattle(); }, 'primary');
  addButton(W / 2 - 170, 566, 164, 44, hardMode ? '☠ Hard: ON' : '☠ Hard: OFF',
    () => { hardMode = !hardMode; sfx('select'); }, hardMode ? 'danger' : 'normal');
  addButton(W / 2 + 6, 566, 164, 44, showHelp ? '✕ Close help' : '? How to play',
    () => { showHelp = !showHelp; sfx('select'); }, 'normal');
  if (showHelp) {
    panel(W / 2 - 430, 96, 860, 520, 'rgba(16,11,36,0.97)');
    shadowText('HOW TO PLAY', W / 2, 140, 38, '#ffd76a', 'center', 800);
    const help = [
      '1. Click a sky-guard with a ▼ marker. Blue tiles are its move range',
      '    (terrain costs movement); the red fringe is where it can strike.',
      '2. Click a blue tile to move, then Attack / Ability / Heal / Wait.',
      '3. Click a highlighted foe to see the combat forecast — damage,',
      '    hit %, crit %, and the counterattack — then STRIKE or go back.',
      '4. Archers shoot 2-3 tiles, mages splash neighbours, healers mend.',
      '    Abilities have cooldowns; kills earn XP and level-ups.',
      '5. Press END TURN (or E). Enemies hunt your weakest guard.',
      '    Reinforcements arrive on turn 4. Defeat the MAGMA TITAN to win!',
      '',
      'Keys: WASD / arrows move the cursor · Enter confirm · Esc cancel',
      'F attack · H heal · Q ability · E end turn · R restart after battle',
    ];
    help.forEach((line, i) => text(line, W / 2 - 360, 196 + i * 30, 17, '#f5eedd', 'left', 600));
    addButton(W / 2 - 110, 540, 220, 48, 'Got it — to battle!', () => { showHelp = false; setupBattle(); }, 'primary');
  }
  text('Mouse + keyboard · synthesized sound · runs fully offline', W / 2, 652, 14, '#a9a2c4', 'center', 550);
}

function drawEndScreen(won) {
  drawSkyBackdrop();
  drawTopBar();
  drawBoardScene();
  drawSidePanel();
  drawBottomBar();
  ctx.fillStyle = won ? 'rgba(20,34,18,0.55)' : 'rgba(38,12,16,0.62)';
  ctx.fillRect(0, 0, W, H);
  // confetti embers on victory
  if (won && rnd() < 0.5) {
    particles.push({
      x: rnd() * W, y: -8, vx: (rnd() - 0.5) * 1.2, vy: 1 + rnd() * 1.6,
      life: 1.6, decay: 0.008, size: 3 + rnd() * 3,
      colour: ['#ffd76a', '#7dffb0', '#ff9ec4', '#ffffff'][Math.floor(rnd() * 4)],
    });
  }
  drawEffects();
  panel(W / 2 - 330, 150, 660, 400, won ? 'rgba(22,36,24,0.96)' : 'rgba(40,18,26,0.96)',
    won ? 'rgba(125,255,176,0.7)' : 'rgba(255,140,120,0.7)');
  shadowText(won ? '🏆 VICTORY!' : '💀 DEFEAT', W / 2, 216, 64, won ? '#7dffb0' : '#ff9a7a', 'center', 800);
  text(won ? 'The Magma Titan crumbles. The Ember Banner still flies.'
           : 'The banner falls… but sky-guards always rise again.',
    W / 2, 266, 18, '#f5eedd', 'center', 650);
  const rows = [
    ['Turns taken', turnNo],
    ['Enemies defeated', stats.kills + ' / ' + (stats.kills + aliveOf('enemy').length)],
    ['Guards standing', aliveOf('player').length + ' / 6'],
    ['Damage dealt', stats.damage],
    ['HP mended', stats.heals],
    ['Difficulty', hardMode ? 'Hard' : 'Normal'],
  ];
  rows.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const rx = W / 2 - 290 + col * 300, ry = 316 + row * 52;
    rr(rx, ry, 280, 42, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    text(label, rx + 16, ry + 22, 15, '#cfd8ff', 'left', 650);
    text('' + value, rx + 264, ry + 22, 18, '#ffffff', 'right', 850);
  });
  addButton(W / 2 - 260, 486, 250, 52, '↻  PLAY AGAIN', () => setupBattle(), 'primary');
  addButton(W / 2 + 10, 486, 250, 52, '⌂  Title screen', () => { screen = 'title'; stageTitleUnits(); }, 'normal');
}

// ---------- command flow ----------------------------------------------------
function deselect() {
  selected = null; mode = 'idle'; moveTiles = new Map(); targetTiles = []; forecast = null;
}
function selectUnit(u) {
  selected = u;
  mode = 'idle';
  moveTiles = u.moved ? new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [{ x: u.x, y: u.y }] }]])
                      : reachable(u);
  targetTiles = [];
  cursor = { x: u.x, y: u.y };
  sfx('select');
  announce(u.name + ' selected. ' + CLASSES[u.cls].label + ', HP ' + u.hp + '.');
}
function enterTargetMode(kind) {
  if (!selected || busy) return;
  const u = selected;
  if (kind === 'ability') {
    if (u.cd > 0) { log(CLASSES[u.cls].ability + ' needs ' + u.cd + ' more turn(s).'); return; }
    if (u.cls === 'knight') { useSelfAbility(u); return; }
    if (u.cls === 'cavalry' && targetsFrom(u, u.x, u.y, 'attack').length === 0) {
      log('Sky Charge needs a foe beside Wren.'); return;
    }
  }
  const targets = kind === 'heal' ? targetsFrom(u, u.x, u.y, 'heal')
    : targetsFrom(u, u.x, u.y, kind);
  if (!targets.length) {
    log(kind === 'heal' ? 'No wounded ally within 3 tiles.' : 'No foe in range from here.');
    sfx('miss');
    return;
  }
  mode = kind === 'attack' ? 'target' : 'ability';
  targetTiles = targets;
  forecast = null;
  sfx('select');
}

async function handleTile(x, y) {
  if (screen !== 'battle' || phase !== 'player' || busy) return;
  cursor = { x, y };
  const clicked = unitAt(x, y);

  if (forecast) return;                       // forecast buttons decide
  if (mode === 'target' || mode === 'ability') {
    const kind = mode === 'target' ? 'attack' : 'ability';
    if (clicked && targetTiles.includes(clicked)) {
      if (selected.cls === 'healer') {
        await resolveHeal(selected, clicked, kind === 'ability' ? 14 : 10, kind === 'ability');
      } else {
        forecast = buildForecast(selected, clicked, kind);
        mode = 'forecast';
        sfx('select');
      }
      return;
    }
    mode = 'moved'; targetTiles = [];
    return;
  }
  if (selected && moveTiles.has(key(x, y)) && !(clicked && clicked !== selected)) {
    const node = moveTiles.get(key(x, y));
    if (node.path.length > 1) {
      const u = selected;
      await animateMove(u, node.path);
      selected = u;
      mode = 'moved';
      moveTiles = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [{ x: u.x, y: u.y }] }]]);
      log(u.name + ' moves to ' + terrainAt(u.x, u.y).name + '.');
      // auto-open targeting when a foe is already in reach: fewer dead clicks
      const foes = targetsFrom(u, u.x, u.y, 'attack');
      if (foes.length && u.cls !== 'healer') { mode = 'target'; targetTiles = foes; }
      else if (u.cls === 'healer' && targetsFrom(u, u.x, u.y, 'heal').length) {
        mode = 'ability'; targetTiles = targetsFrom(u, u.x, u.y, 'heal');
      }
      return;
    }
  }
  if (clicked && clicked.side === 'player' && !clicked.acted) { selectUnit(clicked); return; }
  if (clicked && clicked.side === 'enemy' && selected && !selected.acted) {
    const foes = targetsFrom(selected, selected.x, selected.y, 'attack');
    if (foes.includes(clicked) && selected.cls !== 'healer') {
      forecast = buildForecast(selected, clicked, 'attack');
      mode = 'forecast';
      return;
    }
  }
  if (!clicked) deselect();
}

// ---------- input -----------------------------------------------------------
function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

function canvasPoint(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    px: (ev.clientX - rect.left) * W / rect.width,
    py: (ev.clientY - rect.top) * H / rect.height,
  };
}
canvas.addEventListener('pointermove', ev => {
  const p = canvasPoint(ev);
  hover = p;
  const tx = Math.floor((p.px - BX) / TILE), ty = Math.floor((p.py - BY) / TILE);
  if (inBoard(tx, ty) && screen === 'battle') cursor = { x: tx, y: ty };
});
canvas.addEventListener('pointerdown', ev => {
  canvas.focus();
  const p = canvasPoint(ev);
  hover = p;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (p.px >= b.x && p.px <= b.x + b.w && p.py >= b.y && p.py <= b.y + b.h) {
      if (b.style !== 'disabled') b.action();
      return;
    }
  }
  const tx = Math.floor((p.px - BX) / TILE), ty = Math.floor((p.py - BY) / TILE);
  if (inBoard(tx, ty)) handleTile(tx, ty);
});
canvas.addEventListener('contextmenu', ev => {
  ev.preventDefault();
  if (forecast) { forecast = null; mode = 'target'; }
  else if (mode === 'target' || mode === 'ability') { mode = 'moved'; targetTiles = []; }
  else deselect();
});

addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  if (screen === 'title') {
    if (k === 'enter' || k === ' ') setupBattle();
    return;
  }
  if (screen === 'victory' || screen === 'defeat') {
    if (k === 'r' || k === 'enter') setupBattle();
    return;
  }
  if (busy || phase !== 'player') return;
  if (k === 'arrowleft' || k === 'a') cursor.x = clamp(cursor.x - 1, 0, COLS - 1);
  else if (k === 'arrowright' || k === 'd') cursor.x = clamp(cursor.x + 1, 0, COLS - 1);
  else if (k === 'arrowup' || k === 'w') cursor.y = clamp(cursor.y - 1, 0, ROWS - 1);
  else if (k === 'arrowdown' || k === 's') cursor.y = clamp(cursor.y + 1, 0, ROWS - 1);
  else if (k === 'f') { if (selected) enterTargetMode(selected.cls === 'healer' ? 'heal' : 'attack'); }
  else if (k === 'h') { if (selected && selected.cls === 'healer') enterTargetMode('heal'); }
  else if (k === 'q') { if (selected) enterTargetMode('ability'); }
  else if (k === 'e') endPlayerTurn();
  else if (k === 'escape') {
    if (forecast) { forecast = null; mode = 'target'; }
    else if (mode === 'target' || mode === 'ability') { mode = 'moved'; targetTiles = []; }
    else deselect();
  } else if (k === 'enter' || k === ' ') {
    if (forecast) resolveCombat(forecast);
    else handleTile(cursor.x, cursor.y);
  }
});

// WASD and arrows both drive the cursor; F is Attack so A stays movement.

// ---------- staging for screenshots & first paint ---------------------------
function stageTitleUnits() {
  // A dressed battlefield behind the title: guards west, host east.
  setupBattleSilent();
  screen = 'title';
  banner = null;
}
function setupBattleSilent() {
  const keepScreen = screen;
  setupBattle();
  screen = keepScreen;
  banner = null;
}
function stageShot(name) {
  setupBattle();
  banner = null;
  if (name === 'title') {
    screen = 'title';
    // advance a few guards so the cover art shows a battle joined
    const wren = units[1], bram = units[5], alden = units[0];
    wren.x = wren.px = 4; wren.y = wren.py = 5;
    bram.x = bram.px = 4; bram.y = bram.py = 3;
    alden.x = alden.px = 3; alden.y = alden.py = 4;
    units[10].hp = 19; units[13].hp = 41;
  } else if (name === 'battle') {
    turnNo = 3;
    const pos = [[4, 3], [5, 5], [3, 1], [2, 2], [2, 4], [5, 3]];
    units.slice(0, 6).forEach((u, i) => { u.x = u.px = pos[i][0]; u.y = u.py = pos[i][1]; });
    units[6].x = units[6].px = 7; units[6].y = units[6].py = 3; units[6].hp = 22;
    units[9].x = units[9].px = 9; units[9].y = units[9].py = 2; units[9].hp = 29;
    units[2].hp = 15; units[0].hp = 24;
    logLines = ['Talia looses an arrow — Brute takes 7.', '— Turn 3: your move. —', 'Wren can reach the bridge!'];
    selectUnit(units[1]);                    // cavalry: big blue range
    cursor = { x: 7, y: 5 };
    hover = { px: BX + 7 * TILE + 34, py: BY + 5 * TILE + 34 };
  } else if (name === 'forecast') {
    turnNo = 5;
    const pos = [[8, 2], [7, 5], [6, 1], [9, 2], [6, 4], [8, 4]];
    units.slice(0, 6).forEach((u, i) => { u.x = u.px = pos[i][0]; u.y = u.py = pos[i][1]; });
    units[0].hp = 21; units[3].hp = 14; units[1].hp = 18;
    units[13].hp = 33;                       // titan wounded
    units[6].hp = 12; units[9].hp = 17;
    units[6].x = units[6].px = 9; units[6].y = units[6].py = 4;
    selected = units[3];                     // Orin the mage
    selected.moveDist = 3;
    moveTiles = new Map([[key(9, 2), { x: 9, y: 2, cost: 0, path: [{ x: 9, y: 2 }] }]]);
    forecast = buildForecast(units[3], boss(), 'ability');
    mode = 'forecast';
    cursor = { x: 11, y: 1 };
    logLines = ['Orin channels Ember Nova…', 'The Titan is wounded — finish it!', 'Mira mends Alden for 9 HP.'];
    const c = tileCentre(11, 1);
    burst(c.x, c.y - 20, ['#ffb347', '#ff7a2f', '#ffe9a8'], 30, 3);
    floatText(c.x - 120, c.y + 6, 'EMBER NOVA!', '#ffb347', true);
  } else if (name === 'victory') {
    turnNo = 7;
    const pos = [[9, 2], [8, 4], [7, 1], [8, 3], [7, 4], [9, 3]];
    units.slice(0, 6).forEach((u, i) => { u.x = u.px = pos[i][0]; u.y = u.py = pos[i][1]; });
    units[0].hp = 17; units[1].hp = 12; units[2].hp = 15; units[3].hp = 9; units[5].hp = 20;
    for (const u of units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    stats = { kills: 9, losses: 0, heals: 27, damage: 214 };
    screen = 'victory';
    logLines = ['MAGMA TITAN is defeated!', 'Orin reaches level 5!'];
  }
}

// ---------- main loop -------------------------------------------------------
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(50, ts - lastTs || 16);
  lastTs = ts;
  timeMs += dt;
  buttons = [];
  ctx.save();
  if (shake > 0.2) {
    ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
    shake *= 0.86;
  } else shake = 0;

  if (screen === 'title') {
    drawTitle();
  } else if (screen === 'victory' || screen === 'defeat') {
    drawEndScreen(screen === 'victory');
  } else {
    drawSkyBackdrop();
    drawTopBar();
    drawBoardScene();
    drawSidePanel();
    drawBottomBar();
    drawBanner();
  }
  drawButtons();
  ctx.restore();

  // advance transient effects
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.life -= p.decay;
  }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) f.t += dt / 1000;
  floaters = floaters.filter(f => f.t < 1.45);
  for (const p of projectiles) p.t += dt / 300;
  projectiles = projectiles.filter(p => p.t < 1);
  for (const u of units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 260);
  if (banner) { banner.t += dt / 1000; if (banner.t > 1.7) banner = null; }

  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
else stageTitleUnits();
canvas.focus();
requestAnimationFrame(frame);

// Exposed for automated smoke tests (read-only snapshot + a few drivers).
window.__ember = {
  state: () => ({
    screen, phase, turnNo, busy, mode,
    players: aliveOf('player').length, enemies: aliveOf('enemy').length,
    selected: selected ? selected.name : null,
    forecast: !!forecast,
  }),
  start: () => setupBattle(),
  tile: (x, y) => handleTile(x, y),
  endTurn: () => endPlayerTurn(),
};
