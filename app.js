// ============================================================
// ETAPA10 — online card game (Firebase), climb a list of stages with sets, runs and colours
//
// Built on UNO Fiesta's room system (Desktop/unofiesta). The rules themselves are in
// rules.js (E10); this file deals, keeps turns, saves the room and draws the table.
// Chat, music, Spotify, Last.fm and voice are in shared.js, unchanged from Fiesta.
//
// Every change to a game goes through one Firestore transaction (act()), so two players
// tapping at the same moment can never both move. Bots are played by the host's device.
// ============================================================

const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyDD88huoZNmnG8HKPb0aYYFUl5L_-tjVzQ",
  authDomain:        "unomentiroso-b5742.firebaseapp.com",
  projectId:         "unomentiroso-b5742",
  storageBucket:     "unomentiroso-b5742.firebasestorage.app",
  messagingSenderId: "771588309649",
  appId:             "1:771588309649:web:f2e1f4450a2975f1d7f530"
};

// All the card games share the 'rooms' collection; this tag keeps their rooms apart.
const GAME_ID     = 'etapa10';
// 6 × 10 cards still leaves a deck worth drawing from (108 cards).
const MAX_PLAYERS = 6;
const HAND_SIZE   = 10;

// Declared here (not in shared.js) because handleSpotifyCallback() runs from init().
// The redirect address has to be added to the Spotify app's settings for this to work.
const SPOTIFY_CLIENT_ID    = '3b539ada3a4b43f48efdb4a790ced26c';
const SPOTIFY_REDIRECT_URI = 'https://erwindank.github.io/etapa10/';
const SPOTIFY_SCOPES       = 'user-read-currently-playing user-read-playback-state';

const FV = firebase.firestore.FieldValue;

// ============================================================
// CARD FACES
// ============================================================

// Each colour also has its own symbol, always shown, so colours are never told apart
// by colour alone.
const COLOR_SYMBOL = {
  orange: '<circle cx="12" cy="12" r="8"/>',
  teal:   '<path d="M12 3.5 21 19.5H3z"/>',
  purple: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
  pink:   '<path d="M12 2.8l2.7 6 6.5.6-4.9 4.3 1.4 6.4L12 16.8l-5.7 3.3 1.4-6.4-4.9-4.3 6.5-.6z"/>'
};
const symbolSVG = color => COLOR_SYMBOL[color]
  ? `<svg viewBox="0 0 24 24" aria-hidden="true">${COLOR_SYMBOL[color]}</svg>` : '';
// Wild: a ladder with one rung in each colour (the game climbs, so does the card)
const WILD_SVG = `<svg viewBox="0 0 60 80" aria-hidden="true">
  <path d="M14 4v72M46 4v72" stroke="#fff8e6" stroke-width="7" stroke-linecap="round"/>
  <path d="M14 16h32" stroke="#f07b1d" stroke-width="8"/><path d="M14 32h32" stroke="#16a5a5" stroke-width="8"/>
  <path d="M14 48h32" stroke="#8c5ce0" stroke-width="8"/><path d="M14 64h32" stroke="#e8457f" stroke-width="8"/></svg>`;
// Block: a padlock
const SKIP_SVG = `<svg viewBox="0 0 60 70" aria-hidden="true">
  <path d="M17 30V20a13 13 0 0 1 26 0v10" fill="none" stroke="#fff8e6" stroke-width="7"/>
  <rect x="8" y="29" width="44" height="36" rx="8" fill="#fff8e6"/>
  <circle cx="30" cy="44" r="5" fill="#26303f"/><rect x="27.5" y="44" width="5" height="11" rx="2" fill="#26303f"/></svg>`;

function cardLabel(c) {
  if (E10.isWild(c)) return 'C';
  if (E10.isSkip(c)) return 'B';
  return c.value;
}
// One card. opts: { cls, attrs } — extra classes and attributes for the outer element.
function cardHTML(c, opts = {}) {
  if (!c) return '';
  const kind = E10.isWild(c) ? 'wild' : E10.isSkip(c) ? 'skip' : c.color;
  const mid = kind === 'wild' ? `<span class="e-pic">${WILD_SVG}</span>`
            : kind === 'skip' ? `<span class="e-pic">${SKIP_SVG}</span>`
            : `<span class="e-num">${c.value}</span>`;
  const sym = (kind === 'wild' || kind === 'skip') ? `<span class="e-word">${t('card.' + kind)}</span>` : `<span class="e-sym">${symbolSVG(c.color)}</span>`;
  return `<div class="card e-card e-${kind} ${opts.cls || ''}" ${c.id ? `data-id="${c.id}"` : ''} ${opts.attrs || ''}>
    <span class="e-corner tl">${cardLabel(c)}</span>${mid}${sym}<span class="e-corner br">${cardLabel(c)}</span>
  </div>`;
}
function backHTML(cls = '') {
  return `<div class="card-back e-back ${cls}"><span class="e-back-word">ETAPA</span><span class="e-back-num">10</span></div>`;
}
// A card's name in words (log, captions)
function cardName(c) {
  if (!c) return '?';
  if (E10.isWild(c)) return t('card.wild');
  if (E10.isSkip(c)) return t('card.skip');
  return `${c.value} ${colorLabel(c.color)}`;
}
const CARD_HEX = { orange: '#f07b1d', teal: '#16a5a5', purple: '#8c5ce0', pink: '#e8457f' };
function cardNameHTML(c) {
  const hex = CARD_HEX[c?.color];
  return hex ? `<b style="color:${hex}">${esc(cardName(c))}</b>` : `<b>${esc(cardName(c))}</b>`;
}

// ---- Goals in words ----
function groupText(g) {
  if (g.t === 'set') return t(g.n >= 2 && g.n <= 5 ? 'g.set' + g.n : 'g.setN', { n: g.n });
  return t('g.' + g.t, { n: g.n });
}
function goalText(goal) {
  const parts = (goal || []).map(groupText);
  if (parts.length <= 1) return cap(parts[0] || '');
  return cap(parts.slice(0, -1).join(', ') + ' ' + t('g.and') + ' ' + parts[parts.length - 1]);
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
// A stage in a few words, for the seats and the table ("Trío + Escalera 4",
// "3× Pareja"): the full sentence does not fit under a player's name on a phone.
function goalShort(goal) {
  const words = (goal || []).map(g => g.t === 'set'
    ? t(g.n === 2 ? 'gs.pair' : g.n === 3 ? 'gs.three' : 'gs.setN', { n: g.n })
    : t('gs.' + g.t, { n: g.n }));
  const out = [];
  words.forEach(w => { const last = out[out.length - 1]; if (last && last.w === w) last.k++; else out.push({ w, k: 1 }); });
  return out.map(x => (x.k > 1 ? x.k + '× ' : '') + x.w).join(' + ');
}
// What a player is on: "Etapa 8 · Escalera 8", or the finish flag past the last stage
function stageLine(state, pid) {
  const goals = goalsOf(state), prog = progressOf(state, pid);
  return prog >= goals.length ? '🏁' : `${t('goal.title', { n: prog + 1 })} · ${goalShort(goals[prog])}`;
}

// ============================================================
// FIREBASE INIT + STATE
// ============================================================

firebase.initializeApp(FIREBASE_CONFIG);
const auth = firebase.auth();
const db   = firebase.firestore();
const rtdb = firebase.database();

let localUid  = null;
let localName = null;
let currentRoomId = null;
let selectedEmoji = '';
let _emojiPicker  = null;
let roomUnsub     = null;
let roomState     = null;

// Presence state
let presenceRef    = null;
let rtdbRoomRef    = null;
const disconnectTimers = {};

function refreshPresence() {
  if (presenceRef && localUid) {
    presenceRef.set({ name: localName, t: firebase.database.ServerValue.TIMESTAMP });
    presenceRef.onDisconnect().remove();
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPresence(); });
window.addEventListener('focus', refreshPresence);
window.addEventListener('resume', refreshPresence);

// What I'm doing right now, on this device only (never saved)
let selectedId = null;              // the card picked in my hand
let handSort = localStorage.getItem('etapaSort') === 'color' ? 'color' : 'number';
let layDraft = null;                // { groups: [[cardId…]…], active } while the lay-down window is open

// Chat state (shared.js)
let chatOpen = false;
let chatUnreadCount = 0;
const seenMessageIds = new Set();

// Notification state (shared.js)
let notifEnabled = localStorage.getItem('notifEnabled') === 'true';
let prevNotifState = null;
let notifAudioCtx = null;
function ensureNotifAudioCtx() {
  if (notifAudioCtx) return;
  try { notifAudioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}
}
document.addEventListener('click', ensureNotifAudioCtx, { once: true });

// Music state (shared.js)
const _savedMusicPref = localStorage.getItem('musicEnabled');
let musicEnabled = _savedMusicPref === null ? null : _savedMusicPref === 'true';
let musicMasterGain = null;
let musicPlaying = false;
let musicLoopTimer = null;

// ============================================================
// INIT — sign in anonymously, restore session (called at the end of extras.js,
// once every script has loaded)
// ============================================================

async function init() {
  await handleSpotifyCallback();
  try {
    await auth.signInAnonymously();
    localUid = auth.currentUser.uid;
  } catch (e) {
    console.error('Auth failed:', e);
  }
  const savedRoom  = sessionStorage.getItem('roomId');
  const savedName  = sessionStorage.getItem('playerName');
  const savedEmoji = sessionStorage.getItem('playerEmoji');
  if (savedEmoji) {
    selectedEmoji = savedEmoji;
    const btn = document.getElementById('emoji-trigger-btn');
    if (btn) { btn.querySelector('.emoji-face').textContent = savedEmoji; btn.classList.add('has-emoji'); }
  }
  if (savedRoom && savedName && localUid) {
    localName = savedName;
    await tryRejoin(savedRoom);
  }
  if (musicEnabled === true) {
    document.addEventListener('click', function startMusicOnInteraction() {
      ensureNotifAudioCtx();
      if (!musicPlaying) startMusic();
    }, { once: true });
  } else if (musicEnabled === null && !savedRoom) {
    setTimeout(showMusicPrompt, 700);
  }
  if (typeof handleInviteParam === 'function') handleInviteParam();
  updateNotifButton();
  updateMusicButton();
}

// ============================================================
// HELPERS
// ============================================================

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function stripLeadingEmoji(s) { return s.replace(/^\p{Emoji_Presentation}\s*/u, '').trim(); }
function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
// A log line, saved as a key and its values so each player reads it in their language
const L = (k, p = {}) => ({ k, p });
function addLog(log, entry) {
  if (!entry) return log || [];
  return [...(log || []), entry].slice(-30);
}
// A saved log line as HTML. Names are escaped; cards and goals are put into words here.
function logText(entry) {
  if (typeof entry === 'string') return esc(entry);
  const p = {};
  for (const [k, v] of Object.entries(entry.p || {})) {
    if (k === 'card') p[k] = cardNameHTML(v);
    else if (k === 'goal') p[k] = esc(goalText(v));
    else if (k === 'list') p[k] = esc(t('list.' + v));
    else p[k] = `<b>${esc(v)}</b>`;
  }
  return t(entry.k, p);
}
const roomRef = () => db.collection('rooms').doc(currentRoomId);
const goalsOf = state => E10.listOf(state?.listId);
const progressOf = (state, pid) => state?.progress?.[pid] || 0;
function goalFor(state, pid) { return goalsOf(state)[progressOf(state, pid)] || null; }
const myHand = state => state?.hands?.[localUid] || [];
function isMyTurn(state) {
  if (!state?.players?.length || state.status !== 'playing') return false;
  return state.players[state.currentPlayerIndex]?.id === localUid;
}
const isBot = uid => typeof uid === 'string' && uid.startsWith('bot_');

function showScreen(id) {
  if (id !== 'game') {
    if (chatOpen) { chatOpen = false; document.getElementById('chat-panel')?.classList.add('hidden'); }
    leaveVoice();
    stopSpotifyPolling();
    stopLastfmPolling();
    stopListeningSpotifyTracks();
    closeLaySheet();
  }
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + id).classList.add('active');
  const gameCodeText = document.getElementById('game-room-code-text');
  if (gameCodeText) gameCodeText.textContent = currentRoomId || '';
  if (id === 'game') {
    listenSpotifyTracks();
    if (isSpotifyConnected()) startSpotifyPolling();
    if (isLastfmConnected()) startLastfmPolling();
    updateSpotifyButton();
    updateLastfmButton();
    const cbOk  = sessionStorage.getItem('spotify_callback_ok');
    const cbErr = sessionStorage.getItem('spotify_callback_error');
    if (cbOk) { sessionStorage.removeItem('spotify_callback_ok'); setTimeout(openSpotifyModal, 400); }
    else if (cbErr) {
      sessionStorage.removeItem('spotify_callback_error');
      const msg = cbErr === 'access_denied' ? t('sp.cancel') : cbErr === 'verifier_missing' ? t('sp.session')
                : cbErr === 'fetch_failed' ? t('sp.fetch') : t('sp.other', { e: cbErr });
      setTimeout(() => showSpotifyError(msg), 400);
    }
  }
}
function showLandingError(msg) {
  const el = document.getElementById('landing-error');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3500);
}

