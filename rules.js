// ============================================================
// ETAPA10 — the rules, with no screen and no Firebase in them
//
// Everything that decides what is allowed lives here, so it can be tested on its own
// (node rules.test.js) and so the players' screens, the bots and the turn timer all
// ask the same questions. app.js only moves cards around and saves the room.
//
// Cards:  { id, color, value }
//   value '1'…'12' in four colours (two of each)  — 96 cards
//   value 'wild' (Comodín, color 'wild')           —  8 cards
//   value 'skip' (Bloqueo, color 'skip')           —  4 cards
//
// A goal (etapa) is a list of groups: { t, n }
//   t: 'set'  n cards of the same number
//      'run'  n numbers in a row (any colours)
//      'color' n cards of one colour
//      'crun' n numbers in a row, all one colour
// A group on the table (a "meld") is { t, cards, start?, value?, color? }.
// ============================================================

const E10 = (() => {

  const COLORS = ['orange', 'teal', 'purple', 'pink'];
  const MAX_NUM = 12;

  // ---- The goal lists (the host picks one in the room) ----
  // Our own lists. Each one gets harder as it goes, and none needs more than
  // 10 cards, so it can always be laid from an 11-card hand.
  const S = n => ({ t: 'set', n }), R = n => ({ t: 'run', n }),
        C = n => ({ t: 'color', n }), CR = n => ({ t: 'crun', n });
  const LISTS = {
    corta: [
      [S(3), S(2)],
      [R(5)],
      [C(5)],
      [S(4), R(3)],
      [CR(4), S(2)]
    ],
    clasica: [
      [S(2), S(2), S(2)],
      [S(3), R(3)],
      [R(5)],
      [C(6)],
      [S(3), S(3), S(2)],
      [CR(4), S(2)],
      [S(4), R(4)],
      [R(8)],
      [C(4), S(4)],
      [S(5), R(4)]
    ],
    dificil: [
      [S(3), R(4)],
      [S(4), S(4)],
      [R(7)],
      [C(7)],
      [CR(5)],
      [S(4), R(5)],
      [S(3), S(3), S(3)],
      [R(9)],
      [CR(4), S(4)],
      [S(5), CR(5)]
    ]
  };
  const LIST_IDS = ['corta', 'clasica', 'dificil'];
  const listOf = id => LISTS[id] || LISTS.clasica;

  // ---- Cards ----
  const isWild = c => c?.value === 'wild';
  const isSkip = c => c?.value === 'skip';
  const isNatural = c => !!c && !isWild(c) && !isSkip(c);
  const num = c => parseInt(c.value, 10);

  function createDeck() {
    const deck = [];
    let k = 0;
    for (const color of COLORS) {
      for (let v = 1; v <= MAX_NUM; v++) {
        deck.push({ id: 'c' + k++, color, value: String(v) });
        deck.push({ id: 'c' + k++, color, value: String(v) });
      }
    }
    for (let i = 0; i < 8; i++) deck.push({ id: 'c' + k++, color: 'wild', value: 'wild' });
    for (let i = 0; i < 4; i++) deck.push({ id: 'c' + k++, color: 'skip', value: 'skip' });
    return deck;
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Points left in a hand when somebody else goes out (low is good)
  function cardPoints(c) {
    if (isWild(c)) return 25;
    if (isSkip(c)) return 15;
    return num(c) >= 10 ? 10 : 5;
  }
  const handPoints = hand => (hand || []).reduce((s, c) => s + cardPoints(c), 0);

  // ---- Checking one group ----
  // Every group needs at least one real number card: a group made only of wilds
  // would say nothing about what it is, and nobody could add to it.
  // Returns { ok, why } — why is a short key app.js turns into words.
  function checkGroup(g, cards) {
    if (!cards.length) return { ok: false, why: 'empty' };
    if (cards.some(isSkip)) return { ok: false, why: 'skip' };
    if (cards.length < g.n) return { ok: false, why: 'short' };
    const nat = cards.filter(isNatural);
    if (!nat.length) return { ok: false, why: 'allWild' };
    if (g.t === 'set') {
      return nat.every(c => c.value === nat[0].value) ? { ok: true } : { ok: false, why: 'sameNumber' };
    }
    if (g.t === 'color') {
      return nat.every(c => c.color === nat[0].color) ? { ok: true } : { ok: false, why: 'sameColor' };
    }
    // runs
    if (g.t === 'crun' && !nat.every(c => c.color === nat[0].color)) return { ok: false, why: 'sameColor' };
    if (runStart(cards) === null) {
      const vals = nat.map(num);
      return { ok: false, why: new Set(vals).size !== vals.length ? 'repeat' : 'gap' };
    }
    return { ok: true };
  }

  // Where a run starts, or null when the cards can't make one. Wilds fill the gaps;
  // when there is a choice, the run sits as low as it can (extra wilds go on top).
  function runStart(cards) {
    const len = cards.length;
    if (len > MAX_NUM) return null;
    const vals = cards.filter(isNatural).map(num);
    if (!vals.length || new Set(vals).size !== vals.length) return null;
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const s = Math.max(1, hi - len + 1);
    return (s <= lo && s + len - 1 <= MAX_NUM) ? s : null;
  }

  // A checked group, ready for the table: runs are put in order with their wilds
  // in the gaps, so everyone sees what each wild stands for.
  function makeMeld(g, cards) {
    if (g.t === 'set') return { t: 'set', value: cards.find(isNatural).value, cards: [...cards] };
    if (g.t === 'color') return { t: 'color', color: cards.find(isNatural).color, cards: sortCards(cards, 'number') };
    const start = runStart(cards);
    const slots = new Array(cards.length).fill(null);
    for (const c of cards.filter(isNatural)) slots[num(c) - start] = c;
    const wilds = cards.filter(isWild);
    for (let i = 0; i < slots.length; i++) if (!slots[i]) slots[i] = wilds.shift();
    const m = { t: g.t, start, cards: slots };
    if (g.t === 'crun') m.color = cards.find(isNatural).color;
    return m;
  }

  // ---- Adding one card to a group already on the table ----
  // Returns { ok, end } — end says which side of a run it goes on.
  function canHit(meld, card) {
    if (!card || isSkip(card)) return { ok: false };
    if (meld.t === 'set') return { ok: isWild(card) || card.value === meld.value };
    if (meld.t === 'color') return { ok: isWild(card) || card.color === meld.color };
    // runs: one more number at either end (a wild goes on top unless the top is 12)
    const lo = meld.start, hi = meld.start + meld.cards.length - 1;
    if (meld.t === 'crun' && !isWild(card) && card.color !== meld.color) return { ok: false };
    if (isWild(card)) {
      if (hi < MAX_NUM) return { ok: true, end: 'high' };
      if (lo > 1) return { ok: true, end: 'low' };
      return { ok: false };
    }
    const v = num(card);
    if (v === hi + 1) return { ok: true, end: 'high' };
    if (v === lo - 1) return { ok: true, end: 'low' };
    return { ok: false };
  }
  function applyHit(meld, card) {
    const h = canHit(meld, card);
    if (!h.ok) return null;
    if (meld.t === 'set' || meld.t === 'color') return { ...meld, cards: [...meld.cards, card] };
    return h.end === 'high'
      ? { ...meld, cards: [...meld.cards, card] }
      : { ...meld, start: meld.start - 1, cards: [card, ...meld.cards] };
  }
  // Every place on the table a card could go: [{ owner, idx }]
  function hitTargets(melds, card) {
    const out = [];
    for (const [owner, list] of Object.entries(melds || {})) {
      (list || []).forEach((m, idx) => { if (canHit(m, card).ok) out.push({ owner, idx }); });
    }
    return out;
  }

  // ---- Finding a way to lay the goal (the "help me" button and the bots) ----
  // Tries the groups in every order; inside a group it tries the options that use the
  // fewest wilds first, so the first answer found spends as few wilds as it can.
  // Returns an array of card lists (one per group, in the goal's order) or null.
  function combos(arr, k, start = 0, pick = [], out = []) {
    if (pick.length === k) { out.push([...pick]); return out; }
    for (let i = start; i <= arr.length - (k - pick.length); i++) {
      pick.push(arr[i]); combos(arr, k, i + 1, pick, out); pick.pop();
    }
    return out;
  }
  // Ways to make one group from the cards available (fewest wilds first)
  function groupOptions(g, cards) {
    const nat = cards.filter(isNatural), wilds = cards.filter(isWild);
    const W = wilds.length, out = [];
    if (g.t === 'set' || g.t === 'color') {
      const key = g.t === 'set' ? (c => c.value) : (c => c.color);
      const buckets = {};
      for (const c of nat) (buckets[key(c)] = buckets[key(c)] || []).push(c);
      for (let k = g.n; k >= 1; k--) {
        if (g.n - k > W) break;
        for (const list of Object.values(buckets)) {
          if (list.length < k) continue;
          for (const pick of combos(list, k)) out.push([...pick, ...wilds.slice(0, g.n - k)]);
        }
      }
      return out;
    }
    // runs: every window of n numbers; each number is a real card when there is one
    const colors = g.t === 'crun' ? COLORS : [null];
    const found = [];
    for (const col of colors) {
      const pool = col ? nat.filter(c => c.color === col) : nat;
      for (let s = 1; s + g.n - 1 <= MAX_NUM; s++) {
        const pick = [];
        let need = 0;
        for (let v = s; v < s + g.n; v++) {
          const c = pool.find(x => num(x) === v);
          if (c) pick.push(c); else need++;
        }
        if (pick.length >= 1 && need <= W) found.push({ need, cards: [...pick, ...wilds.slice(0, need)] });
      }
    }
    found.sort((a, b) => a.need - b.need);
    return found.map(f => f.cards);
  }
  function permutations(arr) {
    if (arr.length <= 1) return [arr];
    const out = [];
    arr.forEach((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).forEach(p => out.push([x, ...p])));
    return out;
  }
  function solveGoal(hand, goal) {
    let best = null, bestWilds = Infinity, budget = 60000;
    const order0 = goal.map((_, i) => i);
    for (const order of permutations(order0)) {
      const res = new Array(goal.length);
      (function go(depth, left, wildsUsed) {
        if (budget-- <= 0 || wildsUsed >= bestWilds) return;
        if (depth === order.length) { best = res.map(x => x); bestWilds = wildsUsed; return; }
        const gi = order[depth];
        for (const opt of groupOptions(goal[gi], left)) {
          const ids = new Set(opt.map(c => c.id));
          res[gi] = opt;
          go(depth + 1, left.filter(c => !ids.has(c.id)), wildsUsed + opt.filter(isWild).length);
          if (bestWilds === 0) return;
        }
      })(0, hand.filter(c => !isSkip(c)), 0);
      if (bestWilds === 0) break;
    }
    return best;
  }

  // ---- How useful a card is to a hand that hasn't laid its goal yet (bots) ----
  // Rough, and on purpose: it only has to tell a card worth keeping from one that isn't.
  function keepScore(card, hand, goal) {
    if (isWild(card)) return 100;
    if (isSkip(card)) return -5;
    const others = hand.filter(c => c.id !== card.id && isNatural(c));
    const types = new Set(goal.map(g => g.t));
    let best = 0;
    if (types.has('set')) best = Math.max(best, others.filter(c => c.value === card.value).length * 3);
    if (types.has('color')) best = Math.max(best, others.filter(c => c.color === card.color).length * 1.5);
    if (types.has('run') || types.has('crun')) {
      const v = num(card);
      const pool = types.has('crun') && !types.has('run') ? others.filter(c => c.color === card.color) : others;
      const near = new Set(pool.map(num).filter(x => x !== v && Math.abs(x - v) <= 2));
      const dup = pool.some(c => num(c) === v) ? 1 : 0;
      best = Math.max(best, near.size * 1.6 - dup);
    }
    return best;
  }

  // ---- Sorting a hand for display ----
  function sortCards(cards, by = 'number') {
    const rank = c => isWild(c) ? 100 : isSkip(c) ? 101 : num(c);
    const crank = c => { const i = COLORS.indexOf(c.color); return i < 0 ? 9 : i; };
    return [...cards].sort((a, b) => by === 'color'
      ? crank(a) - crank(b) || rank(a) - rank(b)
      : rank(a) - rank(b) || crank(a) - crank(b));
  }

  return {
    COLORS, MAX_NUM, LISTS, LIST_IDS, listOf,
    isWild, isSkip, isNatural, num, createDeck, shuffle, cardPoints, handPoints,
    checkGroup, runStart, makeMeld, canHit, applyHit, hitTargets,
    solveGoal, groupOptions, keepScore, sortCards
  };
})();

if (typeof module !== 'undefined') module.exports = E10;
