// ============================================================
// EXTRAS — everything around the rules (adapted from UNO Fiesta's extras.js)
//
// Loaded after app.js and shared.js; uses their globals (roomState, localUid, db, FX, t…).
// app.js calls into here through a few hooks, all guarded with `typeof`:
//   afterGameRender(state, firstDraw) — end of every renderGame()
//   seatFaceHTML(state, player)       — inside renderOpponents()
//   renderLobbyExtras(state, isHost)  — inside renderLobby()
//   afterWinnerRender(state)          — end of renderWinner()
// The last line of this file starts the app (init() in app.js).
// ============================================================

// ============================================================
// Faces on every seat
// ============================================================

addStrings({
  'mood.happy': ['Tranquilo', 'Relaxed'], 'mood.thinking': ['Pensando', 'Thinking'],
  'mood.smug': ['Satisfecho', 'Smug'], 'mood.annoyed': ['Molesto', 'Annoyed'],
  'mood.cocky': ['Casi lo tiene', 'Almost there'], 'mood.worried': ['Preocupado', 'Worried']
});
const FACE_INK = '#1b1030';
const FACE_PARTS = {
  happy:    `<circle cx="14" cy="17" r="2.2"/><circle cx="26" cy="17" r="2.2"/><path d="M14 25q6 5 12 0" fill="none" stroke="${FACE_INK}" stroke-width="2.2" stroke-linecap="round"/>`,
  thinking: `<circle cx="15" cy="15" r="2.2"/><circle cx="27" cy="15" r="2.2"/><path d="M11 11l6-1.5M23 9.5l6 1.5" stroke="${FACE_INK}" stroke-width="1.8" stroke-linecap="round"/><path d="M17 26h6" stroke="${FACE_INK}" stroke-width="2.2" stroke-linecap="round"/>`,
  smug:     `<path d="M11 17h6M23 17h6" stroke="${FACE_INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M13 24q8 5 14-2" fill="none" stroke="${FACE_INK}" stroke-width="2.2" stroke-linecap="round"/><path d="M22 12l7-2" stroke="${FACE_INK}" stroke-width="1.8" stroke-linecap="round"/>`,
  annoyed:  `<path d="M10 13l7 2.5M30 13l-7 2.5" stroke="${FACE_INK}" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="18" r="2"/><circle cx="26" cy="18" r="2"/><path d="M14 28q6-4 12 0" fill="none" stroke="${FACE_INK}" stroke-width="2.2" stroke-linecap="round"/>`,
  cocky:    `<circle cx="14" cy="17" r="2.2"/><path d="M23 17h6" stroke="${FACE_INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M11 11l6-1M23 10l6 2" stroke="${FACE_INK}" stroke-width="1.8" stroke-linecap="round"/><path d="M12 23q8 7 16 0z" fill="#fff" stroke="${FACE_INK}" stroke-width="1.8" stroke-linejoin="round"/>`,
  worried:  `<path d="M10 14l6-2M30 14l-6-2" stroke="${FACE_INK}" stroke-width="1.8" stroke-linecap="round"/><circle cx="14" cy="18" r="2.2"/><circle cx="26" cy="18" r="2.2"/><path d="M14 28q6-5 12 0" fill="none" stroke="${FACE_INK}" stroke-width="2.2" stroke-linecap="round"/><path d="M33 9c1.6 2.4 2.4 3.8 2.4 5a2.4 2.4 0 0 1-4.8 0c0-1.2.8-2.6 2.4-5z" fill="#7fd3ff"/>`
};
function faceHue(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}
function faceSVG(mood, name, size = 34) {
  return `<svg class="seat-face face-${mood}" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="20" cy="20" r="18" fill="hsl(${faceHue(name)} 60% 66%)" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
    <circle cx="13" cy="10" r="4" fill="#fff" opacity=".25"/>
    <g fill="${FACE_INK}">${FACE_PARTS[mood] || FACE_PARTS.happy}</g>
  </svg>`;
}
function seatMood(state, p) {
  const m = FX.moodOf(p.id);
  if (m) return m;
  if (state.laid?.[p.id] && p.cardCount <= 2) return 'cocky';
  if (state.blocked?.[p.id] > 0) return 'annoyed';
  if (state.players[state.currentPlayerIndex]?.id === p.id) return 'thinking';
  // further behind on the list than the leader → worried
  const lead = Math.max(...state.players.map(x => state.progress?.[x.id] || 0));
  if (lead - (state.progress?.[p.id] || 0) >= 2) return 'worried';
  return 'happy';
}
function seatFaceHTML(state, p) {
  const mood = seatMood(state, p);
  return `<span class="seat-face-wrap" title="${esc(t('mood.' + mood))}">${faceSVG(mood, p.name)}</span>`;
}

// ============================================================
// "Your turn" moment, near-out alert, hand fan, timer
// ============================================================

addStrings({
  'turn.yours': ['¡Tu turno!', 'Your turn!'], 'turn.yoursSub': ['Roba del mazo o del descarte', 'Draw from the deck or the discard pile'],
  'danger.other': ['¡A {name} le queda 1 carta!', '{name} has 1 card left!'], 'danger.otherSub': ['La ronda está por terminar', 'The round is about to end'],
  'timer.label': ['Tiempo por turno', 'Time per turn'], 'timer.off': ['Sin límite', 'No limit'], 'timer.s': ['{n} s', '{n} s'],
  'timer.desc': ['Si se acaba: robas del mazo y se descarta la carta que menos te sirve. Bajar la etapa siempre lo decides tú.',
                 "When time runs out you draw from the deck and the card you need least is discarded. Laying down is always your choice."],
  'rc.label': ['Reconectando…', 'Reconnecting…'], 'rc.turn': ['Reconectando… {s} s', 'Reconnecting… {s} s']
});

