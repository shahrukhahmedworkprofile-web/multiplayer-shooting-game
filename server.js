const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { WebSocketServer } = require('ws');
const engine = require('./public/js/maps/engine.js');
const make_world = name => engine(require(`./public/js/maps/${['desert', 'snow', 'forest'].includes(name) ? name : 'town'}/layout.js`));
const port = process.env.PORT || 3000;
const rooms = new Map();
const damage = { Pistol: 14, Rifle: 12, Shotgun: 9, SMG: 8, Sniper: 70 };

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
const lobby = room => { const people = room.players.filter(p => !p.bot); people.forEach(p => send(p, { type: 'lobby', code: room.code, playing: room.playing, is_host: people[0] === p, names: people.map(o => o.name) })); };

const levels = { easy: [0.2, 1200, 1100, 6], normal: [0.35, 700, 600, 9], hard: [0.55, 350, 350, 11] };
function free_spot(world) {
  let x, z;
  do { x = Math.random() * 320 - 160; z = Math.random() * 320 - 160;   } while (world.hit(x, 0, z, 1.2, 2) || world.houses.some(h => Math.abs(x - h.x) < 10 && Math.abs(z - h.z) < 10));
  return { x, z };
}

function start_match(room, options) {
  const world = room.world = make_world(options.map);
  room.level = options.bots === 'none' ? null : levels[options.bots] || levels.normal;
  room.playing = true;
  const names = ['Arif','Maya','Leo','Nadia','Omar','Sofia','Rayan','Zara','Ethan','Priya','Lucas','Hana','Imran','Elena','Kai','Tania','Marco','Aisha','Noah','Ivy'].sort(() => Math.random() - 0.5);
  room.players = room.players.filter(p => !p.bot);
  for (let i = 1; room.level && room.players.length < 20; i++) room.players.push({ id: next_id++, bot: true, name: names[i - 1], avatar: i % 7, socket: { send() {} } });
  room.radius = 245;
  room.next_item = 1000;
  const types = ['Rifle', 'SMG', 'Medkit', 'Shotgun', 'Pistol', 'Armour', 'Sniper', 'Bomb', 'PistolKit', 'SMGKit', 'RifleKit', 'ShotgunKit', 'SniperKit'];
  // most items sit inside buildings, one per floor, and only a few outside
  room.items = [];
  world.houses.forEach((h, i) => Array.from({ length: h.stories }, (_, n) => n).forEach(level => room.items.push({ id: room.items.length, type: types[(i * 5 + level) % types.length], x: h.x + (level % 3 - 1) * 2.5, y: level * world.floor_height, z: h.z - 2 })));
  [...types, 'Medkit', 'Medkit', 'Rifle', 'SMG', 'Armour', ...(room.level ? ['Pistol', 'SMG', 'Rifle', 'Shotgun', 'Pistol', 'SMG', 'Rifle', 'Pistol', 'SMG', 'Rifle', 'Shotgun', 'SMG', 'Rifle', 'Pistol'] : [])].forEach(type => room.items.push({ id: room.items.length, type, y: 0, ...free_spot(world) }));
  room.players.forEach(p => Object.assign(p, free_spot(world), { health: 100, alive: true, kills: 0, y: 0, stance: 0, car: null, gun: null, owned: [], kits: [], armour: 0, bombs: 0, meds: 0, peak: 0, moved: Date.now(), fired: 0 }));
  room.grace = Date.now() + 15000;
  room.cars = Array.from({ length: 12 }, (_, id) => ({ id, angle: Math.random() * 6.28, driver: null, ...free_spot(world) }));
  room.next_drop = Date.now() + 45000;
  Object.assign(room, { phase: 1, shrinking: false, clock: 30, target: 160 });
  room.players.filter(p => p.bot).forEach(p => Object.assign(p, { angle: 0, goal: null, target: null, skip: new Set() }));
  room.players.forEach(p => send(p, { type: 'start', id: p.id, x: p.x, z: p.z, items: room.items, cars: room.cars, map: world.name }));
}

function check_winner(room) {
  const alive = room.players.filter(p => p.alive);
  if (!room.playing || (room.players.length === 1 ? alive.length : alive.length > 1 && alive.some(p => !p.bot))) return;
  room.playing = false;
  const scores = room.players.map(p => `${p.name} ${p.kills || 0}`).join(', ');
  broadcast(room, { type: 'over', scores, kills: Object.fromEntries(room.players.map(p => [p.id, p.kills || 0])), board: room.players.map(p => [p.name, p.kills || 0]).sort((a, b) => b[1] - a[1]), winner_id: alive[0]?.id, winner: alive.length === 1 ? alive[0].name : 'none, all players were eliminated' });
  room.players = room.players.filter(p => !p.bot);
  lobby(room);
}

