// Enemies within 12 m can be heard, and show on the map while they move.
const last = new Map(), STEP_RANGE = 12;
export function footsteps(me, players, audio, volume, mark) {
  if (!me?.alive) return;
  const now = performance.now();
  for (const p of players) {
    if (p.id === me.id || !p.alive) continue;
    const far = Math.hypot(p.x - me.x, p.z - me.z), old = last.get(p.id);
    if (!old) { last.set(p.id, { x: p.x, z: p.z, at: now }); continue; }
    const moved = Math.hypot(p.x - old.x, p.z - old.z);
    old.x = p.x; old.z = p.z;
    if (far > STEP_RANGE || moved < 0.03) continue;
    mark(p.id);
    if (now - old.at < 340 || !audio || volume <= 0) continue;
    old.at = now;
    const buffer = audio.createBuffer(1, audio.sampleRate * 0.09, audio.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 650;
    gain.gain.value = volume * 1.4 * (1 - far / STEP_RANGE);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start();
  }
}