let _wasMyTurn = null, _countSeen = {}, _maxBehind = 0;
const myDrawTurn = s => isMyTurn(s) && s.stage === 'draw';
function afterGameRender(state, firstDraw) {
  const myTurn = myDrawTurn(state);
  if (!firstDraw && myTurn && _wasMyTurn === false) {
    FX.enqueue(async () => {
      if (!myDrawTurn(roomState)) return;
      FX.play('turn');
      FX.buzz([30, 50, 30]);
      await FX.banner(t('turn.yours'), t('turn.yoursSub'), 'turn', 800);
    });
  }
  _wasMyTurn = myTurn;
  // someone who has laid down is one card from going out
  for (const p of state.players) {
    const before = _countSeen[p.id];
    if (!firstDraw && p.id !== localUid && before !== undefined && before > 1 && p.cardCount === 1 && state.laid?.[p.id]) {
      const name = p.name;
      FX.enqueue(async () => {
        FX.play('danger');
        await FX.banner(t('danger.other', { name }), t('danger.otherSub'), 'danger', 1000);
      });
    }
    _countSeen[p.id] = p.cardCount;
  }
  const lead = Math.max(...state.players.map(x => state.progress?.[x.id] || 0));
  _maxBehind = Math.max(_maxBehind, lead - (state.progress?.[localUid] || 0));
  renderMyFace(state);
  fitHand();
  if (firstDraw) dealIn();
  updateTurnTimer(state);
  updateMenuDot(state);
  listenThrows();
}
function resetGameExtras() {
  _wasMyTurn = null; _countSeen = {}; _maxBehind = 0;
  _timer = { key: null, start: 0, fired: false };
}
function renderMyFace(state) {
  const label = document.getElementById('hand-label');
  if (!label) return;
  let el = document.getElementById('my-face');
  if (!el) {
    el = document.createElement('span');
    el.id = 'my-face';
    el.className = 'my-face';
    label.before(el);
  }
  const me = state.players.find(p => p.id === localUid);
  if (me) el.innerHTML = seatFaceHTML(state, me);
}
// The whole hand fits on screen in a slight fan
function fitHand() {
  const hand = document.getElementById('player-hand');
  const cards = [...(hand?.querySelectorAll('.card[data-id]') || [])];
  if (!hand || !cards.length) return;
  hand.classList.add('fitted');
  const n = cards.length, w = cards[0].offsetWidth || 60;
  const avail = hand.clientWidth - 8;
  const overlap = n > 1 ? Math.min(w * 0.62, Math.max(0, (n * w - avail) / (n - 1) + 2)) : 0;
  const k = Math.min(2.2, 50 / (n * n));
  hand.style.setProperty('--overlap', overlap + 'px');
  hand.style.setProperty('--fan', (n > 1 ? Math.min(4, 24 / n) : 0) + 'deg');
  cards.forEach((el, i) => {
    const off = i - (n - 1) / 2;
    el.style.setProperty('--i', i);
    el.style.setProperty('--n', n);
    el.style.setProperty('--lift', (off * off * k).toFixed(1) + 'px');
  });
}
window.addEventListener('resize', () => { if (roomState?.status === 'playing') fitHand(); });

// Deal: when a round has just been dealt, card backs fly from the deck to everyone
let _dealtFor = null;
function dealIn() {
  const s = roomState;
  if (!s || !FX.motion() || document.hidden) return;
  const key = `${currentRoomId}|${s.gameNo}|${s.round}`;
  if (_dealtFor === key) return;
  _dealtFor = key;
  if ((s.actions || []).some(a => a.type !== 'deal')) return;   // joined a round already under way
  const deck = document.querySelector('#draw-pile-area .card-back')?.getBoundingClientRect();
  if (!deck) return;
  const targets = [...document.querySelectorAll('#opponents-row .opponent'), document.getElementById('player-hand')]
    .map(el => el.getBoundingClientRect());
  const layer = FX.layer();
  targets.forEach((to, k) => {
    for (let i = 0; i < 3; i++) {
      const el = document.createElement('div');
      el.className = 'fx-fly';
      el.innerHTML = backHTML('fly-back');
      layer.appendChild(el);
      const a = { x: deck.left + deck.width / 2, y: deck.top + deck.height / 2 }, b = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
      el.animate([{ transform: `translate(${a.x - 30}px, ${a.y - 45}px) scale(.9)` }, { transform: `translate(${b.x - 30}px, ${b.y - 45}px) scale(.5) rotate(${Math.random() * 20 - 10}deg)`, opacity: .2 }],
        { duration: 380, delay: (i * targets.length + k) * 70, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }).onfinish = () => el.remove();
    }
  });
  FX.play('draw');
}

