// Touch controls. They send the same keyboard and mouse events a PC sends, so the game code needs no changes.
(() => {
  // Phones have no pointer lock: report it as active so that look events are accepted.
  HTMLCanvasElement.prototype.requestPointerLock = () => {};
  document.exitPointerLock = () => {};
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.body });
  document.body.classList.add('mobile');
  window.base_fov = 84; // wider view, so players look smaller on a phone

  const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  const tap = code => { key(code, true); key(code, false); };
  const canvas = () => [...document.querySelectorAll('canvas')].find(c => !c.id);
  const mouse = (button, down) => (down ? canvas() : window).dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', { button, bubbles: true }));

  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `<div id="look"></div><div id="stick"><i></i></div>
    <button id="t_fire">FIRE</button><button id="t_zoom">Zoom</button><button id="t_jump">Jump</button>
    <button id="t_crouch">Crouch</button><button id="t_crawl">Crawl</button><button id="t_reload">Reload</button><button id="t_bomb">Bomb</button>
    <button id="t_map">Map</button><button id="t_sprint">Run</button><button id="t_full">⛶</button><button id="t_action" hidden></button>
    <div id="rotate">Turn your phone sideways</div>`;
  document.body.append(root);
  const $id = id => document.getElementById(id);

  // Calls start/move/end for one finger on an element.
  const drag = (element, start, move, end) => {
    let finger = null;
    element.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (finger !== null) return;
      finger = e.pointerId;
      element.setPointerCapture(finger);
      start(e);
    });
    element.addEventListener('pointermove', e => { if (e.pointerId === finger) move(e); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(type, e => {
      if (e.pointerId !== finger) return;
      finger = null;
      end(e);
    });
  };

  // Joystick: W A S D.
  const stick = $id('stick'), knob = stick.firstElementChild, held = new Set();
  const press = wanted => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      if (wanted.has(code) === held.has(code)) continue;
      key(code, wanted.has(code));
      wanted.has(code) ? held.add(code) : held.delete(code);
    }
  };
  const steer = e => {
    const box = stick.getBoundingClientRect(), radius = box.width / 2;
    let x = (e.clientX - box.left - radius) / radius, y = (e.clientY - box.top - radius) / radius;
    const length = Math.max(1, Math.hypot(x, y));
    x /= length; y /= length;
    knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
    const wanted = new Set();
    if (y < -0.3) wanted.add('KeyW');
    if (y > 0.3) wanted.add('KeyS');
    if (x < -0.3) wanted.add('KeyA');
    if (x > 0.3) wanted.add('KeyD');
    press(wanted);
  };
  const release = () => { knob.style.transform = ''; press(new Set()); };
  drag(stick, steer, steer, release);

  // Swipe to look. The fire button also turns, so you can aim while shooting.
  let last;
  const remember = e => { last = { x: e.clientX, y: e.clientY }; };
  const turn = e => {
    dispatchEvent(new MouseEvent('mousemove', { movementX: (e.clientX - last.x) * 2, movementY: (e.clientY - last.y) * 2 }));
    remember(e);
  };
  drag($id('look'), remember, turn, () => {});
  drag($id('t_fire'), e => { remember(e); mouse(0, true); }, turn, () => mouse(0, false));

  const on_press = (id, action) => $id(id).addEventListener('pointerdown', e => { e.preventDefault(); action(e); });
  let zoomed = false;
  on_press('t_zoom', e => {
    zoomed = !zoomed;
    mouse(2, zoomed);
    e.target.classList.toggle('active', zoomed);
  });
  on_press('t_jump', () => { key('Space', true); setTimeout(() => key('Space', false), 200); });
  on_press('t_crouch', () => tap('KeyC'));
  on_press('t_crawl', () => tap('KeyZ'));
  on_press('t_reload', () => tap('KeyR'));
  on_press('t_bomb', e => { e.target.setPointerCapture(e.pointerId); key('KeyF', true); });
  for (const type of ['pointerup', 'lostpointercapture']) $id('t_bomb').addEventListener(type, () => key('KeyF', false));
  on_press('t_map', () => tap('KeyN'));
  // Run: one tap holds sprint. An empty stamina bar switches it off until stamina recovers.
  const sprint = $id('t_sprint');
  let sprinting = false;
  const set_sprint = on => {
    if (on === sprinting) return;
    sprinting = on;
    key('ShiftLeft', on);
    sprint.classList.toggle('active', on);
  };
  on_press('t_sprint', () => set_sprint(!sprinting && !sprint.disabled));
  const check_stamina = () => {
    const stamina = parseFloat(document.querySelector('#stamina div').style.width || '100');
    if (stamina <= 0) { set_sprint(false); sprint.disabled = true; } else if (stamina > 25) sprint.disabled = false;
  };
  addEventListener('blur', () => set_sprint(false));

  // Full screen locked to landscape, where the browser supports it.
  $id('t_full').hidden = !document.documentElement.requestFullscreen;
  $id('t_full').addEventListener('click', async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    await document.documentElement.requestFullscreen();
    await screen.orientation.lock?.('landscape').catch(() => {});
  });

  let action_code = null, awake = false;
  on_press('t_action', () => action_code && tap(action_code));

  // Tap a weapon slot to switch guns, or the grenade slot to throw.
  addEventListener('pointerdown', e => {
    const slot = e.target.closest?.('#weapons .slot');
    if (!slot) return;
    const label = slot.querySelector('b').textContent;
    tap(label === 'F' ? 'KeyF' : `Digit${label}`);
  });

  // The game's own prompt says when a car or a swap is available: turn it into a button.
  const actions = [['Press G to drive', 'KeyG', 'Drive'], ['Press G to get out', 'KeyG', 'Get out'], ['Press E', 'KeyE', 'Switch'], ['Press Z', 'KeyZ', 'Stand up']];
  setInterval(() => {
    const playing = !$id('menu').getClientRects().length;
    root.classList.toggle('playing', playing);
    check_stamina();
    // keep the screen on during a match
    if (playing && !awake) navigator.wakeLock?.request('screen').catch(() => {});
    awake = playing;
    if (!playing) { release(); set_sprint(false); zoomed = false; $id('t_zoom').classList.remove('active'); }
    const prompt = $id('prompt'), text = prompt.getClientRects().length ? prompt.textContent : '';
    const found = actions.find(([start]) => text.includes(start));
    action_code = found?.[1] ?? null;
    $id('t_action').hidden = !found;
    if (found) $id('t_action').textContent = found[2];
  }, 150);
})();