// ============================================================
// EMOJI PICKER (from Fiesta)
// ============================================================

function toggleEmojiPicker(e) {
  e && e.stopPropagation();
  if (selectedEmoji) { clearEmoji(); return; }
  const wrap = document.getElementById('emoji-picker-wrap');
  if (!wrap.classList.contains('hidden')) { wrap.classList.add('hidden'); return; }
  if (!_emojiPicker) {
    EmojiMart.init({ data: async () => (await fetch('https://cdn.jsdelivr.net/npm/@emoji-mart/data')).json() });
    _emojiPicker = new EmojiMart.Picker({
      theme: 'dark', locale: 'en', set: 'native',
      onEmojiSelect(emoji) {
        selectedEmoji = emoji.native;
        const btn = document.getElementById('emoji-trigger-btn');
        btn.querySelector('.emoji-face').textContent = emoji.native;
        btn.classList.add('has-emoji');
        sessionStorage.setItem('playerEmoji', selectedEmoji);
        document.getElementById('emoji-picker-wrap').classList.add('hidden');
      }
    });
    wrap.appendChild(_emojiPicker);
  }
  wrap.classList.remove('hidden');
}
function clearEmoji() {
  selectedEmoji = '';
  sessionStorage.removeItem('playerEmoji');
  const btn = document.getElementById('emoji-trigger-btn');
  btn.querySelector('.emoji-face').textContent = '🙂';
  btn.classList.remove('has-emoji');
}
document.addEventListener('click', (e) => {
  const wrap = document.getElementById('emoji-picker-wrap');
  if (!wrap || wrap.classList.contains('hidden')) return;
  const btn = document.getElementById('emoji-trigger-btn');
  if (!wrap.contains(e.target) && !btn.contains(e.target)) wrap.classList.add('hidden');
});

// ============================================================
// LANDING — create / join
// ============================================================

function showJoin() { document.getElementById('join-form').classList.toggle('hidden'); }

async function handleCreate() {
  const rawName = document.getElementById('player-name').value.trim();
  if (!rawName) { showLandingError(t('err.name')); return; }
  if (!localUid) { showLandingError(t('err.connecting')); return; }
  const name = selectedEmoji ? selectedEmoji + ' ' + rawName : rawName;
  localName = name;
  const roomId = genRoomCode();
  await db.collection('rooms').doc(roomId).set({
    game: GAME_ID,
    status: 'lobby',
    hostId: localUid,
    listId: 'clasica',
    players: [{ id: localUid, name, cardCount: 0 }],
    currentPlayerIndex: 0,
    hands: {}, drawPile: [], discardPile: [], log: [],
    winner: null, winnerName: null,
    createdAt: FV.serverTimestamp(),
    lastActivity: FV.serverTimestamp()
  });
  currentRoomId = roomId;
  sessionStorage.setItem('roomId', roomId);
  sessionStorage.setItem('playerName', name);
  sessionStorage.setItem('playerEmoji', selectedEmoji);
  subscribeToRoom(roomId);
  showScreen('lobby');
}

function getUniqueName(desiredName, players) {
  if (!players.some(p => p.name === desiredName)) return desiredName;
  let n = 2;
  while (players.some(p => p.name === desiredName + n)) n++;
  return desiredName + n;
}

async function handleJoin() {
  const rawName = document.getElementById('player-name').value.trim();
  const code = document.getElementById('room-code-input').value.trim().toUpperCase();
  if (!rawName) { showLandingError(t('err.name')); return; }
  if (code.length !== 6) { showLandingError(t('err.code')); return; }
  if (!localUid) { showLandingError(t('err.connecting')); return; }
  const name = selectedEmoji ? selectedEmoji + ' ' + rawName : rawName;

  const snap = await db.collection('rooms').doc(code).get();
  // rooms of the other card games don't open here
  if (!snap.exists || snap.data()?.game !== GAME_ID) { showLandingError(t('err.notFound')); return; }
  const data = snap.data();
  if (data.status === 'ended') { showLandingError(t('err.ended')); return; }

  if (data.status === 'lobby') {
    if (data.players.length >= MAX_PLAYERS && !data.players.find(p => p.id === localUid)) {
      showLandingError(t('err.full', { n: MAX_PLAYERS })); return;
    }
    if (!data.players.find(p => p.id === localUid)) {
      const uniqueName = getUniqueName(name, data.players);
      localName = uniqueName;
      await db.collection('rooms').doc(code).update({ players: FV.arrayUnion({ id: localUid, name: uniqueName, cardCount: 0 }) });
    } else {
      localName = data.players.find(p => p.id === localUid).name;
    }
    currentRoomId = code;
    sessionStorage.setItem('roomId', code);
    sessionStorage.setItem('playerName', localName);
    sessionStorage.setItem('playerEmoji', selectedEmoji);
    subscribeToRoom(code);
    showScreen('lobby');
    return;
  }

  // Game under way: only someone coming back takes over their seat (same name, maybe a
  // new device). A new player can't join half-way: everyone's stage list started together.
  const existing = data.players.find(p => !isBot(p.id) &&
    (p.name === name || p.name === rawName || stripLeadingEmoji(p.name) === rawName));
  if (!existing) { showLandingError(t('err.started')); return; }
  const oldUid = existing.id;
  if (oldUid !== localUid || existing.disconnected) {
    await db.runTransaction(async tx => {
      const ref = db.collection('rooms').doc(code);
      const cur = (await tx.get(ref)).data();
      const upd = {
        players: cur.players.map(p => p.id === oldUid ? { ...p, id: localUid, disconnected: false } : p),
        log: addLog(cur.log, L('log.reconnect', { name: existing.name })),
        lastActivity: FV.serverTimestamp()
      };
      if (oldUid !== localUid) {
        // every per-player map moves to the new id
        for (const key of ['hands', 'melds', 'laid', 'progress', 'scores', 'blocked']) {
          if (!cur[key] || !(oldUid in cur[key])) continue;
          const m = { ...cur[key] };
          m[localUid] = m[oldUid]; delete m[oldUid];
          upd[key] = m;
        }
        if (cur.hostId === oldUid) upd.hostId = localUid;
      }
      tx.update(ref, upd);
    });
  }
  localName = existing.name;
  currentRoomId = code;
  sessionStorage.setItem('roomId', code);
  sessionStorage.setItem('playerName', localName);
  sessionStorage.setItem('playerEmoji', selectedEmoji);
  subscribeToRoom(code);
  showScreen('game');
}

async function tryRejoin(roomId) {
  try {
    const snap = await db.collection('rooms').doc(roomId).get();
    // (sessionStorage is shared with the other games on the same site)
    if (!snap.exists || snap.data()?.game !== GAME_ID) { sessionStorage.clear(); return; }
    const data = snap.data();
    const player = data.players.find(p => p.id === localUid);
    if (!player) { sessionStorage.clear(); return; }
    if (player.disconnected) {
      await db.collection('rooms').doc(roomId).update({
        players: data.players.map(p => p.id === localUid ? { ...p, disconnected: false } : p),
        log: addLog(data.log, L('log.reconnect', { name: player.name })),
        lastActivity: FV.serverTimestamp()
      });
    }
    currentRoomId = roomId;
    subscribeToRoom(roomId);
    if (data.status === 'lobby') showScreen('lobby');
    else if (data.status === 'playing') showScreen('game');
    else if (data.status === 'ended') showScreen('winner');
  } catch (_) { sessionStorage.clear(); }
}

function copyCode() {
  navigator.clipboard.writeText(currentRoomId).catch(() => {});
  const btn = document.querySelector('.btn-copy');
  btn.textContent = t('ui.copied');
  setTimeout(() => { btn.textContent = t('ui.copy'); }, 1500);
}
function copyGameCode(el) {
  navigator.clipboard.writeText(currentRoomId).catch(() => {});
  const textEl = el.querySelector('#game-room-code-text');
  const original = textEl.textContent;
  textEl.textContent = t('ui.copied');
  el.querySelector('svg').style.display = 'none';
  setTimeout(() => { textEl.textContent = original; el.querySelector('svg').style.display = ''; }, 1500);
}

// ============================================================
// PRESENCE — disconnect detection via RTDB (from Fiesta)
// ============================================================