// ---- Turn timer ----
// Every device times the turn from the moment it saw it start (nothing extra is saved).
// Only the player whose turn it is acts when it runs out. Bots are never timed.
const TURN_TIMER_OPTIONS = [0, 45, 90];
let _timer = { key: null, start: 0, fired: false };
let _timerTick = null;
// The key is the same for a whole turn (drawing doesn't restart the clock): the room's
// turn counter (turnNo) changes only when the turn passes or a round is dealt.
function timerKey(state) {
  if (state.status !== 'playing' || !state.turnTimer || state.stage === 'roundEnd') return null;
  const cur = state.players[state.currentPlayerIndex];
  if (!cur || isBot(cur.id)) return null;
  return { actorId: cur.id, key: `${state.gameNo}|${state.round}|${state.turnNo || 0}|${cur.id}` };
}
function updateTurnTimer(state) {
  let bar = document.getElementById('turn-timer');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'turn-timer';
    bar.className = 'turn-timer hidden';
    bar.innerHTML = '<span class="tt-fill"></span><b class="tt-secs"></b>';
    document.getElementById('game-status')?.after(bar);
  }
  const ph = timerKey(state);
  const key = ph?.key || null;
  if (key !== _timer.key) _timer = { key, start: Date.now(), fired: false };
  bar.classList.toggle('hidden', !ph);
  if (ph && !_timerTick) _timerTick = setInterval(timerTick, 250);
  if (!ph && _timerTick) { clearInterval(_timerTick); _timerTick = null; }
  if (ph) timerTick();
}
function timerTick() {
  const state = roomState;
  const bar = document.getElementById('turn-timer');
  const ph = state && timerKey(state);
  if (!ph || !bar) { clearInterval(_timerTick); _timerTick = null; return; }
  const total = state.turnTimer * 1000;
  const left = total - (Date.now() - _timer.start);
  const secs = Math.max(0, Math.ceil(left / 1000));
  bar.querySelector('.tt-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, left / total))})`;
  bar.querySelector('.tt-secs').textContent = secs + ' s';
  bar.classList.toggle('low', left < 10000);
  const meActing = ph.actorId === localUid;
  bar.classList.toggle('mine', meActing);
  if (meActing && secs <= 5 && secs > 0 && bar.dataset.tick !== `${_timer.key}|${secs}`) {
    bar.dataset.tick = `${_timer.key}|${secs}`;
    FX.play('tick');
  }
  if (!meActing || left > 0 || _timer.fired) return;
  _timer.fired = true;
  timeoutMyTurn();
}
async function handleSetTurnTimer(sec) {
  if (!roomState || roomState.status !== 'lobby' || roomState.hostId !== localUid || !TURN_TIMER_OPTIONS.includes(sec)) return;
  await roomRef().update({ turnTimer: sec, lastActivity: FV.serverTimestamp() });
}

// One-button warning (uses the question window) — replaces alert()
addStrings({ 'notice.ok': ['Entendido', 'Got it'] });
async function showNotice(icon, title, msg) {
  const cancel = document.getElementById('draw-confirm-cancel');
  cancel.classList.add('hidden');
  await showDrawConfirm('yellow', icon, title, msg, t('notice.ok'));
  cancel.classList.remove('hidden');
}

// ============================================================
// Hold a card (or hover it on a computer) to see it big
// ============================================================

addStrings({
  'zoom.number': ['Carta de número. Sirve para grupos de iguales, escaleras y grupos de color. Vale {p} puntos si te queda en la mano.', 'Number card. Use it in sets, runs and colour groups. Worth {p} points if it is left in your hand.'],
  'zoom.wild': ['Comodín: hace de cualquier número o color. Cada grupo necesita al menos una carta normal. Vale 25 puntos si te queda.', 'Wild: stands in for any number or colour. Every group needs at least one normal card. Worth 25 points if left over.'],
  'zoom.skip': ['Bloqueo: descártalo y elige a quién bloquear; perderá su próximo turno. No va en grupos. Vale 15 puntos si te queda.', 'Block: discard it and choose who to block; they lose their next turn. It never goes in a group. Worth 15 points if left over.']
});
function zoomText(card) {
  if (E10.isWild(card)) return t('zoom.wild');
  if (E10.isSkip(card)) return t('zoom.skip');
  return t('zoom.number', { p: E10.cardPoints(card) });
}
let _zoomEl = null, _zoomTimer = null, _zoomSwallowClick = false;
function showZoom(cardEl) {
  const card = myHand(roomState).find(c => c.id === cardEl.dataset.id);
  if (!card) return;
  hideZoom();
  _zoomEl = document.createElement('div');
  _zoomEl.className = 'card-zoom';
  _zoomEl.innerHTML = `<div class="zoom-card">${cardHTML(card)}</div><p>${esc(zoomText(card))}</p>`;
  document.body.appendChild(_zoomEl);
  const r = cardEl.getBoundingClientRect(), zr = _zoomEl.getBoundingClientRect();
  _zoomEl.style.left = Math.max(8, Math.min(innerWidth - zr.width - 8, r.left + r.width / 2 - zr.width / 2)) + 'px';
  _zoomEl.style.top  = (r.top - zr.height - 12 > 8 ? r.top - zr.height - 12 : Math.min(innerHeight - zr.height - 8, r.bottom + 12)) + 'px';
  FX.play('select');
}
function hideZoom() { clearTimeout(_zoomTimer); _zoomEl?.remove(); _zoomEl = null; }
(function setupZoom() {
  const isCard = e => e.target.closest?.('#player-hand .card[data-id]');
  let sx = 0, sy = 0, clicked = null;
  document.addEventListener('pointerdown', e => {
    const el = isCard(e);
    if (!el || e.pointerType === 'mouse') return;
    sx = e.clientX; sy = e.clientY;
    clearTimeout(_zoomTimer);
    _zoomTimer = setTimeout(() => { showZoom(el); _zoomSwallowClick = true; FX.buzz(15); }, 450);
  });
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) clearTimeout(_zoomTimer);
  });
  ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, e => {
    if (e.pointerType !== 'mouse') { clearTimeout(_zoomTimer); if (_zoomEl) setTimeout(hideZoom, 80); }
  }));
  document.addEventListener('click', e => {
    const el = isCard(e);
    if (_zoomSwallowClick && el) { e.stopPropagation(); e.preventDefault(); }
    else if (el) { hideZoom(); clicked = el.dataset.id; }
    _zoomSwallowClick = false;
  }, true);
  document.addEventListener('contextmenu', e => { if (isCard(e)) e.preventDefault(); });
  document.addEventListener('mouseover', e => {
    const el = isCard(e);
    if (!el || el.dataset.id === clicked) return;
    clearTimeout(_zoomTimer);
    _zoomTimer = setTimeout(() => {
      const now = document.querySelector(`#player-hand .card[data-id="${el.dataset.id}"]`);
      if (now?.matches(':hover') && el.dataset.id !== clicked) showZoom(now);
    }, 900);
  });
  document.addEventListener('mouseout', e => {
    const el = isCard(e);
    if (el && !e.relatedTarget?.closest?.(`#player-hand .card[data-id="${el.dataset.id}"]`)) { hideZoom(); clicked = null; }
  });
})();

// ============================================================
// Settings menu in the game's top bar (+ rules window)
// ============================================================

addStrings({
  'menu.game': ['Partida', 'Game'], 'menu.end': ['Votar para terminar la partida', 'Vote to end the game'],
  'menu.sound': ['Sonido', 'Sound'], 'menu.music': ['Música de fondo', 'Background music'],
  'menu.sfx': ['Efectos de sonido', 'Sound effects'], 'menu.volume': ['Volumen', 'Volume'],
  'menu.notif': ['Avisos cuando es tu turno', 'Alerts when it is your turn'],
  'menu.shared': ['Música compartida', 'Shared music'], 'menu.screen': ['Pantalla', 'Display'],
  'menu.vibrate': ['Vibración', 'Vibration'], 'menu.calm': ['Modo calma (menos movimiento)', 'Calm mode (less motion)'],
  'menu.lang': ['Idioma', 'Language'], 'menu.title': ['Ajustes', 'Settings']
});
function toggleGameMenu(e) {
  e?.stopPropagation();
  const menu = document.getElementById('game-menu');
  const open = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !open);
  document.getElementById('menu-btn')?.setAttribute('aria-expanded', String(open));
  if (open) syncMenu();
}
function closeGameMenu() {
  document.getElementById('game-menu')?.classList.add('hidden');
  document.getElementById('menu-btn')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', e => {
  const menu = document.getElementById('game-menu');
  if (!menu || menu.classList.contains('hidden')) return;
  const row = e.target.closest('.menu-row');
  if (row && menu.contains(row)) {
    if (!e.target.closest('button, input')) { row.querySelector('button')?.click(); return; }
    if (e.target.closest('#spotify-btn, #lastfm-btn, #end-game-btn')) closeGameMenu();
    return;
  }
  if (!menu.contains(e.target) && !e.target.closest('#menu-btn')) closeGameMenu();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeGameMenu(); hideZoom(); closeRules(); } });
