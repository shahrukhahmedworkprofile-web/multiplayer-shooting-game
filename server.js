const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { WebSocketServer } = require('ws');
const engine = require('./public/js/maps/engine.js');
const make_world = name => engine(require(`./public/js/maps/${['desert', 'snow', 'forest'].includes(name) ? name : 'town'}/layout.js`));
const port = process.env.PORT || 3000;
const rooms = new Map();
const damage = { Pistol: 14, Rifle: 12, Shotgun: 9, SMG: 8, Sniper: 70, M16: 11, LMG: 32 };
// magazine, reload time and fire delay: normal, then with a kit. keep in step with public/js/config.js
const ammo_rules = { Pistol: [[7, 1100, 300], [14, 700, 220]], Rifle: [[15, 2000, 130], [25, 1400, 130]], Shotgun: [[5, 2500, 900], [9, 2500, 900]], SMG: [[35, 1700, 80], [50, 1100, 80]], Sniper: [[3, 2800, 1500], [5, 1800, 1500]], M16: [[60, 3200, 110], [90, 2400, 110]], LMG: [[8, 3000, 480], [12, 2000, 480]] };
const rule = (player, gun) => ammo_rules[gun][player.kits.includes(gun) ? 1 : 0];

const server = http.createServer((request, response) => {
  const root = path.join(__dirname, 'public');
  const url_path = request.url.split('?')[0];
  const file = path.join(root, url_path === '/' ? 'index.html' : path.normalize(url_path));
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain' });
  fs.createReadStream(file).pipe(response);
});

const send = (player, data) => player.socket.readyState === 1 && player.socket.send(JSON.stringify(data));
const broadcast = (room, data) => room.players.forEach(p => send(p, data));
const lobby = room => { const people = room.players.filter(p => !p.bot); people.forEach(p => send(p, { type: 'lobby', code: room.code, playing: room.playing, is_host: people[0] === p, names: people.map(o => o.name), my_id: p.id, members: people.map(o => ({ id: o.id, name: o.name, ready: !!o.is_ready })) })); };

const levels = { easy: [0.2, 1200, 1100, 6], normal: [0.35, 700, 600, 9], hard: [0.55, 350, 350, 11] };
function free_spot(world) {
  let x, z;
  do { x = Math.random() * 320 - 160; z = Math.random() * 320 - 160;   } while (world.river_gap(x, z) < 10 || world.bridges.some(b => Math.abs(x - b.x) < 6 && Math.abs(z - b.z) < 14) || world.hit(x, 0, z, 1.2, 2) || world.houses.some(h => Math.abs(x - h.x) < 10 && Math.abs(z - h.z) < 10));
  return { x, z };
}

