// Rain, thunder, shattering glass and running water, made in the browser.
let rain = null, flow = null, loading = false;
function noise(audio, seconds, shape) {
  const buffer = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length, i);
  return buffer;
}
function play(audio, buffer, type, frequency, volume, loop = false) {
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
  Object.assign(source, { buffer, loop });
  filter.type = type;
  filter.frequency.value = frequency;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
  return gain;
}
export function ambience(audio, volume, raining, water_gap) {
  if (!audio) return;
  rain ||= play(audio, noise(audio, 2, () => 0.5), 'highpass', 1400, 0, true);
  if (!loading) {
    loading = true;
    fetch('/assets/river.mp3').then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).then(b => { flow = play(audio, b, 'lowpass', 16000, 0, true); });
  }
  rain.gain.setTargetAtTime(raining ? 0.16 * volume : 0, audio.currentTime, 0.3);
  // water_gap is from the middle of a 14 m river: heard up to 5 m from the bank
  flow?.gain.setTargetAtTime(water_gap < 12 ? 0.6 * volume * Math.min(1, (12 - water_gap) / 5) : 0, audio.currentTime, 0.2);
}
export const thunder = (audio, volume) => audio && play(audio, noise(audio, 3.5, t => Math.min(1, t * 30) * (1 - t) ** 2 * (1 + Math.sin(t * 40) * 0.5)), 'lowpass', 280, 2.2 * volume);
export const shatter = (audio, volume) => audio && play(audio, noise(audio, 0.6, t => (1 - t) ** 3 * (Math.random() > 0.7 ? 1.6 : 0.3)), 'highpass', 3200, volume);