function toggleFxPref(key) {
  FX.setPref(key, !FX.prefs[key]);
  if (key === 'sfx' && FX.prefs.sfx) FX.play('pop');
  if (key === 'vibrate' && FX.prefs.vibrate) FX.buzz(40);
  syncMenu();
}
function setFxVolume(v) {
  FX.setPref('vol', Math.max(0, Math.min(1, v / 100)));
  clearTimeout(setFxVolume._t);
  setFxVolume._t = setTimeout(() => FX.play('pop'), 120);
}
function syncMenu() {
  for (const key of ['sfx', 'vibrate', 'calm']) {
    document.getElementById(`${key}-toggle-btn`)?.setAttribute('aria-pressed', String(!!FX.prefs[key]));
  }
  const vol = document.getElementById('sfx-volume');
  if (vol) { vol.value = Math.round(FX.prefs.vol * 100); vol.disabled = !FX.prefs.sfx; }
  if (!navigator.vibrate) document.getElementById('vibrate-toggle-btn')?.closest('.menu-row')?.classList.add('hidden');
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('selected', b.dataset.lang === LANG));
}
function updateMenuDot(state) {
  const votes = state.endVotes || [];
  document.getElementById('menu-dot')?.classList.toggle('hidden', !(votes.length && !votes.includes(localUid)));
}
function openRules() { renderRulesLists(); document.getElementById('rules-modal')?.classList.remove('hidden'); }
function closeRules() { document.getElementById('rules-modal')?.classList.add('hidden'); }
function rulesBackdropClick(e) { if (e.target.id === 'rules-modal') closeRules(); }
// The three lists written out in the rules window
function renderRulesLists() {
  const el = document.getElementById('rules-lists');
  if (!el) return;
  el.innerHTML = E10.LIST_IDS.map(id => `<details class="rules-list"><summary><b>${t('list.' + id)}</b> · ${esc(t('list.' + id + 'Desc'))}</summary>
    <ol>${E10.listOf(id).map(g => `<li>${esc(goalText(g))}</li>`).join('')}</ol></details>`).join('');
}
document.addEventListener('langchange', () => {
  syncMenu();
  updateStatsLink();
  renderRulesLists();
  const s = roomState;
  if (!s) return;
  if (s.status === 'lobby') renderLobby(s);
  else if (s.status === 'playing') renderGame(s);
  else if (s.status === 'ended') renderWinner(s);
});

// ============================================================
// Awards, room score, winner celebration, my stats and badges
// (the counts are written by the moves themselves: stats.<pid>.<count> on the room)
// ============================================================

addStrings({
  'win.series': ['Marcador de la sala', 'Room score'], 'win.awards': ['Premios de la partida', 'Match awards'],
  'win.newBadge': ['¡Nueva insignia!', 'New badge!'],
  'aw.hits': ['Rellenador', 'Filler'], 'aw.hitsWhy': ['añadió {n} cartas a la mesa', 'added {n} cards to the table'],
  'aw.blocks': ['Muro', 'The Wall'], 'aw.blocksWhy': ['bloqueó {n} veces', 'blocked {n} times'],
  'aw.blocked': ['Blanco fácil', 'Easy target'], 'aw.blockedWhy': ['lo bloquearon {n} veces', 'blocked {n} times'],
  'aw.took': ['Pescador', 'Fisher'], 'aw.tookWhy': ['tomó {n} cartas del descarte', 'took {n} cards from the discard pile'],
  'aw.out': ['Relámpago', 'Lightning'], 'aw.outWhy': ['cerró {n} rondas', 'ended {n} rounds'],
  'aw.first': ['Madrugador', 'Early bird'], 'aw.firstWhy': ['fue el primero en bajar {n} veces', 'laid down first {n} times'],
  'stats.open': ['Tus estadísticas e insignias', 'Your stats and badges'], 'stats.title': ['Tus estadísticas', 'Your stats'],
  'stats.games': ['Partidas', 'Games'], 'stats.wins': ['Victorias', 'Wins'], 'stats.rate': ['% victorias', 'Win rate'],
  'stats.streak': ['Mejor racha', 'Best streak'], 'stats.laid': ['Etapas bajadas', 'Stages laid'],
  'stats.hits': ['Cartas añadidas', 'Cards added'], 'stats.blocks': ['Bloqueos', 'Blocks'], 'stats.out': ['Rondas cerradas', 'Rounds ended'],
  'stats.badges': ['Insignias', 'Badges'], 'stats.local': ['Se guardan en este dispositivo.', 'Saved on this device.'],
  'stats.close': ['Cerrar', 'Close'], 'stats.none': ['Juega una partida para empezar.', 'Play a game to get started.'],
  'b.first': ['Primera victoria', 'First win'], 'b.firstWhy': ['Gana una partida', 'Win a game'],
  'b.perfect': ['Sin tropiezos', 'Clean sweep'], 'b.perfectWhy': ['Gana sin repetir ninguna etapa', 'Win without repeating a stage'],
  'b.blocker': ['Candado', 'Padlock'], 'b.blockerWhy': ['Bloquea a alguien', 'Block someone'],
  'b.filler': ['Rellenador', 'Filler'], 'b.fillerWhy': ['Añade 5 cartas a la mesa en una partida', 'Add 5 cards to the table in one game'],
  'b.out': ['Cierre', 'Closer'], 'b.outWhy': ['Quédate sin cartas para cerrar una ronda', 'Run out of cards to end a round'],
  'b.comeback': ['Remontada', 'Comeback'], 'b.comebackWhy': ['Gana después de ir 2 etapas por detrás', 'Win after being 2 stages behind'],
  'b.hard': ['Escalador', 'Climber'], 'b.hardWhy': ['Gana con la lista Difícil', 'Win on the Hard list'],
  'b.streak': ['Racha de 3', 'Hat trick'], 'b.streakWhy': ['Gana 3 partidas seguidas', 'Win 3 games in a row'],
  'b.veteran': ['Veterano', 'Veteran'], 'b.veteranWhy': ['Juega 10 partidas', 'Play 10 games'],
  'b.legend': ['Leyenda', 'Legend'], 'b.legendWhy': ['Gana 10 partidas', 'Win 10 games']
});
function onFxEvents() { /* counts are saved by the moves in app.js; nothing to do here */ }