function start_match(room, options) {
  room.players.forEach(p => p.is_ready = false);
  const world = room.world = make_world(options.map);
  room.level = options.bots === 'none' ? null : levels[options.bots] || levels.normal;
  room.playing = true;
  room.began = Date.now();
  room.match = (room.match || 0) + 1;
  room.storm = room.match % 2 === 0; // every second match is a storm
  room.hard = options.bots === 'hard';
  const names = ['Arif','Maya','Leo','Nadia','Omar','Sofia','Rayan','Zara','Ethan','Priya','Lucas','Hana','Imran','Elena','Kai','Tania','Marco','Aisha','Noah','Ivy'].sort(() => Math.random() - 0.5);
  room.players = room.players.filter(p => !p.bot);
  for (let i = 1; room.level && room.players.length < 20; i++) room.players.push({ id: next_id++, bot: true, name: names[i - 1], avatar: i % 7, socket: { send() {} } });
  room.radius = 245;
  room.next_item = 1000;
  const types = ['Rifle', 'SMG', 'Medkit', 'Shotgun', 'Pistol', 'Armour', 'Sniper', 'Bomb', 'PistolKit', 'SMGKit', 'RifleKit', 'ShotgunKit', 'SniperKit'];
  // most items sit inside buildings, one per floor, and only a few outside
  room.items = [];
  const place = (type, x, y, z) => room.items.push({ id: room.items.length, type, x, y, z });
  const rare_guns = ['M16', 'LMG'], rare_kits = ['M16Kit', 'LMGKit'];
  world.houses.forEach(h => {
    const spawned_rare = new Set();
    for (let level = 0; level < h.stories + (h.roof ? 1 : 0); level++) for (const side of [-1, 1]) {
      let type = level === 0 && side < 0 ? 'Medkit' : types[Math.floor(Math.random() * types.length)];
      if (!(level === 0 && side < 0) && Math.random() < 0.12) {
        const has_gun = rare_guns.some(g => spawned_rare.has(g));
        const pool = [
          ...(has_gun ? [] : rare_guns),
          ...rare_kits.filter(k => !spawned_rare.has(k.replace('Kit', '')))
        ];
        if (pool.length) { type = pool[Math.floor(Math.random() * pool.length)]; spawned_rare.add(type); }
      }
      place(type, h.x + side * 2.5, level * world.floor_height, h.z - 2);
    }
  });
  [...types, 'Medkit', 'Medkit', 'Rifle', 'SMG', 'Armour', ...(room.level ? ['Pistol', 'SMG', 'Rifle', 'Shotgun', 'Pistol', 'SMG', 'Rifle', 'Pistol', 'SMG', 'Rifle', 'Shotgun', 'SMG', 'Rifle', 'Pistol'] : [])].forEach(type => room.items.push({ id: room.items.length, type, y: 0, ...free_spot(world) }));
  room.players.forEach(p => Object.assign(p, free_spot(world), { spectator: false, down: 0, seq: 0, used: {}, reloading: null, health: 100, alive: true, kills: 0, victims: [], y: 0, stance: 0, car: null, gun: null, owned: [], kits: [], armour: 0, bombs: 0, meds: 0, peak: 0, moved: Date.now(), fired: 0 }));
  room.grace = Date.now() + 15000;
  // park cars clear of walls, trees, items, players and each other
  room.cars = [];
  for (let id = 0; id < 12; id++) {
    let car;
    do car = { id, angle: Math.random() * 6.28, driver: null, ...free_spot(world) };
    while (world.car_walls(car) || room.cars.some(c => world.car_touches(car, c)) || [...room.items, ...room.players].some(o => world.in_car(car, o.x, o.z, 0.6)));
    room.cars.push(car);
  }
  if (room.hard) for (let i = 0; i < 4; i++) room.items.push({ id: room.items.length, type: 'Sniper', y: 0, ...free_spot(world) });
  room.next_drop = Date.now() + 45000;
  room.items.forEach(rate);
  // exactly four lightning strikes in a storm, spread over the first three minutes
  room.thunder = room.storm ? [0, 1, 2, 3].map(i => Date.now() + 20000 + i * 40000 + Math.random() * 25000) : [];
  Object.assign(room, { phase: 1, shrinking: false, clock: 30, target: 160 });
  room.players.filter(p => p.bot).forEach(p => Object.assign(p, { angle: 0, goal: null, target: null, skip: new Set(), route: null, post: null, stuck: 0 }));
  room.players.forEach(p => send(p, { type: 'start', passed: (Date.now() - room.began) / 1000, storm: room.storm, broken: broken(room.world), token: p.token, id: p.id, x: p.x, z: p.z, items: room.items, cars: room.cars, map: world.name }));
}

function check_winner(room) {
  const field = room.players.filter(p => !p.spectator), alive = field.filter(p => p.alive);
  if (!room.playing || (field.length === 1 ? alive.length : alive.length > 1 && alive.some(p => !p.bot))) return;
  if (!room.reveal && field.length > 1 && alive.length && alive.every(p => p.bot)) {
    const lost = room.last_dead, killer = alive.find(p => p.id === lost?.killer) || alive[0];
    alive.forEach(p => Object.assign(p, { moving: false, sprint: false }));
    room.reveal = setTimeout(() => { room.reveal = 'done'; check_winner(room); }, 8000);
    return broadcast(room, { type: 'reveal', id: killer.id, name: killer.name, direct: killer.id === lost?.killer });
  }
  if (room.reveal && room.reveal !== 'done') return;
  room.reveal = null;
  room.playing = false;
  const scores = field.map(p => `${p.name} ${p.kills || 0}`).join(', ');
  broadcast(room, { type: 'over', survivors: alive.map(p => p.id), scores, victims: Object.fromEntries(field.map(p => [p.id, p.victims || []])), kills: Object.fromEntries(field.map(p => [p.id, p.kills || 0])), board: field.map(p => [p.name, p.kills || 0]).sort((a, b) => b[1] - a[1]), winner_id: alive[0]?.id, winner: alive.length === 1 ? alive[0].name : 'none, all players were eliminated' });
  room.players = room.players.filter(p => !p.bot);
  lobby(room);
}