function setupPresence(roomId) {
  teardownPresence();
  presenceRef = rtdb.ref(`presence/${roomId}/${localUid}`);
  rtdbRoomRef = rtdb.ref(`presence/${roomId}`);
  presenceRef.set({ name: localName, t: firebase.database.ServerValue.TIMESTAMP });
  presenceRef.onDisconnect().remove();
  rtdbRoomRef.on('value', snap => {
    if (!roomState || !currentRoomId) return;
    const present = snap.val() || {};
    for (const player of roomState.players) {
      if (player.id === localUid || isBot(player.id)) continue;
      if (!present[player.id]) {
        if (!presenceMissingSince[player.id]) presenceMissingSince[player.id] = Date.now();
        if (!disconnectTimers[player.id]) {
          const pid = player.id, pname = player.name;
          disconnectTimers[pid] = setTimeout(async () => {
            delete disconnectTimers[pid];
            if (roomState?.players.find(p => p.id === pid)) await markPlayerDisconnected(pid, pname);
          }, 180000);
        }
      } else {
        delete presenceMissingSince[player.id];
        if (disconnectTimers[player.id]) { clearTimeout(disconnectTimers[player.id]); delete disconnectTimers[player.id]; }
      }
    }
    if (roomState?.status === 'playing') renderOpponents(roomState);
  });
}
// Reconnect grace: on their own turn somebody whose connection dropped gets this long
// before being marked disconnected (which skips them); otherwise the 3-minute timer above.
const presenceMissingSince = {};
const RECONNECT_TURN_GRACE = 30000;
function checkReconnectGrace(state) {
  const cur = state.players[state.currentPlayerIndex];
  if (!cur || isBot(cur.id) || cur.disconnected || cur.id === localUid) return;
  const since = presenceMissingSince[cur.id];
  if (since && Date.now() - since > RECONNECT_TURN_GRACE) markPlayerDisconnected(cur.id, cur.name);
}
function teardownPresence() {
  if (presenceRef) { presenceRef.onDisconnect().cancel(); presenceRef.remove(); presenceRef = null; }
  if (rtdbRoomRef) { rtdbRoomRef.off(); rtdbRoomRef = null; }
  Object.keys(disconnectTimers).forEach(uid => { clearTimeout(disconnectTimers[uid]); delete disconnectTimers[uid]; });
  Object.keys(presenceMissingSince).forEach(uid => delete presenceMissingSince[uid]);
  if (voiceActivityRef) { voiceActivityRef.off(); voiceActivityRef = null; }
  voiceActivityLoaded = false;
}
function setupVoiceActivityListener(roomId) {
  if (voiceActivityRef) { voiceActivityRef.off(); voiceActivityRef = null; }
  voiceActivityLoaded = false;
  const ref = rtdb.ref(`voice/${roomId}/active`);
  voiceActivityRef = ref;
  const nameOf = uid => roomState?.players?.find(p => p.id === uid)?.name || t('ui.someone');
  ref.on('child_added', snap => {
    if (!voiceActivityLoaded || snap.key === localUid) return;
    notify('🎤 ' + t('vc.title'), t('vc.opened', { name: nameOf(snap.key) }) + '.');
    showVoiceJoinToast('🎤 ' + t('vc.opened', { name: nameOf(snap.key) }));
  });
  ref.on('child_removed', snap => {
    if (snap.key !== localUid) showVoiceJoinToast('📵 ' + t('vc.left', { name: nameOf(snap.key) }));
  });
  ref.on('child_changed', snap => {
    if (snap.key === localUid) return;
    showVoiceJoinToast(snap.val()?.muted ? '🔇 ' + t('vc.muted', { name: nameOf(snap.key) }) : '🎤 ' + t('vc.unmuted', { name: nameOf(snap.key) }));
  });
  ref.once('value', () => { voiceActivityLoaded = true; });
}
async function markPlayerDisconnected(uid, name) {
  if (!currentRoomId) return;
  try {
    await db.runTransaction(async tx => {
      const ref = roomRef();
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const state = snap.data();
      const player = state.players.find(p => p.id === uid);
      if (!player || player.disconnected) return;
      tx.update(ref, {
        players: state.players.map(p => p.id === uid ? { ...p, disconnected: true } : p),
        log: addLog(state.log, L('log.dc', { name })),
        lastActivity: FV.serverTimestamp()
      });
    });
  } catch (e) { console.error('markPlayerDisconnected failed:', e); }
}
function removeDisconnectedFromLobby(state) {
  const newPlayers = state.players.filter(p => !p.disconnected);
  if (newPlayers.length === 0) { roomRef().delete().catch(() => {}); return; }
  const update = { players: newPlayers, lastActivity: FV.serverTimestamp() };
  if (state.players.filter(p => p.disconnected).some(p => p.id === state.hostId)) update.hostId = newPlayers[0].id;
  roomRef().update(update).catch(() => {});
}

// ============================================================
// ROOM SUBSCRIPTION
// ============================================================

function subscribeToRoom(roomId) {
  if (roomUnsub) roomUnsub();
  prevNotifState = null;
  fxPrevState = null;
  roomUnsub = db.collection('rooms').doc(roomId).onSnapshot(snap => {
    if (!snap.exists) return;
    roomState = snap.data();
    onRoomUpdate(roomState);
  });
  setupPresence(roomId);
  setupVoiceActivityListener(roomId);
}

let winnerHoldUntil = 0, winnerHoldTimer = null;
function onRoomUpdate(state) {
  checkNotifications(state);
  if (state.status === 'lobby') {
    if (state.players.some(p => p.disconnected)) removeDisconnectedFromLobby(state);
    showScreen('lobby');
    renderLobby(state);
    return;
  }
  if (state.status === 'playing') {
    const votes = state.endVotes || [];
    const connected = state.players.filter(p => !p.disconnected);
    const voters = connected.filter(p => !isBot(p.id));
    // Everyone (people, not bots) agreed to end: any device that sees it writes the result;
    // they all write the same thing.
    if (voters.length > 0 && voters.every(p => votes.includes(p.id))) {
      const top = computeStandings(state)[0];
      roomRef().update({
        status: 'ended', winner: top.id, winnerName: top.name, winnerReason: 'vote',
        log: addLog(state.log, L('log.voteEnd', { name: top.name }))
      }).catch(() => {});
      return;
    }
    if (voters.length === 0) { roomRef().delete().catch(() => {}); return; }
    if (connected.length === 1) {
      const w = connected[0];
      roomRef().update({
        status: 'ended', winner: w.id, winnerName: w.name, winnerReason: 'lastPlayer',
        log: addLog(state.log, L('log.lastPlayer', { name: w.name }))
      }).catch(() => {});
      return;
    }
    // A disconnected player's turn is skipped (any device may do it; the transaction
    // makes sure it happens once)
    const cur = state.players[state.currentPlayerIndex];
    if (cur?.disconnected && state.stage !== 'roundEnd') skipDisconnectedTurn(cur.id);
    showScreen('game');
    renderGame(state);
    scheduleBotTick(state);
    return;
  }
  if (state.status === 'ended') {
    // let the last card land on the table first, then show the winner screen
    const onGame = document.getElementById('screen-game').classList.contains('active');
    if (onGame && fxPrevState?.status === 'playing') { renderGame(state); winnerHoldUntil = Date.now() + 3200; }
    if (Date.now() < winnerHoldUntil) {
      clearTimeout(winnerHoldTimer);
      winnerHoldTimer = setTimeout(() => {
        if (roomState?.status === 'ended') { showScreen('winner'); renderWinner(roomState); }
      }, winnerHoldUntil - Date.now());
      return;
    }
    showScreen('winner');
    renderWinner(state);
  }
}

// ============================================================
// LOBBY
// ============================================================

function renderLobby(state) {
  document.getElementById('lobby-code').textContent = currentRoomId;
  const prevNames  = state.prevPlayerNames || [];
  const readyVotes = state.readyVotes || [];
  const isRematch  = prevNames.length > 0;
  const isHost = state.hostId === localUid;
  document.getElementById('player-list').innerHTML = state.players.map(p => {
    const removeBtn = isHost && isBot(p.id)
      ? `<button class="btn-remove-bot" onclick="handleRemoveBot('${p.id}')" title="${t('lob.removeBot')}">✕</button>` : '';
    return `<div class="player-item ${p.id === localUid ? 'me' : ''} ${p.disconnected ? 'player-disconnected' : ''} ${isBot(p.id) ? 'is-bot' : ''}">
      ${p.id === state.hostId ? '👑 ' : ''}${esc(p.name)}
      ${isRematch && prevNames.includes(p.name) ? `<span class="prev-badge">${t('lob.back')}</span>` : ''}
      ${readyVotes.includes(p.id) ? `<span class="ready-badge">${t('lob.readyBadge')}</span>` : ''}
      ${p.disconnected ? ` <span class="dc-badge">${t('lob.dc')}</span>` : ''}
      ${removeBtn}
    </div>`;
  }).join('');

  let readyArea = document.getElementById('lobby-ready-area');
  if (!readyArea) {
    readyArea = document.createElement('div');
    readyArea.id = 'lobby-ready-area';
    document.querySelector('.lobby-actions').prepend(readyArea);
  }
  readyArea.innerHTML = !isRematch ? '' : readyVotes.includes(localUid)
    ? `<p class="muted ready-confirmed">${t('lob.ready')}</p>`
    : `<button class="btn btn-primary" onclick="handleReadyVote()">${t('lob.again')}</button>`;

  const canStart = state.players.length >= 2;
  const startBtn = document.getElementById('start-btn');
  startBtn.classList.toggle('hidden', !isHost);
  document.getElementById('waiting-msg').classList.toggle('hidden', isHost);
  if (isHost) {
    startBtn.disabled = !canStart;
    startBtn.textContent = canStart ? t('lob.start') : t('lob.waitingPlayers');
  }
  let botArea = document.getElementById('lobby-bot-area');
  if (!botArea) {
    botArea = document.createElement('div');
    botArea.id = 'lobby-bot-area';
    document.querySelector('.lobby-actions').appendChild(botArea);
  }
  botArea.innerHTML = isHost && state.players.length < MAX_PLAYERS
    ? `<button class="btn btn-sm btn-add-bot" onclick="handleAddBot()">${t('lob.addBot')}</button>` : '';
  // List picker, invite link, turn timer, bot level (extras.js)
  if (typeof renderLobbyExtras === 'function') renderLobbyExtras(state, isHost);
}

async function handleSetList(listId) {
  if (!roomState || roomState.status !== 'lobby' || roomState.hostId !== localUid || !E10.LISTS[listId]) return;
  await roomRef().update({ listId, lastActivity: FV.serverTimestamp() });
}