// Room score: the host adds the win once per game (gameNo + seriesDone on the room)
let _seriesSavedFor = null;
function saveSeriesOnEnd(state) {
  if (state.hostId !== localUid || !state.winnerName || state.seriesDone || !currentRoomId) return;
  const gameKey = `${currentRoomId}|${state.gameNo || 0}`;
  if (_seriesSavedFor === gameKey) return;
  _seriesSavedFor = gameKey;
  roomRef().update(new firebase.firestore.FieldPath('series', state.winnerName), FV.increment(1), 'seriesDone', true).catch(() => {});
}
const AWARDS = [
  { id: 'first',   icon: '🌅', stat: 'firstLaid', min: 2 },
  { id: 'out',     icon: '⚡', stat: 'wentOut',   min: 2 },
  { id: 'hits',    icon: '🧩', stat: 'hits',      min: 3 },
  { id: 'blocks',  icon: '🧱', stat: 'blocks',    min: 2 },
  { id: 'blocked', icon: '🎯', stat: 'blocked',   min: 2 },
  { id: 'took',    icon: '🎣', stat: 'took',      min: 4 }
];
function matchAwards(state) {
  const stats = state.stats || {};
  const out = [];
  for (const a of AWARDS) {
    let best = null, bestN = a.min - 1, tie = false;
    for (const p of state.players) {
      const n = stats[p.id]?.[a.stat] || 0;
      if (n > bestN) { best = p; bestN = n; tie = false; } else if (n === bestN && best) tie = true;
    }
    if (best && !tie) out.push({ ...a, name: best.name, n: bestN });
  }
  return out;
}

const MY_STATS_KEY = 'etapaMyStats';
const BADGES = [
  { id: 'first',    icon: '🏆', test: c => c.won },
  { id: 'perfect',  icon: '💎', test: c => c.won && !(c.ms.missed || 0) },
  { id: 'blocker',  icon: '🔒', test: c => (c.ms.blocks || 0) >= 1 },
  { id: 'filler',   icon: '🧩', test: c => (c.ms.hits || 0) >= 5 },
  { id: 'out',      icon: '🏁', test: c => (c.ms.wentOut || 0) >= 1 },
  { id: 'comeback', icon: '🚀', test: c => c.won && c.behind >= 2 },
  { id: 'hard',     icon: '🧗', test: c => c.won && c.list === 'dificil' },
  { id: 'streak',   icon: '🔥', test: c => c.s.streak >= 3 },
  { id: 'veteran',  icon: '🎖️', test: c => c.s.games >= 10 },
  { id: 'legend',   icon: '👑', test: c => c.s.wins >= 10 }
];
function loadMyStats() {
  const base = { games: 0, wins: 0, streak: 0, best: 0, laid: 0, hits: 0, blocks: 0, out: 0, badges: {}, recorded: [] };
  try { return Object.assign(base, JSON.parse(localStorage.getItem(MY_STATS_KEY) || '{}')); } catch (_) { return base; }
}
function saveMyStats(s) { try { localStorage.setItem(MY_STATS_KEY, JSON.stringify(s)); } catch (_) {} }
function recordMyGame(state, gameKey) {
  if (!state.players?.some(p => p.id === localUid)) return [];
  const s = loadMyStats();
  if (s.recorded.includes(gameKey)) return [];
  s.recorded = [...s.recorded, gameKey].slice(-30);
  const won = state.winner === localUid;
  const ms = state.stats?.[localUid] || {};
  s.games++;
  if (won) { s.wins++; s.streak++; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
  s.laid += ms.laid || 0; s.hits += ms.hits || 0; s.blocks += ms.blocks || 0; s.out += ms.wentOut || 0;
  const ctx = { s, won, ms, behind: _maxBehind, list: state.listId };
  const fresh = BADGES.filter(b => !s.badges[b.id] && b.test(ctx));
  for (const b of fresh) s.badges[b.id] = new Date().toISOString().slice(0, 10);
  saveMyStats(s);
  return fresh;
}

function confetti(ms = 3500, count = 170) {
  if (!FX.motion()) return;
  const cv = document.createElement('canvas');
  cv.className = 'fx-confetti';
  cv.width = innerWidth * devicePixelRatio;
  cv.height = innerHeight * devicePixelRatio;
  FX.layer().appendChild(cv);
  const g = cv.getContext('2d');
  g.scale(devicePixelRatio, devicePixelRatio);
  const cols = ['#f07b1d', '#16a5a5', '#8c5ce0', '#e8457f', '#ffd54a', '#ffffff'];
  const bits = Array.from({ length: count }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .6,
    vx: (Math.random() - .5) * 2.4, vy: 2 + Math.random() * 3.2, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
    w: 7 + Math.random() * 5, h: 10 + Math.random() * 6, c: cols[Math.floor(Math.random() * cols.length)]
  }));
  const t0 = performance.now();
  (function frame(now) {
    const age = now - t0;
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalAlpha = Math.max(0, Math.min(1, (ms - age) / 600));
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.r += b.vr; b.vy += .03;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r);
      g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2)));
      g.restore();
    }
    if (age < ms) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