function hurt(room, victim, amount, attacker, cause = 'was caught by the circle', pierce = false, headshot = false) {
  if (!victim.alive || room.reveal) return;
  const absorbed = attacker === null || attacker === undefined || pierce ? 0 : Math.min(victim.armour, amount);
  victim.armour -= absorbed;
  victim.health -= amount - absorbed;
  if (attacker) send(victim, { type: 'hurt', x: attacker.x, z: attacker.z });
  if (attacker && !attacker.bot) send(attacker, { type: 'hit', x: victim.x, y: victim.y, z: victim.z, amount: Math.round(amount) });
  if (attacker && victim.bot) victim.lead = { x: attacker.x, z: attacker.z, until: Date.now() + 6000 };
  if (victim.health > 0) return;
  victim.health = 0;
  victim.alive = false;
  if (!victim.bot) Object.assign(room, { last_dead: victim }), victim.killer = attacker?.id;
  victim.down = 0;
  const ride = room.cars.find(c => c.id === victim.car);
  leave_car(room, victim);
  if (ride) {
    // throw the body clear of the car, to the first free spot beside it
    const open = [1.6, -1.6, 0.8, -0.8, 3.14, 0].map(turn => ({ x: ride.x + Math.sin(ride.angle + turn) * 3.8, z: ride.z + Math.cos(ride.angle + turn) * 3.8 }))
      .find(at => !room.world.hit(at.x, 0.4, at.z, 0.4, 1) && !room.world.in_car(ride, at.x, at.z, 0.4));
    Object.assign(victim, open || { x: victim.x, z: victim.z }, { y: 0 });
    broadcast(room, { type: 'thrown', id: victim.id, from: { x: ride.x, z: ride.z }, x: victim.x, z: victim.z });
  }
  drop_loot(room, victim);
  broadcast(room, { type: 'feed', killer: attacker?.name, victim: victim.name, text: attacker ? `${attacker.name} ${headshot ? 'head shot' : 'killed'} ${victim.name}` : `${victim.name} ${cause}`, headshot: !!headshot });
  if (attacker) { attacker.kills++; attacker.victims?.push(victim.name); }
  send(victim, { type: 'killed', by: attacker?.name, by_id: attacker?.id });
}

function drop_loot(room, p) {
  const loot = [...p.owned, ...p.kits.map(k => `${k}Kit`), ...Array(p.meds).fill('Medkit'), ...Array(p.bombs).fill('Bomb'), ...(p.armour > 0 ? ['Armour'] : [])];
  const y = room.world.ground(p.x, p.y, p.z);
  loot.forEach((type, i) => {
    let x = p.x + Math.cos(i * 2.4) * 1.5, z = p.z + Math.sin(i * 2.4) * 1.5;
    if (room.world.hit(x, y + 0.4, z, 0.3, 1)) ({ x, z } = p);
    const item = { id: room.next_item++, type, x, y, z, vest: type === 'Armour' ? p.vest : undefined };
    room.items.push(item);
    broadcast(room, { type: 'added', death: true, item });
  });
}

// move a player from the server side. seq makes the server ignore moves sent before the player heard about it
function place(player, spot) {
  Object.assign(player, spot, { seq: player.seq + 1, moved: Date.now() });
  send(player, { type: 'correct', seq: player.seq, x: player.x, y: player.y, z: player.z, car: player.car, down: !!player.down });
}

// no flying: a player can rise at most one jump above what they stand on
function climbable(room, player, data) {
  const y = Math.max(-1.7, Math.min(200, Number(data.y) || 0));
  return y > player.y && y > room.world.ground(data.x, player.y + 0.6, data.z) + 2.2 ? player.y : y;
}