function hurt(room, victim, amount, attacker, cause = 'was caught by the circle', pierce = false) {
  if (!victim.alive) return;
  const absorbed = attacker === null || attacker === undefined || pierce ? 0 : Math.min(victim.armour, amount);
  victim.armour -= absorbed;
  victim.health -= amount - absorbed;
  if (attacker) send(victim, { type: 'hurt', x: attacker.x, z: attacker.z });
  if (attacker && !attacker.bot) send(attacker, { type: 'hit', x: victim.x, y: victim.y, z: victim.z, amount: Math.round(amount) });
  if (attacker && victim.bot) victim.lead = { x: attacker.x, z: attacker.z, until: Date.now() + 6000 };
  if (victim.health > 0) return;
  victim.health = 0;
  victim.alive = false;
  leave_car(room, victim);
  drop_loot(room, victim);
  broadcast(room, { type: 'feed', text: attacker ? `${attacker.name} eliminated ${victim.name}` : `${victim.name} ${cause}` });
  if (attacker) attacker.kills++;
  send(victim, { type: 'killed', by: attacker?.name, by_id: attacker?.id });
}

function drop_loot(room, p) {
  const loot = [...p.owned, ...p.kits.map(k => `${k}Kit`), ...Array(p.meds).fill('Medkit'), ...Array(p.bombs).fill('Bomb'), ...(p.armour > 0 ? ['Armour'] : [])];
  const y = room.world.ground(p.x, p.y, p.z);
  loot.forEach((type, i) => {
    let x = p.x + Math.cos(i * 2.4) * 1.5, z = p.z + Math.sin(i * 2.4) * 1.5;
    if (room.world.hit(x, y + 0.4, z, 0.3, 1)) ({ x, z } = p);
    const item = { id: room.next_item++, type, x, y, z };
    room.items.push(item);
    broadcast(room, { type: 'added', item });
  });
}

function leave_car(room, player) {
  const car = room.cars.find(c => c.id === player.car);
  if (car) car.driver = null;
  player.car = null;
}

function ram(room, driver, speed, now) {
  room.players.forEach(p => {
    if (p === driver || !p.alive || p.car !== null || p.y > 1.5 || now - (p.rammed || 0) < 1000 || Math.hypot(p.x - driver.x, p.z - driver.z) > 2.3) return;
    p.rammed = now;
    hurt(room, p, Math.min(100, Math.round(speed * 4)), driver);
  });
  check_winner(room);
}

function supply_drop(room) {
  const { x, z } = free_spot(room.world);
  broadcast(room, { type: 'drop', x, z });
  setTimeout(() => room.playing && ['Sniper', 'SniperKit', 'Armour', 'Medkit'].forEach((type, i) => {
    const item = { id: room.next_item++, type, x: x + (i % 2) * 1.6, y: 0, z: z + Math.floor(i / 2) * 1.6 };
    room.items.push(item);
    broadcast(room, { type: 'added', item });
  }), 6000);
}