let _celebrated = null;
function afterWinnerRender(state) {
  saveSeriesOnEnd(state);
  const standings = document.getElementById('winner-standings');
  if (!standings) return;
  let extra = document.getElementById('winner-extra');
  if (!extra) {
    extra = document.createElement('div');
    extra.id = 'winner-extra';
    extra.className = 'winner-extra';
    standings.after(extra);
  }
  const awards = matchAwards(state);
  const series = Object.entries(state.series || {}).sort((a, b) => b[1] - a[1]);
  const total = series.reduce((n, [, w]) => n + w, 0);
  extra.innerHTML =
    (awards.length ? `<div class="win-sec"><div class="mode-label">${t('win.awards')}</div><div class="award-list">${awards.map(a =>
      `<div class="award"><span class="award-icon">${a.icon}</span><span class="award-text"><b>${t('aw.' + a.id)}</b><span class="award-who">${esc(a.name)}</span><span class="award-why">${t('aw.' + a.id + 'Why', { n: a.n })}</span></span></div>`).join('')}</div></div>` : '') +
    (total >= 2 ? `<div class="win-sec"><div class="mode-label">${t('win.series')}</div><div class="series">${series.map(([name, w]) =>
      `<span class="series-item ${name === state.winnerName ? 'lead' : ''}">${esc(name)} <b>${w}</b></span>`).join('')}</div></div>` : '');
  const gameKey = `${currentRoomId}|${state.gameNo || 0}|${state.winner}`;
  if (_celebrated === gameKey) return;
  _celebrated = gameKey;
  const won = state.winner === localUid;
  FX.play(won ? 'win' : 'lose');
  if (won) FX.buzz([60, 40, 60, 40, 160]);
  confetti(won ? 4200 : 2600, won ? 200 : 90);
  setTimeout(() => {
    const fresh = recordMyGame(roomState || state, gameKey);
    fresh.forEach((b, i) => setTimeout(() => badgeToast(b), 600 + i * 1600));
    updateStatsLink();
  }, 1200);
}
function badgeToast(b) {
  const el = document.createElement('div');
  el.className = 'badge-toast';
  el.innerHTML = `<span class="bt-icon">${b.icon}</span><span><small>${t('win.newBadge')}</small><b>${t('b.' + b.id)}</b><span>${t('b.' + b.id + 'Why')}</span></span>`;
  document.body.appendChild(el);
  FX.play('truth');
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
}
function openMyStats() {
  const s = loadMyStats();
  const rate = s.games ? Math.round(100 * s.wins / s.games) + '%' : '—';
  const tile = (k, v) => `<div class="st-tile"><b>${v}</b><span>${t('stats.' + k)}</span></div>`;
  let modal = document.getElementById('stats-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'stats-modal';
    modal.className = 'spotify-modal';
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });
    document.body.appendChild(modal);
  }
  modal.innerHTML = `<div class="spotify-modal-card stats-card">
    <h3 class="spotify-modal-title">🏅 ${t('stats.title')}</h3>
    ${s.games ? '' : `<p class="spotify-modal-desc">${t('stats.none')}</p>`}
    <div class="st-grid">${tile('games', s.games)}${tile('wins', s.wins)}${tile('rate', rate)}${tile('streak', s.best)}
      ${tile('laid', s.laid)}${tile('hits', s.hits)}${tile('blocks', s.blocks)}${tile('out', s.out)}</div>
    <div class="mode-label" style="align-self:flex-start">${t('stats.badges')} · ${Object.keys(s.badges).length}/${BADGES.length}</div>
    <div class="badge-grid">${BADGES.map(b => `<div class="badge ${s.badges[b.id] ? 'got' : 'locked'}">
      <span class="badge-icon">${b.icon}</span><b>${t('b.' + b.id)}</b><span>${t('b.' + b.id + 'Why')}</span></div>`).join('')}</div>
    <p class="spotify-modal-desc">${t('stats.local')}</p>
    <div class="spotify-modal-btns"><button class="btn btn-primary btn-sm" onclick="document.getElementById('stats-modal').classList.add('hidden')">${t('stats.close')}</button></div>
  </div>`;
  modal.classList.remove('hidden');
}
function updateStatsLink() {
  const el = document.getElementById('stats-link-count');
  if (!el) return;
  const s = loadMyStats();
  el.textContent = s.games ? ` · ${s.wins}/${s.games}` : '';
}

// ============================================================
// Reconnect grace countdown
// ============================================================
setInterval(() => {
  const state = roomState;
  if (!state || state.status !== 'playing') return;
  document.querySelectorAll('.rc-badge').forEach(b => {
    const left = Math.max(0, Math.ceil((RECONNECT_TURN_GRACE - (Date.now() - +b.dataset.since)) / 1000));
    b.textContent = b.dataset.turn === '1' ? t('rc.turn', { s: left }) : t('rc.label');
  });
  checkReconnectGrace(state);
}, 1000);

// ============================================================
// Throw reactions at players (Realtime Database rooms/<code>/reactions)
// ============================================================