const doors = [[-1.9, 0], [1.9, 0], [0, -2.7], [0, 2.7], [-1.9, -1.6], [1.9, -1.6], [-1.9, 1.6], [1.9, 1.6]];
// puts the player next to the car. returns false when there is no room to get out
function leave_car(room, player) {
  const car = room.cars.find(c => c.id === player.car);
  if (!car) return true;
  const spot = room.world.beside(car, room.cars, doors);
  if (!spot && player.alive) return false;
  car.driver = null;
  player.car = null;
  place(player, { ...spot, y: 0 });
  return true;
}

// a moving car pushes people aside. a fast one also hurts them and knocks them down
function ram(room, driver, car, speed, now) {
  room.players.forEach(p => {
    if (p === driver || !p.alive || p.car !== null || p.y > 1.4 || !room.world.in_car(car, p.x, p.z, 0.4)) return;
    const side = (p.x - car.x) * Math.cos(car.angle) - (p.z - car.z) * Math.sin(car.angle) < 0 ? -1 : 1;
    const ahead = (p.x - car.x) * Math.sin(car.angle) + (p.z - car.z) * Math.cos(car.angle);
    const spot = room.world.beside(car, room.cars, [[side * 2.1, ahead], [-side * 2.1, ahead], [side * 2.1, 0], [-side * 2.1, 0], [0, 3], [0, -3]]);
    const hard = speed > 6 && now - (p.rammed || 0) > 1000;
    if (hard) Object.assign(p, { rammed: now, down: now, stance: 2, moving: false });
    if (spot || hard) place(p, spot || {});
    if (hard) hurt(room, p, Math.min(100, Math.round(speed * 4)), driver);
  });
  check_winner(room);
}

function smoke(room, thrower, x, y, z) {
  const hit = new Set(), end = Date.now() + 1000;
  const timer = setInterval(() => {
    if (!room.playing || Date.now() > end) return clearInterval(timer);
    room.players.forEach(p => {
      const d = Math.hypot(p.x - x, p.z - z);
      if (!p.alive || hit.has(p) || d > 8 || Math.abs(p.y - y) > 5 || !clear(room, { x, y: y - 1, z }, p)) return;
      hit.add(p);
      hurt(room, p, Math.round(60 - 25 * d / 8), p === thrower ? null : thrower, undefined, true);
    });
    check_winner(room);
  }, 200);
}

function supply_drop(room) {
  const max_r = Math.max(8, (room.radius || 100) - 12);
  let spot = free_spot(room.world);
  for (let tries = 0; tries < 40 && Math.hypot(spot.x, spot.z) > max_r; tries++) spot = free_spot(room.world);
  if (Math.hypot(spot.x, spot.z) > max_r) { const a = Math.random() * 6.283, r = Math.random() * max_r * 0.7; spot = { x: Math.cos(a) * r, z: Math.sin(a) * r }; }
  const { x, z } = spot;
  const bonus = Math.random() < 0.5 ? 'M16' : 'LMG';
  broadcast(room, { type: 'drop', x, z });
  setTimeout(() => room.playing && ['Sniper', bonus, `${bonus}Kit`, 'Armour', 'Medkit'].forEach((type, i) => {
    const item = { id: room.next_item++, type, x: x + (i % 2) * 1.6, y: 0, z: z + Math.floor(i / 2) * 1.6 };
    if (type !== 'Medkit' && type !== 'Armour') item.rarity = damage[type] ? 2 : undefined;
    room.items.push(item);
    broadcast(room, { type: 'added', item });
  }), 6000);
}

// guns come as common, rare (+10% damage) or gold (+25%)
function rate(item) {
  const roll = Math.random();
  if (damage[item.type] && item.rarity === undefined) item.rarity = roll > 0.92 ? 2 : roll > 0.7 ? 1 : 0;
}
const boost = (player, gun) => [1, 1.1, 1.25][player.rarity?.[gun] || 0];

function shatter(room, x, y, z, reach) {
  room.world.glass.forEach((g, i) => {
    if (g.broken || Math.hypot(x - g.x, z - g.z) > reach || y < g.y - reach / 3 || y > g.y + g.h + reach / 3) return;
    g.broken = true;
    broadcast(room, { type: 'glass', index: i });
  });
}
const broken = world => world.glass.flatMap((g, i) => g.broken ? [i] : []);