function clear(world, a, b) {
  return [0.9, 1.6].some(h => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
    for (let i = 1; i < n; i++) if (world.hit(a.x + (b.x - a.x) * i / n, a.y + 1.5 + (b.y + h - a.y - 1.5) * i / n, a.z + (b.z - a.z) * i / n, 0, 0.01)) return false;
    return true;
  });
}
const bot_think = require('./server/bots.js')({ hurt, pick, clear, broadcast, damage });
function pick(room, player, data) {
      const item = room.items.find(i => i.id === data.item_id);
      if (!item || Math.hypot(item.x - player.x, item.z - player.z) > 2.5 || Math.abs(item.y - player.y) > 1.5) return;
      let dropped = null;
      if (item.type === 'Medkit') {
        if (player.meds >= 2) return;
        player.meds++;
      } else if (item.type === 'Armour') {
        if (player.armour >= 50) return;
        player.armour = 50;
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
        const spare = { id: room.next_item++, type: dropped, x: item.x, y: item.y, z: item.z };
        room.items.push(spare);
        broadcast(room, { type: 'added', item: spare });
      }
}
let next_id = 1;
new WebSocketServer({ server, maxPayload: 4096 }).on('connection', socket => {
  const player = { id: next_id++, socket, alive: false };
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
      if (room.players.filter(p => !p.bot).length >= 20) return (room = null);
      room.players.push(player);
      return lobby(room);
    }
    if (!room) return;
    if (data.type === 'avatar' && !room.playing && [0, 1, 2, 3, 4, 5, 6].includes(data.avatar)) player.avatar = data.avatar;
    if (data.type === 'start' && !room.playing && room.players[0] === player && room.players.length >= 1) start_match(room, data);
    if (!room.playing || !player.alive) return;
    if (data.type === 'move' && [data.x, data.z, data.angle].every(Number.isFinite)) {
      const now = Date.now();
      if (Math.hypot(data.x - player.x, data.z - player.z) > (player.car === null ? 12 : 32) * (now - player.moved) / 1000 + 1.5) return send(player, { type: 'correct', x: player.x, y: player.y, z: player.z });
      const speed = Math.hypot(data.x - player.x, data.z - player.z) / Math.max(0.05, (now - player.moved) / 1000);
      player.moved = now;
      Object.assign(player, { x: data.x, z: data.z, angle: data.angle, pitch: Number(data.pitch) || 0, y: Number(data.y) || 0, stance: [0, 1, 2].includes(data.stance) ? data.stance : 0, moving: !!data.moving, sprint: !!data.sprint, ready: !!data.ready });
      if (player.owned.includes(data.gun)) player.gun = data.gun;
      const car = room.cars.find(c => c.id === player.car);
      if (car) Object.assign(car, { x: player.x, z: player.z, angle: Number(data.heading) || 0 });
      if (car && speed > 6) ram(room, player, speed, now);
      player.peak = Math.max(player.peak, player.y);
      if (player.y - room.world.ground(player.x, player.y, player.z) < 0.15) {
        const drop = player.peak - player.y;
        player.peak = player.y;
        if (drop > 10) { hurt(room, player, (drop - 10) * 5, null, 'fell too far'); check_winner(room); }
      }
    }
    if (data.type === 'shot' && player.gun && player.car === null && Array.isArray(data.hits)) {
      const delay = { Pistol: 220, Rifle: 130, Shotgun: 900, SMG: 80, Sniper: 1500 }[player.gun];
      if (Date.now() - player.fired < delay * 0.5) return;
      player.fired = Date.now();
      broadcast(room, { type: 'shot', id: player.id, gun: player.gun, flesh: data.hits.length > 0, ends: Array.isArray(data.ends) ? data.ends.slice(0, 8) : [] });
      data.hits.slice(0, player.gun === 'Shotgun' ? 8 : 1).forEach(hit => {
        const id = hit?.id;
        const victim = room.players.find(p => p.id === id && p !== player);
        const range = { Pistol: 40, SMG: 35, Rifle: 70, Sniper: 180, Shotgun: player.kits.includes('Shotgun') ? 24 : 18 }[player.gun];
        if (!victim || Math.hypot(victim.x - player.x, victim.z - player.z) > range + 2 || !clear(room.world, player, victim)) return;
        const scoped = player.gun === 'Sniper' && hit.head;
        hurt(room, victim, scoped ? 90 : damage[player.gun] * (hit.head ? 2 : 1), player, undefined, scoped);
      });
      check_winner(room);
    }
    if (data.type === 'bomb' && player.bombs > 0 && Number.isFinite(player.angle)) {
      player.bombs--;
      const from = { x: player.x, y: player.y + 1.5, z: player.z };
      const { x, y, z } = room.world.throw_to(from.x, from.y, from.z, player.angle, player.pitch || 0);
      broadcast(room, { type: 'bomb', from, x, y, z });
      setTimeout(() => {
        if (!room.playing) return;
        room.players.forEach(p => { if (p !== player && Math.hypot(p.x - x, p.z - z) <= 8 && clear(room.world, { x, y: y - 1, z }, p)) hurt(room, p, 50, player); });
        check_winner(room);
      }, 1500);
    }
    if (data.type === 'heal' && player.meds > 0 && player.health < 100) {
      player.meds--;
      player.health = Math.min(100, player.health + 25);
    }
    if (data.type === 'drive') {
      if (player.car !== null) return leave_car(room, player);
      const car = room.cars.find(c => c.driver === null && Math.hypot(c.x - player.x, c.z - player.z) < 4);
      if (car && player.y < 1) { car.driver = player.id; player.car = car.id; }
    }
    if (data.type === 'pick') pick(room, player, data);
  });
  socket.on('close', () => {
    if (!room) return;
    if (room.playing) leave_car(room, player);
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
  room.players.forEach(p => { if (p.bot && p.alive) bot_think(room, p, now); });
  room.players.forEach(p => { if (Math.hypot(p.x, p.z) > room.radius) hurt(room, p, 0.1 * room.phase, null); });
  broadcast(room, { type: 'snapshot', radius: room.radius, cars: room.cars, zone: `${room.shrinking ? 'Zone shrinking' : 'Next shrink in'} ${Math.max(0, Math.ceil(room.clock))}s`, players: room.players.map(({ socket, ...p }) => p) });
  check_winner(room);
}), 50);

server.listen(port, '0.0.0.0', () => {
  console.log(`On this computer: http://localhost:${port}`);
  Object.values(os.networkInterfaces()).flat().filter(n => n.family === 'IPv4' && !n.internal)
    .forEach(n => console.log(`Share on your network: http://${n.address}:${port}`));
});