// ============================================================
// DEALING
// ============================================================

// The fields that start a round. The player left of the dealer goes first.
function dealFields(players, dealer) {
  const deck = E10.shuffle(E10.createDeck());
  const hands = {};
  let idx = 0;
  for (const p of players) { hands[p.id] = deck.slice(idx, idx + HAND_SIZE); idx += HAND_SIZE; }
  const first = deck[idx++];
  const n = players.length;
  let start = (dealer + 1) % n;
  for (let i = 0; i < n && players[start].disconnected; i++) start = (start + 1) % n;
  return {
    dealer, start,
    fields: {
      hands,
      drawPile: deck.slice(idx),
      discardPile: [first],
      players: players.map(p => ({ ...p, cardCount: HAND_SIZE })),
      currentPlayerIndex: start,
      stage: 'draw',
      melds: {}, laid: {}, blocked: {},
      firstLaid: null,
      turnNo: FV.increment(1),
      roundResult: FV.delete(),
      lastActivity: FV.serverTimestamp()
    }
  };
}

async function handleStart() {
  if (!roomState || roomState.players.length < 2 || roomState.hostId !== localUid) return;
  const players = roomState.players;
  const dealer = Math.floor(Math.random() * players.length);
  const { start, fields } = dealFields(players, dealer);
  const progress = {}, scores = {};
  players.forEach(p => { progress[p.id] = 0; scores[p.id] = 0; });
  await roomRef().update({
    ...fields,
    status: 'playing',
    round: 1,
    dealer,
    progress, scores,
    actions: [], actionSeq: 0,
    log: [L('log.start', { list: roomState.listId || 'clasica', name: players[start].name })],
    winner: null, winnerName: null, winnerReason: null,
    endVotes: [],
    stats: {},
    gameNo: (roomState.gameNo || 0) + 1,
    seriesDone: false
  });
}

// Host: deal the next round (from the round-end window, or by itself after a while)
async function handleNextRound() {
  if (!roomState || roomState.hostId !== localUid) return;
  await act(cur => {
    if (cur.status !== 'playing' || cur.stage !== 'roundEnd') return null;
    const dealer = ((cur.dealer || 0) + 1) % cur.players.length;
    const { start, fields } = dealFields(cur.players, dealer);
    const round = (cur.round || 1) + 1;
    return {
      ...fields, dealer, round,
      log: addLog(cur.log, L('log.round', { n: round, name: cur.players[start].name })),
      ...pushAction(cur, { type: 'deal' })
    };
  });
}

// ============================================================
// THE MOVES — every one is a transaction on the room
// ============================================================

// Runs fn(current room) in a transaction; fn returns the fields to change, or null to
// change nothing (the move is no longer allowed: someone else moved first).
async function act(fn) {
  if (!currentRoomId) return false;
  const ref = roomRef();
  try {
    return await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const upd = fn(snap.data());
      if (!upd) return false;
      tx.update(ref, { ...upd, lastActivity: FV.serverTimestamp() });
      return true;
    });
  } catch (e) {
    console.error('move failed', e);
    return false;
  }
}
// The last few moves, for the animations on every screen (fx.js reads them)
function pushAction(cur, a) {
  const seq = (cur.actionSeq || 0) + 1;
  return { actions: [...(cur.actions || []), { ...a, seq }].slice(-10), actionSeq: seq };
}
const countsFrom = (players, hands) => players.map(p => ({ ...p, cardCount: (hands[p.id] || []).length }));
const canMove = (cur, pid, stage) => cur.status === 'playing' && cur.stage === stage &&
  cur.players[cur.currentPlayerIndex]?.id === pid;
const nameIn = (cur, pid) => cur.players.find(p => p.id === pid)?.name || '?';
const inc = (pid, key, n = 1) => ({ [`stats.${pid}.${key}`]: FV.increment(n) });

// 1. Draw: from the deck, or the top of the discard pile (never a Block)
async function doDraw(pid, fromDiscard) {
  return act(cur => {
    if (!canMove(cur, pid, 'draw')) return null;
    const hands = { ...cur.hands };
    let drawPile = [...(cur.drawPile || [])], discardPile = [...(cur.discardPile || [])];
    let log = cur.log, card;
    if (fromDiscard) {
      card = discardPile[discardPile.length - 1];
      if (!card || E10.isSkip(card)) return null;
      discardPile.pop();
      log = addLog(log, L('log.takeDiscard', { name: nameIn(cur, pid), card }));
    } else {
      if (!drawPile.length && discardPile.length > 1) {
        // the deck ran out: everything but the top of the discard pile is shuffled back
        drawPile = E10.shuffle(discardPile.slice(0, -1));
        discardPile = discardPile.slice(-1);
        log = addLog(log, L('log.reshuffle'));
      }
      card = drawPile.shift();
      log = addLog(log, L('log.drawDeck', { name: nameIn(cur, pid) }));
    }
    if (card) hands[pid] = [...(hands[pid] || []), card];
    return {
      hands, drawPile, discardPile, stage: 'play', log,
      players: countsFrom(cur.players, hands),
      ...pushAction(cur, { type: fromDiscard ? 'take' : 'draw', pid, card: fromDiscard ? card : null }),
      ...inc(pid, fromDiscard ? 'took' : 'drew')
    };
  });
}

// 2. Lay down the whole stage at once: groups = [[cardId…] per group, in the goal's order]
async function doLay(pid, groups) {
  return act(cur => {
    if (!canMove(cur, pid, 'play') || cur.laid?.[pid]) return null;
    const goal = goalFor(cur, pid);
    if (!goal || groups.length !== goal.length) return null;
    const hand = cur.hands[pid] || [];
    const used = groups.flat();
    if (new Set(used).size !== used.length) return null;
    const byId = Object.fromEntries(hand.map(c => [c.id, c]));
    if (!used.every(id => byId[id])) return null;
    const melds = [];
    for (let i = 0; i < goal.length; i++) {
      const cards = groups[i].map(id => byId[id]);
      if (!E10.checkGroup(goal[i], cards).ok) return null;
      melds.push(E10.makeMeld(goal[i], cards));
    }
    const hands = { ...cur.hands, [pid]: hand.filter(c => !used.includes(c.id)) };
    let upd = {
      hands,
      melds: { ...(cur.melds || {}), [pid]: melds },
      laid: { ...(cur.laid || {}), [pid]: true },
      players: countsFrom(cur.players, hands),
      log: addLog(cur.log, L('log.lay', { name: nameIn(cur, pid), n: progressOf(cur, pid) + 1, goal })),
      ...pushAction(cur, { type: 'lay', pid }),
      ...inc(pid, 'laid')
    };
    if (!cur.firstLaid) { upd.firstLaid = pid; Object.assign(upd, inc(pid, 'firstLaid')); }
    if (!hands[pid].length) upd = endRound({ ...cur, ...upd }, upd, pid);
    return upd;
  });
}

// 3. Add one card to a group on the table (only after laying your own stage)
async function doHit(pid, cardId, owner, idx) {
  return act(cur => {
    if (!canMove(cur, pid, 'play') || !cur.laid?.[pid]) return null;
    const hand = cur.hands[pid] || [];
    const card = hand.find(c => c.id === cardId);
    const meld = cur.melds?.[owner]?.[idx];
    if (!card || !meld) return null;
    const next = E10.applyHit(meld, card);
    if (!next) return null;
    const list = [...cur.melds[owner]];
    list[idx] = next;
    const hands = { ...cur.hands, [pid]: hand.filter(c => c.id !== cardId) };
    let upd = {
      hands,
      melds: { ...cur.melds, [owner]: list },
      players: countsFrom(cur.players, hands),
      log: addLog(cur.log, L('log.hit', { name: nameIn(cur, pid), card })),
      ...pushAction(cur, { type: 'hit', pid, card, owner, idx }),
      ...inc(pid, 'hits')
    };
    if (!hands[pid].length) upd = endRound({ ...cur, ...upd }, upd, pid);
    return upd;
  });
}

// 4. Discard one card to end the turn. A Block needs a target, who loses their next turn.
// Who may be blocked: anyone still playing except me, and not someone already blocked —
// unless everybody already is.
function blockTargets(state, pid) {
  const others = state.players.filter(p => p.id !== pid && !p.disconnected);
  const free = others.filter(p => !(state.blocked?.[p.id] > 0));
  return free.length ? free : others;
}
async function doDiscard(pid, cardId, targetId) {
  return act(cur => {
    if (!canMove(cur, pid, 'play')) return null;
    const hand = cur.hands[pid] || [];
    const card = hand.find(c => c.id === cardId);
    if (!card) return null;
    const hands = { ...cur.hands, [pid]: hand.filter(c => c.id !== cardId) };
    let log = addLog(cur.log, L('log.discard', { name: nameIn(cur, pid), card }));
    let blocked = { ...(cur.blocked || {}) };
    let upd = { hands, discardPile: [...(cur.discardPile || []), card], players: countsFrom(cur.players, hands) };
    let acts = pushAction(cur, { type: 'discard', pid, card, target: E10.isSkip(card) ? targetId : null });
    if (E10.isSkip(card)) {
      if (!blockTargets(cur, pid).some(p => p.id === targetId)) return null;
      blocked[targetId] = (blocked[targetId] || 0) + 1;
      log = addLog(log, L('log.block', { name: nameIn(cur, pid), target: nameIn(cur, targetId) }));
      Object.assign(upd, inc(pid, 'blocks'), inc(targetId, 'blocked'));
    }
    upd = { ...upd, ...acts, log, blocked };
    if (!hands[pid].length) return endRound({ ...cur, ...upd }, upd, pid);
    return { ...upd, ...nextTurn({ ...cur, ...upd }) };
  });
}

// Whose turn is next, skipping disconnected players and using up Blocks on the way
function nextTurn(cur) {
  const n = cur.players.length;
  let idx = cur.currentPlayerIndex, log = cur.log, blocked = { ...(cur.blocked || {}) };
  let acts = { actions: cur.actions, actionSeq: cur.actionSeq };
  for (let step = 0; step < n * 4; step++) {
    idx = (idx + 1) % n;
    const p = cur.players[idx];
    if (p.disconnected) continue;
    if (blocked[p.id] > 0) {
      blocked[p.id]--;
      log = addLog(log, L('log.blocked', { name: p.name }));
      acts = pushAction({ ...cur, ...acts }, { type: 'blocked', pid: p.id });
      continue;
    }
    break;
  }
  // turnNo counts turns, so the turn timer on every screen knows when a new one starts
  return { currentPlayerIndex: idx, stage: 'draw', log, blocked, turnNo: (cur.turnNo || 0) + 1, ...acts };
}

