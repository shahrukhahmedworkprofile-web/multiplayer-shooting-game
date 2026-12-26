// Decides whether this is a PC or a phone/tablet, and loads the touch controls only for touch players.
(() => {
  const load = () => {
    const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/mobile/mobile.css' });
    const script = Object.assign(document.createElement('script'), { src: '/mobile/controls.js' });
    document.head.append(style, script);
  };
  const choose = device => {
    sessionStorage.setItem('device', device);
    if (device === 'mobile') load();
  };
  const saved = sessionStorage.getItem('device');
  if (saved) return choose(saved);

  const touch = navigator.maxTouchPoints > 0;
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (touch && coarse && !matchMedia('(any-pointer: fine)').matches) return choose('mobile');
  if (!touch && !coarse) return choose('pc');

  // Unclear (for example a touch laptop): ask the player.
  const ask = document.createElement('div');
  ask.style.cssText = 'position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#0b1322;color:#fff;font:700 22px system-ui';
  ask.textContent = 'What are you playing on?';
  for (const [device, label] of [['pc', 'PC'], ['mobile', 'Mobile']]) {
    const button = Object.assign(document.createElement('button'), { textContent: label });
    button.style.cssText = 'width:200px;padding:16px;font:inherit;border:0;border-radius:10px;background:#ffc53d';
    button.onclick = () => { ask.remove(); choose(device); };
    ask.append(button);
  }
  document.body.append(ask);
})();
