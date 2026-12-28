(function (root) {
  function make(layout) {
  let seed = layout.seed;
  const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
  const half_size = 170, floor_height = 9.6, H = floor_height;
  const [n_trees, n_bushes, n_rocks] = layout.counts.map(n => Math.round(n * 1.8));
  const outer = [[-130,-130,2,1],[0,-135,1,0],[130,-125,3,0],[-135,0,3,1],[135,10,2,1],[-125,130,1,0],[10,135,3,0],[130,130,2,1]];
  const houses = [...layout.houses, ...outer].map(([x, z, stories, roof]) => ({ x, z, stories, roof: stories === 1 ? 0 : roof }));
  const boxes = [], add = (kind, x, y, z, w, h, d) => boxes.push({ kind, x, y, z, w, h, d });
  houses.forEach(({ x, z, stories, roof }, index) => {
    const wall = `wall${index % 3}`;
    for (let level = 0; level < stories; level++) {
      const y = level * H, s = level % 2 ? -1 : 1, top = level === stories - 1;
      for (const side of [-1, 1]) add(wall, x + side * 8, y, z, 0.4, H, 16);
      for (const side of [-1, 1]) {
        const piece = (o, w, b, h) => add(wall, x + o, y + b, z + side * 8, w, h, 0.4);
        piece(-6.5, 3, 0, H); piece(6.5, 3, 0, H);
        for (const o of [-3.5, 3.5]) { piece(o, 3, 0, 1); piece(o, 3, 5, H - 5); }
        if (level === 0 && side === 1) { piece(-1.75, 0.5, 0, H); piece(1.75, 0.5, 0, H); piece(0, 3, 3.5, H - 3.5); } else piece(0, 4, 0, H);
      }
      if (!top || roof) for (let i = 0; i < 24; i++) add('stair', x + s * 6.5, y, z + s * (-5.75 + i * 0.5), 2, (i + 1) * H / 24, 0.5);
      const kind = top ? 'roof' : 'floor';
      if (top && !roof) add(kind, x, y + H - 0.2, z, 16.4, 0.2, 16.4);
      else {
        add(kind, x - s * 1.25, y + H - 0.2, z, 13.5, 0.2, 16);
        for (const end of [-1, 1]) add(kind, x + s * 6.75, y + H - 0.2, z + end * 7, 2.5, 0.2, 2);
      }
    }
    // unseen solid steps under the curved roof, so nobody stands or shoots inside it
    if (!roof) [[12, 0, 1], [6, 1, 1.2], [2.4, 2.2, 1.4]].forEach(([w, y, h]) => add('gable', x, stories * H + y, z, w, h, 16.4));
    if (roof) for (const side of [-1, 1]) { add(wall, x, stories * H, z + side * 8, 16.4, 1, 0.3); add(wall, x + side * 8, stories * H, z, 0.3, 1, 16); }
  });
  const open = (x, z) => !houses.some(h => Math.abs(x - h.x) < 12 && Math.abs(z - h.z) < 12);
  const scatter = n => { const out = []; while (out.length < n) { const x = rnd(-140, 140), z = rnd(-140, 140); if (open(x, z)) out.push({ x, z, s: rnd(0.7, 1.4) }); } return out; };
  const trees = scatter(n_trees), bushes = scatter(n_bushes), rocks = scatter(n_rocks);
  const fields = layout.fields.map(([x, z]) => ({ x, z, r: 9 }));
  // extra trees in the new outer ring keep the original centre unchanged
  for (let i = 0; i < n_trees / 3; i++) { const a = rnd(0, 6.28), r = rnd(148, 166); const spot = ({ x: Math.max(-167, Math.min(167, Math.cos(a) * r * 1.2)), z: Math.max(-167, Math.min(167, Math.sin(a) * r * 1.2)), s: rnd(0.7, 1.4) }); if (open(spot.x, spot.z)) trees.push(spot); }
  trees.forEach(t => add('trunk', t.x, 0, t.z, 0.8, 4, 0.8));
  rocks.forEach(r => add('rock', r.x, 0, r.z, r.s * 2, r.s * 1.5, r.s * 2));
  const hidden = (x, z) => bushes.some(b => Math.hypot(x - b.x, z - b.z) < b.s * 1.3) || fields.some(f => Math.abs(x - f.x) < f.r && Math.abs(z - f.z) < f.r);
  const grid = new Map(), cell = v => Math.floor(v / 8);
  boxes.forEach(b => {
    for (let i = cell(b.x - b.w / 2 - 1); i <= cell(b.x + b.w / 2 + 1); i++)
      for (let k = cell(b.z - b.d / 2 - 1); k <= cell(b.z + b.d / 2 + 1); k++) {
        const key = `${i},${k}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(b);
      }
  });
  const near = (x, z) => grid.get(`${cell(x)},${cell(z)}`) || [];
  const hit = (x, y, z, pad, height) => near(x, z).some(b => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad && y < b.y + b.h && y + height > b.y);
  const ground = (x, y, z) => near(x, z).reduce((top, b) => Math.abs(x - b.x) < b.w / 2 + 0.2 && Math.abs(z - b.z) < b.d / 2 + 0.2 && b.y + b.h <= y + 0.45 ? Math.max(top, b.y + b.h) : top, 0);
  const throw_to = (x, y, z, angle, pitch, power = 1) => {
    let vy = (Math.sin(pitch) * 18 + 6) * power, speed = Math.cos(pitch) * 18 * power;
    const path = [{ x, y, z }];
    for (let t = 0; t < 8; t += 0.05) {
      vy -= 0.8;
      const nx = x + Math.sin(angle) * speed * 0.05, nz = z + Math.cos(angle) * speed * 0.05, ny = Math.max(0, y + vy * 0.05);
      if (!hit(nx, ny, nz, 0.1, 0.1)) { x = nx; y = ny; z = nz; }
      else if (speed) { speed = 0; vy = Math.min(vy, 0); }
      else if (vy < 0) break;
      else vy = 0;
      path.push({ x, y, z });
      if (y === 0) break;
    }
    return { x, y, z, path };
  };
  // cars are boxes 2.4 wide and 3.9 long, turned by their angle. a car is { x, z, angle }
  const in_car = (c, x, z, pad = 0) => {
    const dx = x - c.x, dz = z - c.z, s = Math.sin(c.angle), k = Math.cos(c.angle);
    return Math.abs(dx * k - dz * s) < 1.2 + pad && Math.abs(dx * s + dz * k) < 1.95 + pad;
  };
  const car_at = (cars, x, y, z, pad = 0, top = 1.4) => y < top ? cars.find(c => in_car(c, x, z, pad)) : undefined;
  // a point in car space (right, forward) as a world position
  const car_spot = (c, side, ahead) => ({ x: c.x + Math.cos(c.angle) * side + Math.sin(c.angle) * ahead, z: c.z - Math.sin(c.angle) * side + Math.cos(c.angle) * ahead });
  const car_points = car => [-1.15, -0.575, 0, 0.575, 1.15].flatMap(side => [-1.9, -1.27, -0.63, 0, 0.63, 1.27, 1.9].map(ahead => car_spot(car, side, ahead)));
  const car_walls = car => car_points(car).some(p => Math.abs(p.x) > half_size || Math.abs(p.z) > half_size || hit(p.x, 0.3, p.z, 0.05, 1.2));
  const car_touches = (car, other) => car_points(car).some(p => in_car(other, p.x, p.z)) || car_points(other).some(p => in_car(car, p.x, p.z));
  // walking into a car is blocked, walking away from one you overlap is allowed
  const walk_blocked = (cars, from_x, from_z, x, y, z) => cars.some(c => y < 1.4 && in_car(c, x, z, 0.35) && !(in_car(c, from_x, from_z, 0.35) && Math.hypot(x - c.x, z - c.z) > Math.hypot(from_x - c.x, from_z - c.z)));
  // first free place around a car for a person to stand or lie
  const beside = (car, cars, spots) => spots.map(([side, ahead]) => car_spot(car, side, ahead)).find(p => Math.abs(p.x) < half_size && Math.abs(p.z) < half_size && !hit(p.x, 0.4, p.z, 0.35, 1.4) && !car_at(cars, p.x, 0, p.z, 0.3));
  // highest step under a body that has sunk into stairs
  const surface = (x, y, z) => near(x, z).reduce((top, b) => Math.abs(x - b.x) < b.w / 2 + 0.35 && Math.abs(z - b.z) < b.d / 2 + 0.35 && b.y + b.h <= y + 1.4 ? Math.max(top, b.y + b.h) : top, y);
  return { surface, name: layout.name, half_size, floor_height, houses, boxes, trees, bushes, rocks, fields, hidden, hit, ground, throw_to, in_car, car_at, car_walls, car_touches, walk_blocked, beside };
  }
  if (typeof module !== 'undefined') module.exports = make; else root.make_world = name => make(root.layouts[name]);
})(this);