async function skipDisconnectedTurn(pid) {
  await act(cur => {
    const p = cur.players[cur.currentPlayerIndex];
    if (cur.status !== 'playing' || cur.stage === 'roundEnd' || p?.id !== pid || !p.disconnected) return null;
    const log = addLog(cur.log, L('log.skipDc', { name: p.name }));
    return nextTurn({ ...cur, log });
  });
}

// ============================================================
// END OF A ROUND, END OF THE GAME
// ============================================================

// Called inside the move that emptied someone's hand. cur already holds that move.
function endRound(cur, upd, outId) {
  const goals = goalsOf(cur);
  const progress = { ...(cur.progress || {}) }, scores = { ...(cur.scores || {}) };
  const results = cur.players.map(p => {
    const pts = p.id === outId ? 0 : E10.handPoints(cur.hands[p.id]);
    const from = progress[p.id] || 0;
    const passed = !!cur.laid?.[p.id];
    progress[p.id] = passed ? from + 1 : from;
    scores[p.id] = (scores[p.id] || 0) + pts;
    return { id: p.id, name: p.name, pts, passed, from, to: progress[p.id], total: scores[p.id] };
  });
  let log = addLog(cur.log, L('log.out', { name: nameIn(cur, outId) }));
  const statInc = {};
  Object.assign(statInc, inc(outId, 'wentOut'));
  results.filter(r => !r.passed).forEach(r => Object.assign(statInc, inc(r.id, 'missed')));
  const out = {
    ...upd, ...statInc, progress, scores, log,
    ...pushAction(cur, { type: 'out', pid: outId })
  };
  // Whoever finished the list's last stage wins; several in the same round → fewest points
  const finishers = results.filter(r => r.to >= goals.length)
    .sort((a, b) => a.total - b.total || (a.id === outId ? -1 : b.id === outId ? 1 : 0));
  if (finishers.length) {
    const w = finishers[0];
    out.log = addLog(out.log, L('log.win', { name: w.name }));
    return { ...out, status: 'ended', winner: w.id, winnerName: w.name, winnerReason: 'list',
             roundResult: { round: cur.round || 1, outId, outName: nameIn(cur, outId), results } };
  }
  return { ...out, stage: 'roundEnd', roundResult: { round: cur.round || 1, outId, outName: nameIn(cur, outId), results, at: Date.now() } };
}

// Standings: furthest down the list first, then fewest points
function computeStandings(state) {
  return (state.players || []).map(p => ({
    id: p.id, name: p.name,
    stage: progressOf(state, p.id),
    points: state.scores?.[p.id] || 0
  })).sort((a, b) => b.stage - a.stage || a.points - b.points);
}

// ============================================================
// GAME RENDER
// ============================================================

let fxPrevState = null;   // what was drawn last time; fx.js compares it with the new state

function renderGame(state) {
  const firstDraw = !fxPrevState;
  const hand = myHand(state);
  if (selectedId && !hand.some(c => c.id === selectedId)) selectedId = null;
  if (!isMyTurn(state) || state.stage !== 'play') { if (layDraft) closeLaySheet(); }
  renderOpponents(state);
  renderPiles(state);
  renderMyGoal(state);
  renderStatus(state);
  renderActions(state);
  renderMelds(state);
  renderHand(state);
  renderLog(state);
  renderEndVoteStatus(state);
  renderRoundEnd(state);
  renderChatPanel(state);
  renderSpeechBubbles(state);
  if (layDraft) renderLaySheet();
  if (fxPrevState && fxPrevState !== state) FX.onState(fxPrevState, state);
  fxPrevState = state;
  if (typeof afterGameRender === 'function') afterGameRender(state, firstDraw);
}

function renderOpponents(state) {
  const row = document.getElementById('opponents-row');
  if (!row) return;
  const goals = goalsOf(state);
  // seats in turn order, starting after me
  const meIdx = state.players.findIndex(p => p.id === localUid);
  const order = state.players.map((_, i) => state.players[(Math.max(0, meIdx) + 1 + i) % state.players.length]).filter(p => p.id !== localUid);
  row.innerHTML = order.map(p => {
    const isCurrent = state.players[state.currentPlayerIndex]?.id === p.id && state.stage !== 'roundEnd';
    const prog = progressOf(state, p.id);
    const laid = !!state.laid?.[p.id];
    const blocked = state.blocked?.[p.id] || 0;
    const shown = Math.min(p.cardCount || 0, 11);
    const reconnecting = !p.disconnected && !isBot(p.id) && presenceMissingSince[p.id];
    const hasVoice = typeof peerConns !== 'undefined' && !!peerConns[p.id];
    const speaking = typeof speakingStates !== 'undefined' && !!speakingStates[p.id];
    return `<div class="opponent ${isCurrent ? 'active-player' : ''} ${p.disconnected ? 'player-disconnected' : ''} ${speaking ? 'voice-speaking' : ''} ${laid ? 'has-laid' : ''}" data-uid="${esc(p.id)}">
      ${isCurrent ? `<span class="seat-pill seat-pill-turn">${t('seat.turn')}</span>` : blocked ? `<span class="seat-pill seat-pill-block">🔒 ${t('seat.blocked')}</span>` : ''}
      <div class="seat-ring">${typeof seatFaceHTML === 'function' ? seatFaceHTML(state, p) : ''}</div>
      <div class="opponent-name">${esc(p.name)}${p.disconnected ? ` <span class="dc-badge">${t('lob.dc')}</span>` : ''}${hasVoice ? ' <span class="voice-mic-icon">🎤</span>' : ''}</div>
      ${reconnecting ? `<span class="rc-badge" data-since="${presenceMissingSince[p.id]}" data-turn="${isCurrent ? 1 : 0}">${t('rc.label')}</span>` : ''}
      <div class="seat-stage ${laid ? 'laid' : ''}" title="${esc(goalText(goals[prog]))}">${prog >= goals.length ? '🏁' : t('goal.title', { n: prog + 1 })}${laid ? ' ✓' : ''}</div>
      ${prog < goals.length ? `<div class="seat-goal ${laid ? 'laid' : ''}" title="${esc(goalText(goals[prog]))}">${esc(goalShort(goals[prog]))}</div>` : ''}
      <div class="opponent-cards" style="--n:${shown}">${Array(shown).fill(0).map((_, k) => `<div class="card-back mini e-mini-back" style="--k:${k}"></div>`).join('')}</div>
      <div class="opponent-count">${t(p.cardCount === 1 ? 'seat.card' : 'seat.cards', { n: p.cardCount || 0 })}</div>
    </div>`;
  }).join('');
}

function renderPiles(state) {
  const top = (state.discardPile || [])[(state.discardPile || []).length - 1];
  const myDraw = isMyTurn(state) && state.stage === 'draw';
  const discardEl = document.getElementById('discard-top');
  discardEl.innerHTML = top ? cardHTML(top, { cls: 'pile-card' }) : '<div class="pile-empty"></div>';
  const deckEl = document.getElementById('draw-pile-area');
  deckEl.classList.toggle('can-draw', myDraw);
  document.getElementById('deck-count').textContent = (state.drawPile || []).length;
  const discardWrap = document.getElementById('discard-pile-area');
  discardWrap.classList.toggle('can-draw', myDraw && !!top && !E10.isSkip(top));
  // during my play step, the discard pile is where a picked card goes
  discardWrap.classList.toggle('can-drop', isMyTurn(state) && state.stage === 'play' && !!selectedId);
}

function renderMyGoal(state) {
  const el = document.getElementById('my-goal');
  if (!el) return;
  const goals = goalsOf(state);
  const prog = progressOf(state, localUid);
  const goal = goals[prog];
  const laid = !!state.laid?.[localUid];
  el.classList.toggle('laid', laid);
  el.innerHTML = !goal
    ? `<span class="mg-label">${t('mine.finished')}</span>`
    : `<span class="mg-label">${t('goal.of', { n: prog + 1, t: goals.length })}</span>
       <span class="mg-goal">${esc(goalText(goal))}</span>
       ${laid ? `<span class="mg-laid">${t('mine.laid')}</span>` : ''}
       <span class="mg-steps" aria-hidden="true">${goals.map((_, i) => `<i class="${i < prog ? 'done' : i === prog ? 'now' : ''}"></i>`).join('')}</span>`;
}

function renderStatus(state) {
  const el = document.getElementById('game-status');
  const myTurn = isMyTurn(state) && state.stage !== 'roundEnd';
  el.classList.toggle('my-turn', myTurn);
  el.classList.toggle('other-turn', !myTurn);
  const cur = state.players[state.currentPlayerIndex];
  if (state.stage === 'roundEnd') el.textContent = t('nt.round');
  else if (!myTurn) el.textContent = t('st.turnOf', { name: cur?.name || '?' });
  else if (state.stage === 'draw') el.textContent = t('st.draw');
  else el.textContent = state.laid?.[localUid] ? t('st.playLaid') : t('st.play');
}

function renderActions(state) {
  const el = document.getElementById('turn-actions');
  const play = isMyTurn(state) && state.stage === 'play';
  const laid = !!state.laid?.[localUid];
  const sel = myHand(state).find(c => c.id === selectedId);
  const goal = goalFor(state, localUid);
  el.innerHTML = !play ? '' : `
    ${!laid && goal ? `<button class="btn btn-lay" onclick="openLaySheet()">⬇ ${t('act.lay')}</button>` : ''}
    <button class="btn btn-discard" onclick="discardSelected()" ${sel ? '' : 'disabled'}>${sel && E10.isSkip(sel) ? '🔒 ' + t('act.block') : '🗑 ' + t('act.discard')}</button>`;
  const hint = document.getElementById('hand-hint');
  if (hint) {
    hint.innerHTML = !play ? '' : !sel ? t('hand.selectHint')
      : t(laid ? 'hand.selected' : 'hand.selectedNotLaid', { card: cardNameHTML(sel) });
  }
}

