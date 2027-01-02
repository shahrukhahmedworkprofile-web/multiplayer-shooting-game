const climb = require('./climb.js');
module.exports = ({ hurt, pick, clear, broadcast, damage, break_window }) => function bot_think(room, b, now) {
  const world = room.world, [chance, reaction, delay, power] = room.level;
  // knocked down by a car: stay down for two seconds
  if (b.down) {
    if (now - b.down < 2000) return;
    Object.assign(b, { down: 0, stance: 0 });
  }
  const blocked = (x, z) => world.hit(x, 0.4, z, 0.35, 1.4) || world.walk_blocked(room.cars, b.x, b.z, x, 0, z);
  const sniping = room.hard && b.owned.includes('Sniper'), gap = p => Math.hypot(p.x - b.x, p.z - b.z);
  if (sniping) b.gun = 'Sniper';
  // hard mode, ten left: the bots stop fighting each other and hunt the real players
  const living = room.players.filter(p => p.alive), finale = room.hard && living.length <= 10 && living.some(p => !p.bot);
  // the nearest visible target, whether a player or a bot
  const foe = b.gun && !world.swimming(b.x, b.y, b.z) && room.players.filter(p => p !== b && p.alive && !(finale && p.bot) && gap(p) < (world.hidden(p.x, p.z) ? 6 : sniping ? 130 : room.hard ? 60 : 45)).sort((p, q) => gap(p) - gap(q)).find(p => clear(room, b, p, true));
  b.moving = false;
  if (foe) {
    b.angle = Math.atan2(foe.x - b.x, foe.z - b.z);
    b.seen ||= now;
    b.lead = { x: foe.x, z: foe.z, until: now + 6000 };
    if (room.hard && b.meds && b.health <= 45) { b.meds--; b.health += 25; }
    const side = b.angle + (Math.floor(now / 900 + b.id) % 2 ? 1.57 : -1.57), x = b.x + Math.sin(side) * 0.12, z = b.z + Math.cos(side) * 0.12;
    if (!b.post && !blocked(x, z)) Object.assign(b, { x, z, moving: true, y: world.ground(x, b.y, z) });
    if (now - b.seen > reaction && now - b.fired > (sniping ? 1600 : delay) && now > room.grace) {
      b.fired = now;
      const pane = break_window(room, b, foe);
      if (pane) return broadcast(room, { type: 'shot', id: b.id, gun: b.gun, flesh: false, ends: [pane] });
      const hit = Math.random() < chance;
      broadcast(room, { type: 'shot', id: b.id, gun: b.gun, flesh: hit, ends: [[foe.x + (hit ? 0 : 1.5), foe.y + 1.2, foe.z]] });
      if (hit) hurt(room, foe, sniping ? 45 : power, b);
    }
    return;
  }
  b.seen = 0;
  // loot like a player: gun first, then armour and medkits
  const wants = i => i.y === 0 && !b.skip.has(i.id) && ((room.hard && i.type === 'Sniper' && !b.owned.includes('Sniper')) || (b.gun ? (i.type === 'Armour' && b.armour < 50) || (i.type === 'Medkit' && b.meds < 2) : i.type in damage));
  let item = room.items.find(i => i.id === b.target && wants(i));
  if (!item) {
    item = room.items.filter(wants).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
    b.target = item?.id; b.since = now;
  }
  if (b.meds && b.health <= 60) { b.meds--; b.health += 25; }
  if (item && now - b.since > 20000) b.skip.add(item.id);
  if (item && Math.hypot(item.x - b.x, item.z - b.z) < 1.3) pick(room, b, { item_id: item.id });
  if (!b.goal || now > b.until || Math.hypot(b.x, b.z) > room.radius * 0.8) {
    const r = Math.random() * room.radius * 0.6, a = Math.random() * 6.28;
    b.goal = { x: Math.sin(a) * r, z: Math.cos(a) * r }; b.until = now + 6000;
  }
  const chase = b.gun && b.lead && now < b.lead.until && Math.hypot(b.lead.x - b.x, b.lead.z - b.z) > 3;
  let goal = chase ? b.lead : item && Math.hypot(item.x, item.z) < room.radius ? item : b.goal;
  const perch = room.hard && climb(world, b, room.radius);
  if (perch) {
    const d = Math.hypot(perch.x - b.x, perch.z - b.z), a = Math.atan2(perch.x - b.x, perch.z - b.z);
    if (perch.hold || d < 0.05) { b.stance = 1; return; }
    b.stance = 0;
    const step = Math.min(0.22, d), x = b.x + Math.sin(a) * step, z = b.z + Math.cos(a) * step;
    if (world.hit(x, b.y + 0.44, z, 0.3, 1.3)) { if (++b.stuck > 60) { b.route = null; b.post = null; b.stuck = 0; } return; }
    Object.assign(b, { x, z, angle: a, moving: true, stuck: 0, y: world.ground(x, b.y, z) });
    return;
  }
  // enter and leave houses through the front door
  const inside = p => world.houses.find(q => Math.abs(p.x - q.x) < 8 && Math.abs(p.z - q.z) < 8);
  const from = inside(b), to = inside(goal), house = from !== to && (from || to);
  if (house) goal = { x: house.x, z: house.z + (Math.abs(b.x - house.x) < 0.8 && b.z > house.z ? (from ? 10 : 6) : (from ? 6.5 : 10)) };
  for (const turn of [0, 0.8, -0.8, 1.7, -1.7]) {
    const a = Math.atan2(goal.x - b.x, goal.z - b.z) + turn, x = b.x + Math.sin(a) * 0.2, z = b.z + Math.cos(a) * 0.2;
    if (blocked(x, z)) continue;
    Object.assign(b, { x, z, angle: a, moving: true });
    break;
  }
};
