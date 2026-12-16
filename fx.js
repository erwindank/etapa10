// ============================================================
// FX — sounds, vibration and on-screen effects (Etapa10)
//
// Sounds are synthesised (no files). Cards fly between the deck, the discard pile, the
// seats and the table; laying a stage down and going out get their own moment.
// Calm mode (or the system's "reduce motion") turns flying and particles into fades.
//
// What happened is read from the room's `actions` list (app.js pushAction): every move,
// by a person or a bot, adds one entry with a number, so each screen plays the entries
// it hasn't played yet. Nothing here writes to Firestore.
// ============================================================

const FX = (() => {

  // ---------- Preferences (saved per device) ----------
  const PREF_KEY = 'etapaFxPrefs';
  const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const prefs = Object.assign({ sfx: true, vol: 0.7, vibrate: true, calm: reduceMotion }, readPrefs());
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (_) { return {}; } }
  function setPref(key, value) {
    prefs[key] = value;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
    applyBodyClasses();
  }
  function applyBodyClasses() { document.body?.classList.toggle('calm', !!prefs.calm); }
  applyBodyClasses();

  // ---------- Sound (Web Audio synth) ----------
  let ctx = null, master = null, noiseBuf = null;
  function audio() {
    if (!prefs.sfx) return null;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.connect(ctx.destination);
      }
      master.gain.value = Math.max(0, Math.min(1, prefs.vol)) * 0.9;
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (_) { return null; }
  }
  function tone(type, f1, f2, dur, vol, delay = 0) {
    const c = audio(); if (!c) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, vol, freq, delay = 0, q = 1, type = 'bandpass') {
    const c = audio(); if (!c) return;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = c.currentTime + delay;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }
  const SOUNDS = {
    play:   () => noise(.12, .25, 2600, 0, .8),
    draw:   () => noise(.08, .18, 3400, 0, 1.2),
    hit:    () => { noise(.08, .2, 2200, 0, 1); tone('triangle', 660, 880, .1, .14, .03); },
    lay:    () => [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, .22, .2, i * .08)),
    block:  () => { tone('square', 220, 160, .14, .14); tone('square', 160, 110, .2, .12, .12); },
    truth:  () => [523, 659, 784].forEach((f, i) => tone('triangle', f, f, .25, .2, i * .09)),
    out:    () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, .16, .2, i * .09)),
    turn:   () => { tone('sine', 660, 660, .18, .22); tone('sine', 990, 990, .3, .2, .14); },
    danger: () => { tone('sine', 70, 55, .18, .6); tone('sine', 70, 55, .18, .5, .24); },
    win:    () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i === 3 ? .6 : .18, .22, i * .13)),
    lose:   () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f, .3, .18, i * .2)),
    pop:    () => tone('sine', 500, 900, .08, .22),
    tick:   () => tone('square', 1200, 1200, .03, .06),
    select: () => tone('triangle', 700, 900, .06, .12)
  };
  function play(name) { if (prefs.sfx) { try { SOUNDS[name]?.(); } catch (_) {} } }

  // ---------- Vibration (Android; iPhone ignores it) ----------
  function buzz(pattern) {
    if (!prefs.vibrate || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (_) {}
  }

  // ---------- On-screen layer + helpers ----------
  function layer() {
    let l = document.getElementById('fx-layer');
    if (!l) {
      l = document.createElement('div');
      l.id = 'fx-layer';
      l.setAttribute('aria-hidden', 'true');
      document.body.appendChild(l);
    }
    return l;
  }
  const sleep  = ms => new Promise(r => setTimeout(r, ms));
  const mid    = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const motion = () => !prefs.calm;
  const HEX = { orange: '#f07b1d', teal: '#16a5a5', purple: '#8c5ce0', pink: '#e8457f' };
  const ALL = ['#f07b1d', '#16a5a5', '#8c5ce0', '#e8457f', '#ffd54a', '#ffffff'];

  function burst(rect, colors, n = 14, dist = 70) {
    if (!rect || !motion()) return;
    const c = mid(rect);
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      s.className = 'fx-p fx-dot';
      s.style.left = c.x + 'px';
      s.style.top  = c.y + 'px';
      s.style.background = colors[i % colors.length];
      layer().appendChild(s);
      const a = Math.random() * Math.PI * 2, d = dist * (.5 + Math.random() * .7);
      s.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.3)`, opacity: 0 }
      ], { duration: 600 + Math.random() * 350, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
    }
  }
  function ring(rect, color, grow = 2.2, width = 3) {
    if (!rect || !motion()) return;
    const c = mid(rect), size = Math.max(rect.width, rect.height);
    const el = document.createElement('div');
    el.className = 'fx-ring';
    Object.assign(el.style, { left: c.x - size / 2 + 'px', top: c.y - size / 2 + 'px', width: size + 'px', height: size + 'px', borderColor: color, borderWidth: width + 'px' });
    layer().appendChild(el);
    el.animate([{ transform: 'scale(.6)', opacity: 1 }, { transform: `scale(${grow})`, opacity: 0 }], { duration: 700, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  function popIcon(rect, html, size = 2.2, cls = '') {
    if (!rect) return;
    const c = mid(rect);
    const el = document.createElement('div');
    el.className = 'fx-icon ' + cls;
    el.innerHTML = html;
    el.style.left = c.x + 'px';
    el.style.top  = c.y + 'px';
    el.style.fontSize = size + 'rem';
    layer().appendChild(el);
    const frames = motion()
      ? [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: .3 }, { transform: 'translate(-50%,-120%) scale(1)', opacity: 0 }]
      : [{ transform: 'translate(-50%,-50%)', opacity: 0 }, { transform: 'translate(-50%,-50%)', opacity: 1, offset: .3 }, { transform: 'translate(-50%,-50%)', opacity: 0 }];
    el.animate(frames, { duration: 1200, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  function shake(el) {
    if (!el || !motion()) return;
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px) rotate(-3deg)' },
      { transform: 'translateX(6px) rotate(2deg)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 420 });
  }
  function showCaption(title, line, y) {
    const cap = document.createElement('div');
    cap.className = 'fx-caption';
    cap.innerHTML = `<b>${esc(title)}</b>${line ? `<span>${line}</span>` : ''}`;
    cap.style.top = y + 'px';
    layer().appendChild(cap);
    return cap;
  }
  async function captionFor(title, line, ms = 900) {
    const c = showCaption(title, line, (pileRect()?.bottom || innerHeight * .45) + 10);
    await sleep(ms);
    c.remove();
  }
  // A wide banner across the middle of the screen
  async function banner(title, sub, kind = 'turn', hold = 1100) {
    const el = document.createElement('div');
    el.className = `fx-banner fx-banner-${kind}`;
    el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
    layer().appendChild(el);
    const frames = motion()
      ? [{ transform: 'translate(-120vw,-50%) skewX(-12deg)' }, { transform: 'translate(-50%,-50%) skewX(-6deg)', offset: .18 },
         { transform: 'translate(-50%,-50%) skewX(-6deg)', offset: .82 }, { transform: 'translate(120vw,-50%) skewX(-12deg)' }]
      : [{ transform: 'translate(-50%,-50%)', opacity: 0 }, { transform: 'translate(-50%,-50%)', opacity: 1, offset: .15 },
         { transform: 'translate(-50%,-50%)', opacity: 1, offset: .85 }, { transform: 'translate(-50%,-50%)', opacity: 0 }];
    try { await el.animate(frames, { duration: hold + 500, easing: 'cubic-bezier(.3,.8,.3,1)' }).finished; } catch (_) {}
    el.remove();
  }

  // ---------- Flying cards ----------
  const CARD_W = 60, CARD_H = 90;
  const place = (p, s, rot = 0) => `translate(${p.x - CARD_W / 2}px, ${p.y - CARD_H / 2}px) scale(${s}) rotate(${rot}deg)`;
  const fitScale = r => Math.max(.25, Math.min(1.1, r.height / CARD_H));
  async function flyCard(html, from, to, stop) {
    if (!from || !to) return;
    const el = document.createElement('div');
    el.className = 'fx-fly';
    el.innerHTML = html;
    layer().appendChild(el);
    const a = mid(from), b = mid(to);
    try {
      if (stop) {
        const c = { x: innerWidth / 2, y: innerHeight * .4 };
        await el.animate([{ transform: place(a, fitScale(from), -8), opacity: .5 }, { transform: place(c, 1.6, 0), opacity: 1 }],
          { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).finished;
        const cap = showCaption(stop.title, stop.line, Math.max(8, c.y - CARD_H * .8 - 62));
        await sleep(stop.hold);
        cap.remove();
        await el.animate([{ transform: place(c, 1.6, 0) }, { transform: place(b, fitScale(to), 4), opacity: .95 }],
          { duration: 320, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }).finished;
      } else {
        const top = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 70 };
        await el.animate([{ transform: place(a, fitScale(from), 0) }, { transform: place(top, 1.1, -10), offset: .5 },
          { transform: place(b, fitScale(to), 4), opacity: .95 }], { duration: 460, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).finished;
      }
    } catch (_) {}
    el.remove();
  }

  // ---------- Where things are on screen ----------
  const seatEl = pid => pid === localUid ? document.getElementById('player-hand')
                      : document.querySelector(`.opponent[data-uid="${CSS.escape(pid || '')}"]`);
  const seatRect = pid => seatEl(pid)?.getBoundingClientRect() || null;
  const pileRect = () => document.querySelector('#discard-top .card, #discard-top .pile-empty')?.getBoundingClientRect() || null;
  const deckRect = () => document.querySelector('#draw-pile-area .card-back')?.getBoundingClientRect() || null;
  const meldRect = (owner, idx) => document.querySelector(`.meld[data-owner="${CSS.escape(owner || '')}"][data-idx="${idx}"]`)?.getBoundingClientRect() || null;
  const tableRect = () => document.getElementById('table-melds')?.getBoundingClientRect() || null;

  // My hand cards, measured just before I move (app.js calls noteHand), so a card can
  // fly from where it was even though the hand is redrawn without it
  let handRects = {};
  function noteHand() {
    handRects = {};
    document.querySelectorAll('#player-hand .card[data-id]').forEach(el => { handRects[el.dataset.id] = el.getBoundingClientRect(); });
  }
  const fromMine = card => (card && handRects[card.id]) || seatRect(localUid);

  // ---------- Moods for the faces on each seat (drawn in extras.js) ----------
  const moods = {};
  function setMood(pid, mood, ms = 4500) {
    if (!pid) return;
    moods[pid] = { mood, until: Date.now() + ms };
    redrawSeats();
    setTimeout(redrawSeats, ms + 50);
  }
  function moodOf(pid) { const m = moods[pid]; return m && m.until > Date.now() ? m.mood : null; }
  function redrawSeats() { if (roomState?.status === 'playing' && typeof renderOpponents === 'function') renderOpponents(roomState); }

  // ---------- Reading what happened ----------
  const nameOf = (state, pid) => state.players.find(p => p.id === pid)?.name || '?';
  function onState(prev, cur) {
    if (!prev || !cur || document.hidden) return;
    if (prev.status !== 'playing' || !['playing', 'ended'].includes(cur.status)) return;
    const seen = prev.actionSeq || 0;
    const fresh = (cur.actions || []).filter(a => a.seq > seen);
    for (const a of fresh) enqueue(() => run(a, cur));
    if (typeof onFxEvents === 'function') onFxEvents(fresh, prev, cur);
  }

  async function run(a, state) {
    const rush = pending > 2;
    const mine = a.pid === localUid;
    switch (a.type) {
      case 'draw': {
        play('draw');
        if (motion()) await flyCard(backHTML('fly-back'), deckRect(), seatRect(a.pid));
        break;
      }
      case 'take': {
        play('draw');
        if (!mine) setMood(a.pid, 'smug', 2500);
        if (motion() && a.card) await flyCard(cardHTML(a.card), pileRect(), seatRect(a.pid),
          mine || rush ? null : { title: t('fx.took', { name: nameOf(state, a.pid) }), line: cardNameHTML(a.card), hold: 550 });
        break;
      }
      case 'discard': {
        play(a.target ? 'block' : 'play');
        const from = mine ? fromMine(a.card) : seatRect(a.pid);
        if (motion() && a.card) {
          await flyCard(cardHTML(a.card), from, pileRect(),
            mine || rush || a.target ? null : { title: t('fx.discarded', { name: nameOf(state, a.pid) }), line: cardNameHTML(a.card), hold: 450 });
          ring(pileRect(), HEX[a.card.color] || '#fff', 1.6);
        }
        if (a.target) {
          setMood(a.target, 'annoyed', 3500); setMood(a.pid, 'smug', 3000);
          popIcon(seatRect(a.target), '🔒', 2.4);
          shake(seatEl(a.target));
          if (a.target === localUid) buzz([60, 40, 60]);
          if (!rush) await captionFor(t('fx.block', { name: nameOf(state, a.target) }), '', 900);
        }
        break;
      }
      case 'blocked':
        play('block');
        popIcon(seatRect(a.pid), '🔒', 2.2);
        setMood(a.pid, 'annoyed', 3000);
        break;
      case 'lay': {
        play('lay');
        setMood(a.pid, 'cocky', 5000);
        if (mine) buzz([40, 30, 80]);
        burst(tableRect(), ALL, 26, 120);
        await banner(mine ? t('fx.layMine') : t('fx.lay', { name: nameOf(state, a.pid) }), t('fx.laySub'), 'lay', rush ? 600 : 1000);
        break;
      }
      case 'hit': {
        play('hit');
        const from = mine ? fromMine(a.card) : seatRect(a.pid);
        if (motion() && a.card) await flyCard(cardHTML(a.card), from, meldRect(a.owner, a.idx) || tableRect());
        ring(meldRect(a.owner, a.idx), HEX[a.card?.color] || '#ffd54a', 1.3);
        break;
      }
      case 'out':
        play('out');
        setMood(a.pid, 'cocky', 6000);
        if (mine) buzz([60, 40, 60, 40, 160]);
        burst(seatRect(a.pid), ALL, 30, 110);
        await banner(mine ? t('fx.outMine') : t('fx.out', { name: nameOf(state, a.pid) }), '', 'out', 1100);
        break;
      case 'deal':
        play('draw');
        break;
    }
    await sleep(rush ? 60 : 160);
  }

  // ---------- Queue: one effect at a time, faster when several pile up ----------
  let queue = Promise.resolve();
  let pending = 0;
  function enqueue(fn) {
    pending++;
    queue = queue.then(fn).catch(e => console.warn('[fx]', e)).finally(() => { pending--; });
  }

  return { prefs, setPref, play, buzz, burst, ring, popIcon, shake, banner, enqueue, onState,
           noteHand, setMood, moodOf, layer, sleep, motion };
})();

addStrings({
  'fx.took': ['{name} toma', '{name} takes'],
  'fx.discarded': ['{name} descarta', '{name} discards'],
  'fx.block': ['🔒 ¡{name}, bloqueado!', '🔒 {name}, blocked!'],
  'fx.lay': ['¡{name} bajó su etapa!', '{name} laid down their stage!'],
  'fx.layMine': ['¡Bajaste tu etapa!', 'You laid down your stage!'],
  'fx.laySub': ['Sus grupos ya están en la mesa', 'Their groups are on the table now'],
  'fx.out': ['¡{name} se quedó sin cartas!', '{name} is out of cards!'],
  'fx.outMine': ['¡Te quedaste sin cartas!', "You're out of cards!"]
});