function renderMelds(state) {
  const el = document.getElementById('table-melds');
  if (!el) return;
  const melds = state.melds || {};
  const owners = state.players.filter(p => (melds[p.id] || []).length);
  const goalsByOwner = {};
  owners.forEach(p => { goalsByOwner[p.id] = goalFor(state, p.id) || []; });
  const sel = myHand(state).find(c => c.id === selectedId);
  const canHitNow = isMyTurn(state) && state.stage === 'play' && state.laid?.[localUid] && sel;
  // picking a card that can go on the table brings the groups into view: on a phone
  // they sit below the buttons, where nobody would think to look
  const wasHitMode = el.classList.contains('hit-mode');
  el.classList.toggle('hit-mode', !!canHitNow);
  if (canHitNow && !wasHitMode) requestAnimationFrame(() => el.scrollIntoView({ behavior: FX.motion() ? 'smooth' : 'auto', block: 'nearest' }));
  if (!owners.length) { el.innerHTML = `<p class="table-empty">${t('table.empty')}</p>`; return; }
  el.innerHTML = (canHitNow ? `<p class="table-hint">${t('table.tapHint')}</p>` : '') + owners.map(p => `
    <div class="meld-row">
      <div class="meld-owner">${esc(p.id === localUid ? t('hand.mine') : p.name)}<span class="meld-stage">${esc(stageLine(state, p.id))}</span></div>
      <div class="meld-groups">${melds[p.id].map((m, i) => {
        const ok = canHitNow && E10.canHit(m, sel).ok;
        return `<button type="button" class="meld ${ok ? 'can-hit' : ''} ${canHitNow && !ok ? 'no-hit' : ''}" data-owner="${esc(p.id)}" data-idx="${i}"
           ${ok ? `onclick="hitSelected('${esc(p.id)}', ${i})"` : 'tabindex="-1"'}>
          <span class="meld-label">${esc(meldLabel(m))}</span>
          <span class="meld-cards">${m.cards.map(c => cardHTML(c, { cls: 'mini' })).join('')}</span>
        </button>`;
      }).join('')}</div>
    </div>`).join('');
}
// "Escalera 4–8", "Trío de 7", "Morado" — what a group on the table is
function meldLabel(m) {
  const n = m.cards.length;
  if (m.t === 'set') return t('meld.set', { v: m.value, n });
  if (m.t === 'color') return t('meld.color', { c: colorLabel(m.color), n });
  const lo = m.start, hi = m.start + n - 1;
  return m.t === 'crun' ? t('meld.crun', { lo, hi, c: colorLabel(m.color) }) : t('meld.run', { lo, hi });
}
addStrings({
  'meld.set': ['{n} × {v}', '{n} × {v}'],
  'meld.color': ['{n} {c}', '{n} {c}'],
  'meld.run': ['Escalera {lo}–{hi}', 'Run {lo}–{hi}'],
  'meld.crun': ['Escalera {lo}–{hi} {c}', 'Run {lo}–{hi} {c}']
});

function sortedHand(state) { return E10.sortCards(myHand(state), handSort); }
function renderHand(state) {
  const handEl = document.getElementById('player-hand');
  const hand = sortedHand(state);
  const myTurn = isMyTurn(state);
  const play = myTurn && state.stage === 'play';
  const used = new Set(layDraft ? layDraft.groups.flat() : []);
  handEl.innerHTML = hand.map((c, i) => cardHTML(c, {
    cls: `${play ? 'playable' : ''} ${c.id === selectedId ? 'selected-card' : ''} ${used.has(c.id) ? 'in-draft' : ''}`,
    attrs: `data-index="${i}" onclick="selectCard('${c.id}')"`
  })).join('');
  document.getElementById('hand-label').textContent = t('hand.count', { n: hand.length });
  handEl.closest('.hand-area').classList.toggle('my-turn', myTurn && state.stage !== 'roundEnd');
  document.querySelectorAll('.sort-btn').forEach(b => b.classList.toggle('selected', b.dataset.sort === handSort));
}
function setHandSort(by) {
  handSort = by === 'color' ? 'color' : 'number';
  try { localStorage.setItem('etapaSort', handSort); } catch (_) {}
  if (roomState?.status === 'playing') renderGame(roomState);
}

function renderLog(state) {
  const el = document.getElementById('game-log');
  el.innerHTML = [...(state.log || [])].reverse().map(e => `<div class="log-entry">${logText(e)}</div>`).join('');
  el.scrollTop = 0;
}

// ============================================================
// MY TURN — taps
// ============================================================

function handleDeckTap() {
  if (!roomState || !isMyTurn(roomState) || roomState.stage !== 'draw') return;
  FX.noteHand();
  doDraw(localUid, false);
}
function handleDiscardTap() {
  const s = roomState;
  if (!s || !isMyTurn(s)) return;
  if (s.stage === 'draw') {
    const top = (s.discardPile || [])[(s.discardPile || []).length - 1];
    if (!top) return;
    if (E10.isSkip(top)) { showNotice('🔒', t('card.skip'), t('act.cantTakeSkip')); return; }
    doDraw(localUid, true);
  } else if (s.stage === 'play' && selectedId) discardSelected();
}
function selectCard(id) {
  const s = roomState;
  if (!s || s.status !== 'playing') return;
  if (layDraft) { layAddCard(id); return; }
  if (!isMyTurn(s) || s.stage !== 'play') { FX.play('select'); return; }
  selectedId = selectedId === id ? null : id;
  FX.play('select');
  renderGame(s);
}
async function discardSelected() {
  const s = roomState;
  const card = myHand(s).find(c => c.id === selectedId);
  if (!card || !isMyTurn(s) || s.stage !== 'play') return;
  let target = null;
  if (E10.isSkip(card)) {
    const options = blockTargets(s, localUid);
    target = options.length === 1 ? options[0].id : await pickBlockTarget(options);
    if (!target) return;
  }
  FX.noteHand();
  const id = selectedId;
  selectedId = null;
  await doDiscard(localUid, id, target);
}
async function hitSelected(owner, idx) {
  const s = roomState;
  if (!selectedId || !isMyTurn(s) || s.stage !== 'play') return;
  FX.noteHand();
  const id = selectedId;
  selectedId = null;
  await doHit(localUid, id, owner, idx);
}

// Who to block: a small window listing the players
function pickBlockTarget(options) {
  return new Promise(resolve => {
    const modal = document.getElementById('block-modal');
    const list = document.getElementById('block-list');
    list.innerHTML = options.map(p => `<button type="button" class="block-choice" data-pid="${esc(p.id)}">
        ${typeof seatFaceHTML === 'function' ? seatFaceHTML(roomState, p) : ''}
        <span class="bc-name">${esc(p.name)}</span>
        <span class="bc-stage">${t('goal.title', { n: progressOf(roomState, p.id) + 1 })}${roomState.laid?.[p.id] ? ' ✓' : ''} · ${t('seat.cards', { n: p.cardCount })}</span>
      </button>`).join('');
    const done = pid => { modal.classList.add('hidden'); list.onclick = null; cancel.onclick = null; resolve(pid); };
    const cancel = document.getElementById('block-cancel');
    list.onclick = e => { const b = e.target.closest('.block-choice'); if (b) done(b.dataset.pid); };
    cancel.onclick = () => done(null);
    modal.classList.remove('hidden');
  });
}

// ============================================================
// LAYING DOWN — the window where the stage's groups are filled in
// ============================================================

function openLaySheet() {
  const s = roomState;
  const goal = goalFor(s, localUid);
  if (!goal || !isMyTurn(s) || s.stage !== 'play' || s.laid?.[localUid]) return;
  selectedId = null;
  layDraft = { groups: goal.map(() => []), active: 0 };
  document.getElementById('lay-sheet').classList.remove('hidden');
  renderGame(s);
}
function closeLaySheet() {
  if (!layDraft) return;
  layDraft = null;
  document.getElementById('lay-sheet')?.classList.add('hidden');
  if (roomState?.status === 'playing') renderHand(roomState);
}
function cancelLay() { closeLaySheet(); }
function layAddCard(id) {
  if (!layDraft) return;
  const goal = goalFor(roomState, localUid);
  if (layDraft.groups.some(g => g.includes(id))) { layRemoveCard(id); return; }
  const card = myHand(roomState).find(c => c.id === id);
  if (!card) return;
  layDraft.groups[layDraft.active].push(id);
  FX.play('select');
  // a group that has enough valid cards hands over to the next unfinished one
  const g = layDraft.active;
  if (groupStatus(goal[g], layDraft.groups[g]).ok) {
    const next = layDraft.groups.findIndex((ids, i) => i !== g && !groupStatus(goal[i], ids).ok);
    if (next >= 0) layDraft.active = next;
  }
  renderLaySheet();
  renderHand(roomState);
}
function layRemoveCard(id) {
  layDraft.groups = layDraft.groups.map(g => g.filter(x => x !== id));
  renderLaySheet();
  renderHand(roomState);
}
function laySetActive(i) { if (layDraft) { layDraft.active = i; renderLaySheet(); } }
function layClear() { const goal = goalFor(roomState, localUid); layDraft = { groups: goal.map(() => []), active: 0 }; renderLaySheet(); renderHand(roomState); }
function layAuto() {
  const goal = goalFor(roomState, localUid);
  const sol = E10.solveGoal(myHand(roomState), goal);
  const msg = document.getElementById('lay-msg');
  if (!sol) { msg.textContent = t('lay.noWay'); msg.classList.remove('hidden'); FX.play('lose'); return; }
  msg.classList.add('hidden');
  layDraft = { groups: sol.map(g => g.map(c => c.id)), active: 0 };
  FX.play('truth');
  renderLaySheet();
  renderHand(roomState);
}
function groupStatus(g, ids) {
  const byId = Object.fromEntries(myHand(roomState).map(c => [c.id, c]));
  const cards = ids.map(id => byId[id]).filter(Boolean);
  if (cards.length && cards.length < g.n && !cards.some(E10.isSkip)) {
    // say what's wrong as soon as it's wrong, else how many are still needed
    const pad = [...cards, ...Array(g.n - cards.length).fill({ id: 'pad', color: 'wild', value: 'wild' })];
    const r = E10.checkGroup(g, pad);
    return r.ok ? { ok: false, need: g.n - cards.length } : r;
  }
  return E10.checkGroup(g, cards);
}
function renderLaySheet() {
  if (!layDraft) return;
  const s = roomState;
  const goal = goalFor(s, localUid);
  const byId = Object.fromEntries(myHand(s).map(c => [c.id, c]));
  const rows = goal.map((g, i) => {
    const st = groupStatus(g, layDraft.groups[i]);
    const why = st.ok ? t('why.ok') : st.need ? t('lay.need', { n: st.need }) : t('why.' + st.why);
    return `<div class="lay-group ${i === layDraft.active ? 'active' : ''} ${st.ok ? 'ok' : ''}" onclick="laySetActive(${i})">
      <div class="lay-group-head"><b>${esc(cap(groupText(g)))}</b><span class="lay-why">${st.ok ? '✓ ' : ''}${esc(why)}</span></div>
      <div class="lay-cards">${layDraft.groups[i].map(id => byId[id] ? cardHTML(byId[id], { cls: 'mini', attrs: `onclick="event.stopPropagation();layRemoveCard('${id}')"` }) : '').join('')
        || `<span class="lay-empty">${t('why.empty')}</span>`}</div>
    </div>`;
  }).join('');
  const used = new Set(layDraft.groups.flat());
  const left = E10.sortCards(myHand(s).filter(c => !used.has(c.id)), handSort);
  document.getElementById('lay-groups').innerHTML = rows;
  document.getElementById('lay-hand').innerHTML = left.map(c => cardHTML(c, { cls: 'playable', attrs: `onclick="layAddCard('${c.id}')"` })).join('');
  const allOk = goal.every((g, i) => groupStatus(g, layDraft.groups[i]).ok);
  document.getElementById('lay-confirm').disabled = !allOk;
}
async function confirmLay() {
  if (!layDraft) return;
  const groups = layDraft.groups.map(g => [...g]);
  FX.noteHand();
  closeLaySheet();
  const ok = await doLay(localUid, groups);
  if (!ok) FX.play('lose');
}

