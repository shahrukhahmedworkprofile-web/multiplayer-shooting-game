// Hard bots: take a sniper rifle upstairs and shoot from a window.
module.exports = function climb(world, b, radius) {
  if (!b.gun || !b.owned.includes('Sniper')) return null;
  const fits = h => Math.hypot(h.x, h.z) < radius - 12;
  if (b.post && !fits(b.post.house)) {
    // the zone is closing: walk the same way back down
    b.route = [...b.post.done].reverse();
    b.post = null;
  }
  if (!b.post && !b.route?.length) {
    const house = world.houses.filter(h => h.stories > 1 && fits(h) && Math.hypot(h.x - b.x, h.z - b.z) < 90)
      .sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
    if (!house) return null;
    const floors = house.stories - 1, at = (x, z) => ({ x: house.x + x, z: house.z + z });
    // come at the first step from its end, never through the side of the stairs
    const route = [at(0, 10.5), at(0, 6), at(3.8, -7.2)];
    for (let level = 0; level < floors; level++) {
      const s = level % 2 ? -1 : 1;
      route.push(at(s * 6.5, -s * 7), at(s * 6.5, s * 7));
    }
    route.push(at(-3.5, floors % 2 ? 6.8 : -6.8));
    b.post = { house, route: [...route], done: [] };
    b.route = route;
  }
  const next = b.route?.[0];
  if (!next) return b.post ? { x: b.x, z: b.z, hold: true } : null;
  if (Math.hypot(next.x - b.x, next.z - b.z) < 0.45) {
    b.post?.done.push(b.route.shift()) ?? b.route.shift();
  }
  return b.route[0] || { x: b.x, z: b.z, hold: true };
};