addStrings({ 'throw.title': ['Lanzar a {name}', 'Throw at {name}'] });
const THROWABLES = ['🍅', '🎉', '🧱', '👏', '💐', '🤡'];
let _throwPicker = null, _lastThrow = 0, _reactRef = null, _reactRoom = null;
function openThrowPicker(seatEl) {
  closeThrowPicker();
  const pid = seatEl.dataset.uid;
  const p = roomState?.players.find(x => x.id === pid);
  if (!p) return;
  _throwPicker = document.createElement('div');
  _throwPicker.className = 'throw-picker';
  _throwPicker.innerHTML = `<div class="tp-title">${esc(t('throw.title', { name: p.name }))}</div>
    <div class="tp-row">${THROWABLES.map(e => `<button type="button" class="tp-btn" data-emoji="${e}">${e}</button>`).join('')}</div>`;
  document.body.appendChild(_throwPicker);
  const r = seatEl.getBoundingClientRect(), pr = _throwPicker.getBoundingClientRect();
  _throwPicker.style.left = Math.max(8, Math.min(innerWidth - pr.width - 8, r.left + r.width / 2 - pr.width / 2)) + 'px';
  _throwPicker.style.top  = (r.bottom + 8) + 'px';
  _throwPicker.addEventListener('click', e => {
    const b = e.target.closest('.tp-btn');
    if (!b) return;
    sendThrow(pid, b.dataset.emoji);
    closeThrowPicker();
  });
}
function closeThrowPicker() { _throwPicker?.remove(); _throwPicker = null; }
document.addEventListener('click', e => {
  if (_throwPicker && !_throwPicker.contains(e.target)) { closeThrowPicker(); if (!e.target.closest('.opponent')) return; }
  const seat = e.target.closest('#opponents-row .opponent');
  if (!seat || roomState?.status !== 'playing') return;
  openThrowPicker(seat);
});
function sendThrow(to, emoji) {
  if (!currentRoomId || Date.now() - _lastThrow < 1200) return;
  _lastThrow = Date.now();
  const ref = rtdb.ref(`rooms/${currentRoomId}/reactions`).push();
  ref.set({ from: localUid, to, emoji, t: firebase.database.ServerValue.TIMESTAMP })
    .then(() => setTimeout(() => ref.remove().catch(() => {}), 8000))
    .catch(err => console.warn('[throw]', err));
}
let _serverOffset = 0;
try { rtdb.ref('.info/serverTimeOffset').on('value', s => { _serverOffset = s.val() || 0; }); } catch (_) {}
function listenThrows() {
  if (_reactRoom === currentRoomId) return;
  _reactRef?.off();
  _reactRef = null;
  _reactRoom = currentRoomId;
  if (!currentRoomId) return;
  _reactRef = rtdb.ref(`rooms/${currentRoomId}/reactions`).limitToLast(5);
  _reactRef.on('child_added', snap => {
    const r = snap.val();
    if (!r || Date.now() + _serverOffset - (r.t || 0) > 6000) return;
    showThrow(r.from, r.to, r.emoji);
  });
}
function seatOfThrow(pid) {
  if (pid === localUid) return document.getElementById('player-hand')?.getBoundingClientRect();
  return document.querySelector(`.opponent[data-uid="${CSS.escape(pid)}"]`)?.getBoundingClientRect();
}
function showThrow(from, to, emoji) {
  if (document.hidden || !THROWABLES.includes(emoji)) return;
  const a = seatOfThrow(from) || { left: innerWidth / 2, top: innerHeight, width: 0, height: 0 };
  const b = seatOfThrow(to);
  if (!b) return;
  const el = document.createElement('div');
  el.className = 'fx-icon fx-throw';
  el.textContent = emoji;
  FX.layer().appendChild(el);
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
  const land = () => {
    el.remove();
    const splat = emoji === '🍅' ? ['#e53935', '#ff6b6b', '#8b0000'] : emoji === '💐' ? ['#ff8fc7', '#ffd54a', '#7dffb0'] : ['#ffffff', '#ffd54a', '#16a5a5'];
    FX.burst(b, splat, 12, 50);
    FX.popIcon(b, emoji, 1.8);
    FX.play('pop');
    if (to === localUid) FX.buzz(30);
    FX.shake(to === localUid ? document.getElementById('player-hand') : document.querySelector(`.opponent[data-uid="${CSS.escape(to)}"]`));
  };
  if (!FX.motion()) { land(); return; }
  const mx = (ax + bx) / 2, my = Math.min(ay, by) - 90;
  el.animate([
    { transform: `translate(${ax}px, ${ay}px) translate(-50%,-50%) rotate(0) scale(.8)` },
    { transform: `translate(${mx}px, ${my}px) translate(-50%,-50%) rotate(360deg) scale(1.3)`, offset: .5 },
    { transform: `translate(${bx}px, ${by}px) translate(-50%,-50%) rotate(720deg) scale(1)` }
  ], { duration: 650, easing: 'ease-in-out' }).onfinish = land;
}

// ============================================================
// "Jugar contra bots" · bot level picked by the host
// ============================================================

addStrings({
  'land.bots': ['Jugar contra bots', 'Play against bots'], 'land.defaultName': ['Jugador', 'Player'],
  'bots.level': ['Nivel de los bots', 'Bot level'],
  'bots.easy': ['Fácil', 'Easy'], 'bots.normal': ['Normal', 'Normal'], 'bots.hard': ['Difícil', 'Hard'],
  'bots.easyDesc': ['Descartan sin pensar mucho y a veces se olvidan de añadir cartas a la mesa.', "They discard without much thought and sometimes forget to add cards to the table."],
  'bots.normalDesc': ['Saben qué cartas guardar y aprovechan el descarte.', 'They know which cards to keep and use the discard pile well.'],
  'bots.hardDesc': ['No regalan nada y siempre bloquean al que va ganando.', 'They give nothing away and always block whoever is winning.'],
  'err.generic': ['Algo salió mal. Intenta de nuevo.', 'Something went wrong. Try again.']
});
const waitFor = (test, ms = 8000) => new Promise(res => {
  const t0 = Date.now();
  (function check() { if (test()) return res(true); if (Date.now() - t0 > ms) return res(false); setTimeout(check, 120); })();
});
let _quickBusy = false;
async function handleQuickBots() {
  if (_quickBusy) return;
  const input = document.getElementById('player-name');
  if (!input.value.trim()) input.value = t('land.defaultName');
  _quickBusy = true;
  try {
    await handleCreate();
    if (!currentRoomId) return;
    await waitFor(() => roomState?.players?.length >= 1);
    const bots = [];
    for (let i = 0; i < 3; i++) bots.push(makeBot([...roomState.players, ...bots]));
    await roomRef().update({ players: FV.arrayUnion(...bots), lastActivity: FV.serverTimestamp() });
    await waitFor(() => roomState?.players?.length >= 4);
    await handleStart();
  } catch (e) {
    console.error('quick bots failed', e);
    showLandingError(t('err.generic'));
  } finally { _quickBusy = false; }
}
async function handleSetBotLevel(level) {
  if (!roomState || roomState.status !== 'lobby' || roomState.hostId !== localUid || !BOT_LEVELS[level]) return;
  await roomRef().update({ botLevel: level, lastActivity: FV.serverTimestamp() });
}

// ============================================================
// Invite link, QR code, WhatsApp
// ============================================================