// ============================================================
// ROUND END WINDOW
// ============================================================

const ROUND_AUTO_NEXT = 25;   // seconds before the host's device deals by itself
let _roundTick = null;
function renderRoundEnd(state) {
  const modal = document.getElementById('round-modal');
  const r = state.roundResult;
  if (state.stage !== 'roundEnd' || !r) { modal.classList.add('hidden'); clearInterval(_roundTick); _roundTick = null; return; }
  const goals = goalsOf(state);
  const isHost = state.hostId === localUid;
  const host = state.players.find(p => p.id === state.hostId);
  document.getElementById('round-title').textContent = t('rd.title', { n: r.round });
  document.getElementById('round-sub').textContent = t('rd.out', { name: r.outName });
  document.getElementById('round-results').innerHTML = [...r.results]
    .sort((a, b) => b.to - a.to || a.total - b.total)
    .map(x => `<div class="rd-row ${x.passed ? 'passed' : 'stayed'} ${x.id === localUid ? 'me' : ''}">
      <span class="rd-name">${x.id === r.outId ? '🏁 ' : ''}${esc(x.name)}</span>
      <span class="rd-stage">${x.passed ? (x.to >= goals.length ? t('rd.passedLast') : t('rd.passed', { n: x.to + 1 })) : t('rd.stays', { n: x.to + 1 })}</span>
      <span class="rd-pts">${t('rd.points', { n: x.pts })}<small>${t('rd.total', { n: x.total })}</small></span>
    </div>`).join('');
  const btn = document.getElementById('round-next');
  const wait = document.getElementById('round-wait');
  btn.classList.toggle('hidden', !isHost);
  wait.classList.toggle('hidden', isHost);
  wait.textContent = t('rd.wait', { name: host?.name || '?' });
  modal.classList.remove('hidden');
  if (!_roundTick) {
    const tick = () => {
      const s = roomState;
      if (!s || s.stage !== 'roundEnd') { clearInterval(_roundTick); _roundTick = null; return; }
      const left = Math.max(0, ROUND_AUTO_NEXT - Math.floor((Date.now() - (s.roundResult?.at || Date.now())) / 1000));
      const el = document.getElementById('round-auto');
      if (el) el.textContent = t('rd.auto', { s: left });
      if (left <= 0 && s.hostId === localUid) handleNextRound();
    };
    tick();
    _roundTick = setInterval(tick, 1000);
  }
}

// ============================================================
// NOTIFICATIONS (the rest is in shared.js)
// ============================================================

function notify(title, body) {
  if (!notifEnabled || Notification.permission !== 'granted') return;
  if (!document.hidden && document.hasFocus()) return;
  playNotifSound();
  try { new Notification(title, { body, tag: 'etapa10' }); } catch (_) {}
}
function checkNotifications(state) {
  const prev = prevNotifState;
  prevNotifState = { status: state.status, turnKey: `${state.round}|${state.currentPlayerIndex}|${state.actionSeq}`, stage: state.stage, cur: state.currentPlayerIndex };
  if (!prev) return;
  if (prev.status === 'lobby' && state.status === 'playing') {
    notify(t('nt.started'), t('nt.first', { name: state.players[state.currentPlayerIndex]?.name || '?' }));
    return;
  }
  if (prev.status !== 'ended' && state.status === 'ended') {
    const won = state.winner === localUid;
    notify(won ? t('nt.won') : t('nt.over'), won ? t('nt.congrats') : t('nt.whoWon', { name: state.winnerName || '?' }));
    return;
  }
  if (state.status !== 'playing') return;
  if (state.stage === 'draw' && (prev.cur !== state.currentPlayerIndex || prev.stage !== 'draw') && isMyTurn(state)) {
    notify(t('nt.yourTurn'), t('nt.yourTurnBody'));
  }
}

// ============================================================
// BACK TO LOBBY, LEAVING, END VOTE, WINNER
// ============================================================

async function backToLobby() {
  if (!roomState) return;
  await roomRef().update({
    status: 'lobby',
    winner: null, winnerName: null, winnerReason: null,
    endVotes: [], hands: {}, drawPile: [], discardPile: [], log: [],
    melds: {}, laid: {}, blocked: {}, stage: FV.delete(), roundResult: FV.delete(),
    prevPlayerNames: roomState.players.map(p => p.name),
    readyVotes: [],
    players: roomState.players.map(p => ({ ...p, cardCount: 0 }))
  });
}
async function handleReadyVote() {
  if (!currentRoomId || !localUid) return;
  await roomRef().update({ readyVotes: FV.arrayUnion(localUid) });
}

function leaveRoomLocally() {
  clearSpotifyTrackFromRoom();
  teardownPresence();
  if (roomUnsub) { roomUnsub(); roomUnsub = null; }
  sessionStorage.clear();
  currentRoomId = null;
  roomState = null;
  fxPrevState = null;
  showScreen('landing');
}
async function handleLeaveLobby() {
  if (!roomState || !currentRoomId) { showScreen('landing'); return; }
  const state = roomState, ref = roomRef();
  const newPlayers = state.players.filter(p => p.id !== localUid);
  leaveRoomLocally();
  if (!newPlayers.some(p => !isBot(p.id))) { await ref.delete().catch(() => {}); return; }
  const update = { players: newPlayers, readyVotes: (state.readyVotes || []).filter(id => id !== localUid), lastActivity: FV.serverTimestamp() };
  if (state.hostId === localUid) update.hostId = newPlayers.find(p => !isBot(p.id)).id;
  await ref.update(update).catch(() => {});
}

async function handleLeaveGame() {
  if (!roomState || !currentRoomId) { showScreen('landing'); return; }
  const ok = await showDrawConfirm('red', '🚪', t('g.leaveQ'), t('g.leaveBody'), t('g.leave'), t('g.stay'), t('g.voteEnd'));
  if (ok === 'third') { handleEndGameVote(); return; }
  if (!ok) return;
  const ref = roomRef(), me = localUid, myName = localName;
  leaveRoomLocally();
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const cur = snap.data();
    const myIdx = cur.players.findIndex(p => p.id === me);
    if (myIdx < 0) return;
    const players = cur.players.filter(p => p.id !== me);
    const people = players.filter(p => !isBot(p.id));
    if (!people.length) { tx.delete(ref); return; }
    const log = addLog(cur.log, L('log.left', { name: myName }));
    const upd = { players, endVotes: (cur.endVotes || []).filter(id => id !== me), log, lastActivity: FV.serverTimestamp() };
    // my cards go back under the deck, so the card count stays right
    upd.drawPile = [...(cur.drawPile || []), ...((cur.hands || {})[me] || [])];
    const hands = { ...cur.hands }; delete hands[me]; upd.hands = hands;
    if (cur.hostId === me) upd.hostId = people[0].id;
    if (players.length === 1) {
      Object.assign(upd, { status: 'ended', winner: players[0].id, winnerName: players[0].name, winnerReason: 'lastPlayer',
        log: addLog(log, L('log.lastPlayer', { name: players[0].name })) });
    } else {
      // keep the turn with whoever was next
      let idx = cur.currentPlayerIndex;
      if (myIdx < idx) idx--;
      else if (myIdx === idx) { idx = idx % players.length; upd.stage = cur.stage === 'roundEnd' ? 'roundEnd' : 'draw'; }
      upd.currentPlayerIndex = idx;
      if (cur.dealer != null && myIdx <= cur.dealer) upd.dealer = Math.max(0, cur.dealer - 1);
    }
    tx.update(ref, upd);
  }).catch(e => console.error('leave failed', e));
}

async function handleEndGameVote() {
  const state = roomState;
  if (!state || state.status !== 'playing') return;
  const votes = state.endVotes || [];
  const voters = state.players.filter(p => !p.disconnected && !isBot(p.id)).length;
  if (votes.includes(localUid)) {
    await roomRef().update({ endVotes: FV.arrayRemove(localUid), log: addLog(state.log, L('log.unvote', { name: localName })), lastActivity: FV.serverTimestamp() });
  } else {
    await roomRef().update({ endVotes: FV.arrayUnion(localUid), log: addLog(state.log, L('log.vote', { name: localName, n: votes.length + 1, t: voters })), lastActivity: FV.serverTimestamp() });
  }
}
function renderEndVoteStatus(state) {
  const votes = state.endVotes || [];
  const btn = document.getElementById('end-game-btn');
  document.getElementById('end-vote-status').textContent = votes.length
    ? t('g.votes', { n: votes.length, t: state.players.filter(p => !p.disconnected && !isBot(p.id)).length }) : '';
  if (btn) {
    btn.textContent = votes.includes(localUid) ? t('g.withdraw') : t('g.end');
    btn.classList.toggle('btn-voted', votes.includes(localUid));
  }
}

function renderWinner(state) {
  const reason = state.winnerReason;
  document.getElementById('join-another-form')?.classList.add('hidden');
  document.getElementById('winner-error')?.classList.add('hidden');
  document.getElementById('winner-title').textContent =
    reason === 'vote' ? t('w.vote') : reason === 'lastPlayer' ? t('w.last') : t('w.winner');
  document.getElementById('winner-name').textContent = state.winnerName || '?';
  const goals = goalsOf(state);
  const el = document.getElementById('winner-standings');
  el.innerHTML = `<p class="w-how">${t('w.how')}</p>` + computeStandings(state).map((s, i) => `
    <div class="standing-row ${s.id === state.winner ? 'winner-row' : ''}">
      <span class="standing-rank">#${i + 1}</span>
      <span class="standing-name">${esc(s.name)}</span>
      <span class="standing-stats">${s.stage >= goals.length ? t('w.standingDone', { p: s.points }) : t('w.standing', { e: s.stage + 1, p: s.points })}</span>
    </div>`).join('');
  el.classList.remove('hidden');
  if (typeof afterWinnerRender === 'function') afterWinnerRender(state);
}
function showJoinAnother() { document.getElementById('join-another-form').classList.toggle('hidden'); }
async function handleJoinAnother() {
  const code = document.getElementById('winner-room-code').value.trim().toUpperCase();
  const showErr = msg => {
    const el = document.getElementById('winner-error');
    el.textContent = msg; el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 3500);
  };
  if (code.length !== 6) { showErr(t('err.code')); return; }
  if (!localUid) { showErr(t('err.connecting')); return; }
  const snap = await db.collection('rooms').doc(code).get();
  if (!snap.exists || snap.data()?.game !== GAME_ID) { showErr(t('err.notFound')); return; }
  const data = snap.data();
  if (data.status !== 'lobby') { showErr(t('err.started')); return; }
  if (data.players.length >= MAX_PLAYERS) { showErr(t('err.full', { n: MAX_PLAYERS })); return; }
  if (roomUnsub) { roomUnsub(); roomUnsub = null; }
  if (!data.players.find(p => p.id === localUid)) {
    await db.collection('rooms').doc(code).update({ players: FV.arrayUnion({ id: localUid, name: localName, cardCount: 0 }) });
  }
  currentRoomId = code;
  sessionStorage.setItem('roomId', code);
  sessionStorage.setItem('playerName', localName);
  sessionStorage.setItem('playerEmoji', selectedEmoji);
  subscribeToRoom(code);
  showScreen('lobby');
}
function returnToMain() { leaveRoomLocally(); }