// hidden enemies are not sent, so a modified browser cannot draw them through walls
function visible_to(room, viewer, p) {
  if (p === viewer || !viewer.alive || !p.alive || p.car !== null && p.car !== undefined) return true;
  if (Math.hypot(p.x - viewer.x, p.z - viewer.z) < 40 || Date.now() - (p.fired || 0) < 3000) return true;
  const seen = (viewer.seen_until ||= {});
  if (seen[p.id] > Date.now()) return true;
  if ((room.tick_count + p.id) % 5 === 0 && clear(room, viewer, p)) seen[p.id] = Date.now() + 1500;
  return seen[p.id] > Date.now();
}

// line of sight from a to b, blocked by walls and by cars
function clear(room, a, b, through_glass) {
  const { world } = room, eye = [1.5, 1, 0.35][a.stance || 0];
  const cars = room.cars.filter(c => c.id !== a.car && c.id !== b.car && !world.in_car(c, a.x, a.z));
  return [[0.9, 1.6], [0.6, 1.1], [0.3]][b.stance || 0].some(h => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y + h - a.y - eye, b.z - a.z) / 0.15);
    for (let i = 1; i < n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + eye + (b.y + h - a.y - eye) * i / n, z = a.z + (b.z - a.z) * i / n;
      if (world.hit(x, y, z, 0, 0.01, through_glass) || world.car_at(cars, x, y, z, 0, 1.15)) return false;
    }
    return true;
  });
}
const bot_think = require('./server/bots.js')({ hurt, pick, clear, broadcast, damage, break_window });
// breaks the first intact window between a shooter and the target
function break_window(room, a, b) {
  const eye = [1.5, 1, 0.35][a.stance || 0], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15);
  for (let i = 1; i < n; i++) {
    const x = a.x + (b.x - a.x) * i / n, y = a.y + eye + (b.y + 1.2 - a.y - eye) * i / n, z = a.z + (b.z - a.z) * i / n;
    const index = room.world.glass.findIndex(g => !g.broken && Math.abs(x - g.x) < g.w / 2 && Math.abs(z - g.z) < g.d / 2 && y > g.y && y < g.y + g.h);
    if (index < 0) continue;
    room.world.glass[index].broken = true;
    broadcast(room, { type: 'glass', index });
    return [x, y, z];
  }
}
function pick(room, player, data) {
      const item = room.items.find(i => i.id === data.item_id);
      if (!item || Math.hypot(item.x - player.x, item.z - player.z) > 2.5 || Math.abs(item.y - player.y) > 1.5) return;
      let dropped = null;
      if (item.type === 'Medkit') {
        if (player.meds >= 6) return;
        player.meds++;
      } else if (item.type === 'Armour') {
        if (player.armour >= 50) return;
        player.armour = 50;
        player.vest = item.vest ?? item.id % 5;
      } else if (item.type === 'Bomb') {
        if (player.bombs >= 3) return;
        player.bombs++;
      } else if (item.type.endsWith('Kit')) {
        const gun = item.type.slice(0, -3);
        if (player.kits.includes(gun)) return;
        if (player.kits.length >= 2) {
          if (!data.swap) return;
          const i = player.kits.findIndex(k => k !== player.gun);
          dropped = player.kits.splice(i, 1)[0] + 'Kit';
        }
        player.kits.push(gun);
      } else {
        if (!player.owned.includes(item.type)) (player.rarity ||= {})[item.type] = item.rarity || 0;
        if (player.owned.includes(item.type)) return;
        if (player.owned.length >= 4) {
          if (!data.swap) return;
          dropped = player.gun;
          player.owned[player.owned.indexOf(player.gun)] = item.type;
          player.gun = item.type;
        } else player.owned.push(item.type);
        if (!player.gun) player.gun = item.type;
      }
      room.items.splice(room.items.indexOf(item), 1);
      broadcast(room, { type: 'picked', item_id: item.id, id: player.id, item_type: item.type, swapped: dropped && item.type });
      if (dropped) {
        const spare = { id: room.next_item++, type: dropped, rarity: player.rarity?.[dropped] || 0, x: item.x, y: item.y, z: item.z };
        room.items.push(spare);
        broadcast(room, { type: 'added', item: spare });
      }
}
let next_id = 1;
new WebSocketServer({ server, maxPayload: 4096 }).on('connection', socket => {
  let player = { id: next_id++, socket, alive: false, token: require('crypto').randomUUID() };
  let room = null;
  socket.on('message', raw => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data) return;
    if (data.type === 'join' && !room) {
      const code = String(data.code || 'ROOM1').toUpperCase().slice(0, 8);
      player.name = String(data.name || 'Soldier').slice(0, 12);
      if (!data.create && !rooms.has(code)) return send(player, { type: 'error', text: `No group with code ${code}` });
      if (!rooms.has(code)) rooms.set(code, { code, players: [], playing: false });
      room = rooms.get(code);
      player.avatar = [0, 1, 2, 3, 4, 5, 6].includes(data.avatar) ? data.avatar : 0;
      if (room.players.filter(p => !p.bot).length >= 20) { room = null; return send(player, { type: 'error', text: 'That group is full (20 players)' }); }
      room.players.push(player);
      lobby(room);
      if (room.playing) {
        Object.assign(player, { spectator: true, alive: false });
        send(player, { type: 'start', passed: (Date.now() - room.began) / 1000, storm: room.storm, broken: broken(room.world), spectator: true, id: player.id, x: 0, z: 0, items: room.items, cars: room.cars, map: room.world.name });
      }
      return;
    }
    if (data.type === 'rejoin' && !room) {
      const found = rooms.get(String(data.code)), old = found?.playing && found.players.find(p => p.token === data.token && p.away);
      if (!old) return send(player, { type: 'error', text: 'The match can no longer be rejoined' });
      player = old; room = found;
      Object.assign(player, { socket, away: 0, seq: 0, used: {}, reloading: null });
      return send(player, { type: 'start', passed: (Date.now() - room.began) / 1000, storm: room.storm, broken: broken(room.world), token: player.token, id: player.id, x: player.x, y: player.y, z: player.z, items: room.items, cars: room.cars, map: room.world.name });
    }
    if (!room) return;
    if (data.type === 'avatar' && !room.playing && [0, 1, 2, 3, 4, 5, 6].includes(data.avatar)) player.avatar = data.avatar;
    if (data.type === 'start' && !room.playing && room.players[0] === player) start_match(room, data);
    if (data.type === 'ready' && !room.playing) {
      player.is_ready = !!data.ready;
      return lobby(room);
    }
    if (!room.playing || !player.alive) return;
    if (data.type === 'stand') player.down = 0;
    if (data.type === 'reload' && ammo_rules[data.gun]) player.reloading = { gun: data.gun, until: Date.now() + rule(player, data.gun)[1] * 0.8 };
    if (data.type === 'move' && data.seq === player.seq && [data.x, data.z, data.angle].every(Number.isFinite)) {
      // riding a zip line: being near the cable means this is not a fall or a wall
      player.zip = Number.isInteger(data.zip) ? data.zip : null;
      player.zp = player.zip === null ? null : Number(data.zp) || 0;
      const zipping = player.zip !== null && room.world.ziplines.some(({ a, b }) => {
        const t = Math.max(0, Math.min(1, ((data.x - a.x) * (b.x - a.x) + (data.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
        return Math.hypot(data.x - a.x - (b.x - a.x) * t, data.z - a.z - (b.z - a.z) * t) < 3;
      });
      if (zipping) player.peak = Number(data.y) || 0;
      if (!zipping && player.car === null && room.world.hit(data.x, (Number(data.y) || 0) + 0.9, data.z, 0, 0.5)) Object.assign(data, { x: player.x, z: player.z });
      // a knocked down player stays where the car left them
      if (player.down) Object.assign(data, { x: player.x, y: player.y, z: player.z, stance: 2, moving: false });
      const now = Date.now();
      if (Math.hypot(data.x - player.x, data.z - player.z) > (player.car === null ? 12 : 32) * (now - player.moved) / 1000 + 1.5) return send(player, { type: 'correct', seq: player.seq, x: player.x, y: player.y, z: player.z, car: player.car, down: !!player.down });
      const speed = Math.hypot(data.x - player.x, data.z - player.z) / Math.max(0.05, (now - player.moved) / 1000);
      player.moved = now;
      Object.assign(player, { x: data.x, z: data.z, angle: data.angle, pitch: Number(data.pitch) || 0, y: climbable(room, player, data), stance: [0, 1, 2].includes(data.stance) ? data.stance : 0, moving: !!data.moving, sprint: !!data.sprint, ready: !!data.ready });
      if (player.owned.includes(data.gun)) player.gun = data.gun;
      if (player.reloading && player.reloading.gun !== player.gun) player.reloading = null;
      const car = room.cars.find(c => c.id === player.car);
      if (car) Object.assign(car, { x: player.x, z: player.z, angle: Number(data.heading) || 0 });
      if (car && speed > 0.5) ram(room, player, car, speed, now);
      player.peak = Math.max(player.peak, player.y);
      if (player.y - room.world.ground(player.x, player.y, player.z) < 0.15) {
        const drop = player.peak - player.y;
        player.peak = player.y;
        if (drop > 10) { hurt(room, player, (drop - 10) * 5, null, 'fell too far'); check_winner(room); }
      }
    }
    if (data.type === 'shot' && room.world?.swimming(player.x, player.y, player.z)) return;
    if (data.type === 'shot' && !player.down && player.car === null && Array.isArray(data.hits)) {
      if (player.owned.includes(data.gun)) player.gun = data.gun;
      if (!player.gun) return;
      const [mag, , delay] = rule(player, player.gun);
      // allow a short burst (shots often arrive bunched), while keeping the average fire rate limited
      const clock = Math.max(player.fired || 0, Date.now() - delay * 3);
      if (clock > Date.now()) return;
      if (player.reloading?.gun === player.gun && Date.now() >= player.reloading.until) { player.used[player.gun] = 0; player.reloading = null; }
      if ((player.used[player.gun] || 0) >= mag) return;
      player.used[player.gun] = (player.used[player.gun] || 0) + 1;
      const ends = Array.isArray(data.ends) ? data.ends.slice(0, 8).filter(e => Array.isArray(e) && e.every(Number.isFinite)) : [];
      player.fired = clock + delay * 0.85;
      broadcast(room, { type: 'shot', id: player.id, gun: player.gun, flesh: data.hits.length > 0, ends });
      data.hits.slice(0, player.gun === 'Shotgun' ? 8 : 1).forEach(hit => {
        const id = hit?.id;
        const victim = room.players.find(p => p.id === id && p !== player);
        const range = { Pistol: 40, SMG: 35, Rifle: 70, Sniper: 180, Shotgun: player.kits.includes('Shotgun') ? 24 : 18, M16: player.kits.includes('M16') ? 100 : 85, LMG: player.kits.includes('LMG') ? 145 : 125 }[player.gun];
        if (!victim || Math.hypot(victim.x - player.x, victim.z - player.z) > range + 2 || !clear(room, player, victim)) return;
        // one of the bullets has to end at the victim, with some slack for lag
        const end = ends.find(([x, , z]) => Math.hypot(x - victim.x, z - victim.z) < 2.2);
        if (!end) return;
        // the shot has to go roughly where the shooter faces, and the server decides what is a head shot
        const turn = Math.atan2(victim.x - player.x, victim.z - player.z) - player.angle;
        if (Math.hypot(victim.x - player.x, victim.z - player.z) > 8 && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.7) return;
        hit.head = !!hit.head && end[1] > victim.y + [1.55, 1.05, 0.3][victim.stance || 0] - 0.15;
        const scoped = player.gun === 'Sniper' && hit.head;
        hurt(room, victim, scoped ? 90 : Math.round(damage[player.gun] * boost(player, player.gun) * (hit.head ? 2 : 1)), player, undefined, scoped, !!hit.head);
      });
      for (const [x, y, z] of ends) if ([x, y, z].every(Number.isFinite) && Math.hypot(x - player.x, z - player.z) < 185) shatter(room, x, y, z, 1.6);
      check_winner(room);
    }
    if (data.type === 'bomb' && !player.down && player.bombs > 0 && Number.isFinite(player.angle)) {
      player.bombs--;
      const from = { x: player.x, y: player.y + 1.5, z: player.z };
      const throwing = { angle: player.angle, pitch: player.pitch || 0, power: Math.max(1, Math.min(1.35, Number(data.power) || 1)) };
      const { x, y, z } = room.world.throw_to(from.x, from.y, from.z, throwing.angle, throwing.pitch, throwing.power);
      broadcast(room, { type: 'bomb', from, x, y, z, ...throwing });
      const match = room.match;
      setTimeout(() => room.playing && room.match === match && (shatter(room, x, y, z, 6), smoke(room, player, x, y, z)), 2000);
    }
    if (data.type === 'heal' && player.meds > 0 && player.health < 100) {
      player.meds--;
      player.health = Math.min(100, player.health + 25);
    }
    if (data.type === 'drive') {
      if (player.down) return;
      if (player.car !== null) return leave_car(room, player);
      const near = c => Math.hypot(c.x - player.x, c.z - player.z);
      const car = room.cars.filter(c => c.driver === null && near(c) < 4).sort((a, b) => near(a) - near(b))[0];
      if (car && player.y < 1) { car.driver = player.id; player.car = car.id; place(player, { x: car.x, y: 0, z: car.z }); }
    }
    if (data.type === 'pick') pick(room, player, data);
  });
  socket.on('close', () => {
    if (!room || player.socket !== socket) return;
    // someone who drops out of a running match has 30 seconds to come back
    if (room.playing && player.alive) {
      const gone = player, left = room, since = Date.now();
      gone.away = since;
      const car = left.cars.find(c => c.id === gone.car);
      if (car) car.driver = null, gone.car = null;
      return void setTimeout(() => {
        if (gone.away !== since || !left.players.includes(gone)) return;
        left.players.splice(left.players.indexOf(gone), 1);
        if (!left.players.some(p => !p.bot)) return rooms.delete(left.code);
        check_winner(left);
        lobby(left);
      }, 30000);
    }
    const car = room.playing && room.cars.find(c => c.id === player.car);
    if (car) car.driver = null;
    room.players.splice(room.players.indexOf(player), 1);
    if (!room.players.some(p => !p.bot)) return rooms.delete(room.code);
    check_winner(room);
    lobby(room);
  });
});

setInterval(() => rooms.forEach(room => {
  if (!room.playing) return;
  const world = room.world;
  room.clock -= 0.05;
  if (room.shrinking) room.radius = Math.max(room.target, room.radius - room.step);
  if (room.clock <= 0) {
    room.shrinking = !room.shrinking && room.radius > 8;
    room.clock = room.shrinking ? 20 : 25;
    if (room.shrinking) { room.target = [160, 95, 45, 10][Math.min(room.phase - 1, 3)]; room.step = (room.radius - room.target) / 400; room.phase++; }
  }
  const now = Date.now();
  if (now > room.next_drop) { room.next_drop = now + 60000; supply_drop(room); }
  room.players.forEach(p => { if (p.bot && p.alive && !room.reveal) bot_think(room, p, now); });
  room.players.forEach(p => { if (p.bot && p.alive && p.y > -0.8 && room.world.on_bridge(p.x, p.z)) p.y = room.world.lift(p.x, p.z); });
  room.players.forEach(p => { if (Math.hypot(p.x, p.z) > room.radius) hurt(room, p, 0.1 * room.phase, null); });
  // after dark, anyone without a gun is handed a pistol with a torch
  if (Date.now() - room.began > 180000) room.players.forEach(p => { if (p.alive && !p.gun) Object.assign(p, { gun: 'Pistol', owned: [...new Set([...(p.owned || []), 'Pistol'])] }); });
  room.tick_count = (room.tick_count || 0) + 1;
  if (room.thunder[0] < Date.now()) { room.thunder.shift(); broadcast(room, { type: 'thunder' }); }
  const all = room.players.filter(p => !p.spectator).map(({ socket, token, skip, used, route, post, ...p }) => p);
  for (const viewer of room.players.filter(p => !p.bot)) send(viewer, { type: 'snapshot', radius: room.radius, cars: room.cars, zone: `${room.shrinking ? 'Zone shrinking' : 'Next shrink in'} ${Math.max(0, Math.ceil(room.clock))}s`, players: all.map(o => {
    const p = room.players.find(q => q.id === o.id);
    return viewer.spectator || visible_to(room, viewer, p) ? o : { ...o, x: 0, y: 0, z: 0, hidden: true };
  }) });
  check_winner(room);
}), 50);

server.listen(port, '0.0.0.0', () => {
  console.log(`On this computer: http://localhost:${port}`);
  Object.values(os.networkInterfaces()).flat().filter(n => n.family === 'IPv4' && !n.internal)
    .forEach(n => console.log(`Share on your network: http://${n.address}:${port}`));
});