addStrings({
  'inv.title': ['Invita a tus amigos', 'Invite your friends'], 'inv.copy': ['Copiar enlace', 'Copy link'],
  'inv.copied': ['¡Copiado!', 'Copied!'], 'inv.whatsapp': ['WhatsApp', 'WhatsApp'], 'inv.share': ['Compartir', 'Share'],
  'inv.qr': ['Código QR', 'QR code'], 'inv.qrHelp': ['Escanéalo con la cámara del móvil para entrar.', 'Scan it with a phone camera to join.'],
  'inv.msg': ['¡Juega Etapa10 conmigo! Entra aquí: {url}', 'Play Etapa10 with me! Join here: {url}'],
  'inv.joining': ['Entrando en la sala {code}…', 'Joining room {code}…'],
  'inv.needName': ['Escribe tu nombre y pulsa Unirse para entrar en la sala {code}.', 'Type your name and press Join to enter room {code}.']
});
const inviteURL = () => `${location.origin}${location.pathname}?sala=${currentRoomId}`;
let _qrOpen = false;
function inviteHTML() {
  return `<div class="lobby-row invite">
    <div class="mode-label">${t('inv.title')}</div>
    <div class="invite-btns">
      <button type="button" class="seg-btn" onclick="copyInviteLink(this)">🔗 ${t('inv.copy')}</button>
      <a class="seg-btn inv-wa" href="https://wa.me/?text=${encodeURIComponent(t('inv.msg', { url: inviteURL() }))}" target="_blank" rel="noopener">💬 ${t('inv.whatsapp')}</a>
      ${navigator.share ? `<button type="button" class="seg-btn" onclick="shareInvite()">📤 ${t('inv.share')}</button>` : ''}
      <button type="button" class="seg-btn" onclick="toggleInviteQR()" aria-expanded="${_qrOpen}">▦ ${t('inv.qr')}</button>
    </div>
    <div class="invite-qr ${_qrOpen ? '' : 'hidden'}"><div id="invite-qr-code"></div><p class="mode-desc">${t('inv.qrHelp')}</p></div>
  </div>`;
}
function copyInviteLink(btn) {
  const done = () => { btn.textContent = '✓ ' + t('inv.copied'); setTimeout(() => { btn.textContent = '🔗 ' + t('inv.copy'); }, 1500); };
  navigator.clipboard?.writeText(inviteURL()).then(done, done) ?? done();
}
function shareInvite() { navigator.share?.({ title: 'Etapa10', url: inviteURL() }).catch(() => {}); }
function toggleInviteQR() { _qrOpen = !_qrOpen; if (roomState) renderLobby(roomState); }
let _qrLib = null;
function drawInviteQR() {
  const box = document.getElementById('invite-qr-code');
  if (!box) return;
  _qrLib = _qrLib || new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
  _qrLib.then(() => {
    if (box.dataset.url === inviteURL()) return;
    box.innerHTML = '';
    box.dataset.url = inviteURL();
    new QRCode(box, { text: inviteURL(), width: 172, height: 172, colorDark: '#0b1a26', colorLight: '#ffffff' });
  }).catch(() => { _qrLib = null; box.textContent = t('err.generic'); });
}
async function handleInviteParam() {
  const code = new URLSearchParams(location.search).get('sala');
  if (!code) return;
  history.replaceState(null, '', location.pathname);
  if (currentRoomId) return;
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  document.getElementById('room-code-input').value = clean;
  document.getElementById('join-form').classList.remove('hidden');
  const name = document.getElementById('player-name');
  if (name.value.trim()) {
    showLandingError(t('inv.joining', { code: clean }));
    await waitFor(() => !!localUid, 6000);
    handleJoin();
  } else {
    showLandingError(t('inv.needName', { code: clean }));
    name.focus();
  }
}
(function rememberName() {
  const input = document.getElementById('player-name');
  try { if (!input.value) input.value = localStorage.getItem('etapaName') || ''; } catch (_) {}
  input.addEventListener('change', () => { try { localStorage.setItem('etapaName', input.value.trim()); } catch (_) {} });
})();

// ============================================================
// LOBBY EXTRAS (stage list, invite, turn timer, bot level)
// ============================================================
let _listOpen = false;
function toggleListPreview() { _listOpen = !_listOpen; if (roomState) renderLobby(roomState); }
function renderLobbyExtras(state, isHost) {
  resetGameExtras();
  let area = document.getElementById('lobby-extras-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'lobby-extras-area';
    area.className = 'lobby-extras-area';
    document.querySelector('.lobby-card').insertBefore(area, document.querySelector('.lobby-actions'));
  }
  const seg = (items, cur, fn) => items.map(([val, label]) => isHost
    ? `<button type="button" class="seg-btn ${val === cur ? 'selected' : ''}" onclick="${fn}(${JSON.stringify(val).replace(/"/g, '&quot;')})">${label}</button>`
    : `<span class="seg-btn ${val === cur ? 'selected' : 'dim'}">${label}</span>`).join('');
  const listId = state.listId || 'clasica';
  const timer = state.turnTimer || 0;
  const level = state.botLevel || 'normal';
  const hasBots = state.players.some(p => isBot(p.id));
  area.innerHTML = `
    <div class="lobby-row">
      <div class="mode-label">${t('list.label')}</div>
      <div class="seg">${seg(E10.LIST_IDS.map(id => [id, t('list.' + id)]), listId, 'handleSetList')}</div>
      <p class="mode-desc">${t('list.' + listId + 'Desc')} <button type="button" class="link-btn" onclick="toggleListPreview()">${_listOpen ? t('list.hide') : t('list.show')}</button></p>
      ${_listOpen ? `<ol class="list-preview">${E10.listOf(listId).map(g => `<li>${esc(goalText(g))}</li>`).join('')}</ol>` : ''}
    </div>
    ${inviteHTML()}
    <div class="lobby-row">
      <div class="mode-label">${t('timer.label')}</div>
      <div class="seg">${seg(TURN_TIMER_OPTIONS.map(s => [s, s ? t('timer.s', { n: s }) : t('timer.off')]), timer, 'handleSetTurnTimer')}</div>
      ${timer ? `<p class="mode-desc">${t('timer.desc')}</p>` : ''}
    </div>
    ${hasBots ? `<div class="lobby-row">
      <div class="mode-label">${t('bots.level')}</div>
      <div class="seg">${seg(['easy', 'normal', 'hard'].map(l => [l, t('bots.' + l)]), level, 'handleSetBotLevel')}</div>
      <p class="mode-desc">${t('bots.' + level + 'Desc')}</p>
    </div>` : ''}`;
  if (_qrOpen) drawInviteQR();
}

// Start-screen card fan: four of our own cards behind the name
(function titleFan() {
  const fan = document.getElementById('title-fan');
  if (fan) fan.innerHTML = [{ color: 'orange', value: '3' }, { color: 'teal', value: '4' }, { color: 'wild', value: 'wild' }, { color: 'pink', value: '6' }, { color: 'purple', value: '7' }]
    .map(c => cardHTML(c)).join('');
})();

applyStaticI18n();
syncMenu();
updateStatsLink();
renderRulesLists();
init();

// Install as an app: the service worker keeps a copy of the page for when the network fails
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