window.addEventListener('beforeunload', () => {
  if (presenceRef) { presenceRef.onDisconnect().cancel(); presenceRef.remove(); }
  if (typeof voiceActiveRef !== 'undefined' && voiceActiveRef) { voiceActiveRef.onDisconnect().cancel(); voiceActiveRef.remove(); }
});

// A two- or three-button question window (from Fiesta). Resolves true, false or 'third'.
function showDrawConfirm(accent, icon, title, message, okLabel, cancelLabel, thirdLabel) {
  return new Promise(resolve => {
    const modal = document.getElementById('draw-confirm-modal');
    const card = document.getElementById('draw-confirm-card');
    card.dataset.accent = accent;
    document.getElementById('draw-confirm-icon').textContent = icon;
    document.getElementById('draw-confirm-title').textContent = title;
    document.getElementById('draw-confirm-msg').textContent = message;
    const okBtn = document.getElementById('draw-confirm-ok');
    const cancelBtn = document.getElementById('draw-confirm-cancel');
    const thirdBtn = document.getElementById('draw-confirm-third');
    okBtn.textContent = okLabel;
    cancelBtn.textContent = cancelLabel || t('ui.cancel');
    thirdBtn.classList.toggle('hidden', !thirdLabel);
    if (thirdLabel) thirdBtn.textContent = thirdLabel;
    modal.classList.remove('hidden');
    const done = v => { modal.classList.add('hidden'); okBtn.onclick = cancelBtn.onclick = thirdBtn.onclick = null; resolve(v); };
    okBtn.onclick = () => done(true);
    cancelBtn.onclick = () => done(false);
    thirdBtn.onclick = () => done('third');
  });
}

// ============================================================
// BOTS — played by the host's device, one step per tick so people can follow
// ============================================================

// Personalities change how a bot plays; the host picks the level for all of them.
//   fisher   takes from the discard pile more often
//   blocker  plays Blocks at once, always on the leader
//   careful  gets rid of its 10s, 11s and 12s first, to lose fewer points
const BOT_PERSONAS = {
  balanced: { name: 'Robo',     icon: '🤖' },
  fisher:   { name: 'Pescador', icon: '🎣' },
  blocker:  { name: 'Muro',     icon: '🧱' },
  careful:  { name: 'Cauto',    icon: '🧐' }
};
const BOT_ORDER = ['balanced', 'fisher', 'blocker', 'careful'];
// random: chance of a careless discard · smartTake: uses the stage finder to decide on
// the discard pile · hitAll: adds every card it can to the table
const BOT_LEVELS = {
  easy:   { random: .45, smartTake: false, hitAll: false },
  normal: { random: .1,  smartTake: true,  hitAll: true },
  hard:   { random: 0,   smartTake: true,  hitAll: true }
};
const botLevel = state => BOT_LEVELS[state?.botLevel] || BOT_LEVELS.normal;
const botGenUid = () => 'bot_' + Math.random().toString(36).slice(2, 10);
function makeBot(players) {
  const used = new Set(players.filter(p => isBot(p.id)).map(p => p.persona));
  const persona = BOT_ORDER.find(k => !used.has(k)) || BOT_ORDER[players.length % BOT_ORDER.length];
  const P = BOT_PERSONAS[persona];
  return { id: botGenUid(), name: getUniqueName(`${P.icon} ${P.name}`, players), cardCount: 0, isBot: true, persona };
}
async function handleAddBot() {
  if (!roomState || roomState.hostId !== localUid || roomState.players.length >= MAX_PLAYERS) return;
  await roomRef().update({ players: FV.arrayUnion(makeBot(roomState.players)), lastActivity: FV.serverTimestamp() });
}
async function handleRemoveBot(botId) {
  if (!roomState || roomState.hostId !== localUid || !isBot(botId)) return;
  await roomRef().update({ players: roomState.players.filter(p => p.id !== botId), lastActivity: FV.serverTimestamp() });
}

let botTickTimer = null, botTickRunning = false;
function scheduleBotTick(state) {
  if (!state || state.hostId !== localUid || state.status !== 'playing') return;
  const cur = state.players[state.currentPlayerIndex];
  if (!cur || !isBot(cur.id) || state.stage === 'roundEnd') return;
  if (cur.disconnected) {
    roomRef().update({ players: state.players.map(p => isBot(p.id) ? { ...p, disconnected: false } : p) }).catch(() => {});
    return;
  }
  clearTimeout(botTickTimer);
  const delay = state.stage === 'draw' ? 1300 + Math.random() * 900 : 900 + Math.random() * 500;
  botTickTimer = setTimeout(doBotTick, delay);
}
async function doBotTick() {
  const state = roomState;
  if (botTickRunning || !state || state.status !== 'playing' || state.hostId !== localUid || !currentRoomId) return;
  const cur = state.players[state.currentPlayerIndex];
  if (!cur || !isBot(cur.id)) return;
  botTickRunning = true;
  try { await botStep(state, cur); } finally { botTickRunning = false; }
}

// One step of a bot's turn: draw → (lay down) → (add cards) → discard
async function botStep(state, bot) {
  const lvl = botLevel(state);
  const hand = state.hands?.[bot.id] || [];
  const goal = goalFor(state, bot.id);
  const laid = !!state.laid?.[bot.id];
  if (state.stage === 'draw') {
    await doDraw(bot.id, botWantsDiscard(state, bot, hand, goal, laid, lvl));
    return;
  }
  if (!laid && goal) {
    const sol = E10.solveGoal(hand, goal);
    if (sol) { await doLay(bot.id, sol.map(g => g.map(c => c.id))); return; }
  }
  if (laid) {
    const hit = botFindHit(state, hand, lvl);
    if (hit) { await doHit(bot.id, hit.card.id, hit.owner, hit.idx); return; }
  }
  const { card, target } = botChooseDiscard(state, bot, hand, goal, laid, lvl);
  if (card) await doDiscard(bot.id, card.id, target);
}

function botWantsDiscard(state, bot, hand, goal, laid, lvl) {
  const top = (state.discardPile || [])[(state.discardPile || []).length - 1];
  if (!top || E10.isSkip(top)) return false;
  if (E10.isWild(top)) return true;
  if (laid) return E10.hitTargets(state.melds, top).length > 0;
  if (!goal) return false;
  if (lvl.smartTake && E10.solveGoal([...hand, top], goal)) return true;
  if (!lvl.smartTake && Math.random() < .5) return false;
  const withTop = [...hand, top];
  const worst = Math.min(...hand.map(c => E10.keepScore(c, withTop, goal)));
  const gain = E10.keepScore(top, withTop, goal) - worst;
  return gain >= (bot.persona === 'fisher' ? 1 : 2.5);
}
function botFindHit(state, hand, lvl) {
  // natural cards first; a wild only when it's the last thing that can go
  const order = [...hand].sort((a, b) => E10.isWild(a) - E10.isWild(b));
  for (const card of order) {
    const where = E10.hitTargets(state.melds, card);
    if (where.length) {
      if (!lvl.hitAll && Math.random() < .4) return null;
      return { card, ...where[0] };
    }
  }
  return null;
}
function botChooseDiscard(state, bot, hand, goal, laid, lvl) {
  if (!hand.length) return { card: null };
  const targets = blockTargets(state, bot.id);
  const leader = [...targets].sort((a, b) =>
    progressOf(state, b.id) - progressOf(state, a.id) || (state.laid?.[b.id] ? 1 : 0) - (state.laid?.[a.id] ? 1 : 0) || a.cardCount - b.cardCount)[0];
  const skip = hand.find(E10.isSkip);
  if (skip && targets.length) {
    const target = Math.random() < lvl.random ? targets[Math.floor(Math.random() * targets.length)] : leader;
    return { card: skip, target: target.id };
  }
  const pool = hand.filter(c => !E10.isWild(c));
  if (!pool.length) return { card: hand[0], target: null };   // only wilds left: one has to go
  if (Math.random() < lvl.random) return { card: pool[Math.floor(Math.random() * pool.length)] };
  if (laid || !goal) {
    // after laying down, every card left is only points: the dearest goes first
    return { card: [...pool].sort((a, b) => E10.cardPoints(b) - E10.cardPoints(a) || E10.num(b) - E10.num(a))[0] };
  }
  const score = c => E10.keepScore(c, hand, goal) - (bot.persona === 'careful' ? E10.cardPoints(c) / 10 : 0);
  return { card: [...pool].sort((a, b) => score(a) - score(b) || E10.cardPoints(b) - E10.cardPoints(a))[0] };
}

// The turn timer ran out on my turn (extras.js): draw if I haven't, then discard the
// card a bot would. Laying down is left to the player — it's their choice.
async function timeoutMyTurn() {
  const s = roomState;
  if (!s || !isMyTurn(s)) return;
  closeLaySheet();
  if (s.stage === 'draw') {
    await doDraw(localUid, false);
    await new Promise(r => setTimeout(r, 400));
  }
  const now = roomState;
  if (!now || !isMyTurn(now) || now.stage !== 'play') return;
  const hand = myHand(now);
  const { card, target } = botChooseDiscard(now, { id: localUid, persona: 'balanced' }, hand, goalFor(now, localUid), !!now.laid?.[localUid], BOT_LEVELS.normal);
  if (card) {
    selectedId = null;
    await act(cur => (canMove(cur, localUid, 'play') ? { log: addLog(cur.log, L('log.timeout', { name: localName })) } : null));
    await doDiscard(localUid, card.id, target);
  }
}
