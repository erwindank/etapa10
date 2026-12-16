// ============================================================
// I18N — Spanish / English text
//
// t('key', { name: 'Ana' }) returns the text in the chosen language, with {name}
// replaced. Missing English keys fall back to Spanish, missing keys show the key.
// Loaded before every other script so all of them can use t().
//
// The game log is saved as { k, p } (a key and its values), not as finished text,
// so each player reads it in their own language: see logText() in app.js.
// ============================================================

const I18N = { es: {}, en: {} };

// The chosen language: saved per device, Spanish by default
let LANG = (() => {
  try { return localStorage.getItem('etapaLang') === 'en' ? 'en' : 'es'; } catch (_) { return 'es'; }
})();
try { document.documentElement.lang = LANG; } catch (_) {}

function t(key, params) {
  let s = I18N[LANG]?.[key] ?? I18N.es[key] ?? key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
  return s;
}

// Adds a block of strings: addStrings({ key: ['español', 'English'], ... })
function addStrings(map) {
  for (const [k, [es, en]] of Object.entries(map)) {
    I18N.es[k] = es;
    I18N.en[k] = en ?? es;
  }
}

// English only: for fixed text in index.html, whose Spanish is written in the page
function addEnglish(map) { Object.assign(I18N.en, map); }

// Switches language, saves it, and tells the page to redraw ('langchange' event)
function setLanguage(lang) {
  LANG = lang === 'en' ? 'en' : 'es';
  try { localStorage.setItem('etapaLang', LANG); } catch (_) {}
  document.documentElement.lang = LANG;
  applyStaticI18n();
  document.dispatchEvent(new Event('langchange'));
}

// Fixed text in index.html: elements with data-i18n="key" (text) or
// data-i18n-ph="key" (placeholder) / data-i18n-title="key" (tooltip).
// The Spanish text written in the HTML is kept as the fallback.
function applyStaticI18n() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    if (el.dataset.i18nEs === undefined) el.dataset.i18nEs = el.innerHTML;
    const k = el.dataset.i18n;
    el.innerHTML = (LANG === 'es' || !I18N.en[k]) ? (I18N.es[k] ?? el.dataset.i18nEs) : I18N.en[k];
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    if (el.dataset.i18nPhEs === undefined) el.dataset.i18nPhEs = el.placeholder;
    el.placeholder = I18N[LANG][el.dataset.i18nPh] ?? el.dataset.i18nPhEs;
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    if (el.dataset.i18nTitleEs === undefined) el.dataset.i18nTitleEs = el.title;
    el.title = I18N[LANG][el.dataset.i18nTitle] ?? el.dataset.i18nTitleEs;
  });
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('selected', b.dataset.lang === LANG));
}

const colorLabel = c => t('color.' + c);

// ---- Cards and goals ----
addStrings({
  'color.orange': ['Naranja', 'Orange'], 'color.teal': ['Turquesa', 'Teal'],
  'color.purple': ['Morado', 'Purple'], 'color.pink': ['Rosa', 'Pink'],
  'card.wild': ['Comodín', 'Wild'], 'card.skip': ['Bloqueo', 'Block'],
  // groups, singular wording by size where Spanish has a word for it
  'g.set2': ['una pareja', 'a pair'], 'g.set3': ['un trío', 'three of a kind'],
  'g.set4': ['un cuarteto', 'four of a kind'], 'g.set5': ['un quinteto', 'five of a kind'],
  'g.setN': ['{n} iguales', '{n} of a kind'],
  'g.run': ['escalera de {n}', 'run of {n}'],
  'g.color': ['{n} del mismo color', '{n} of one colour'],
  'g.crun': ['escalera de {n} del mismo color', 'run of {n} in one colour'],
  'g.and': ['y', 'and'],
  // short forms for the seats and the table (goalShort in app.js)
  'gs.pair': ['Pareja', 'Pair'], 'gs.three': ['Trío', 'Three of a kind'], 'gs.setN': ['{n} iguales', '{n} of a kind'],
  'gs.run': ['Escalera {n}', 'Run of {n}'], 'gs.color': ['{n} del mismo color', '{n} of one colour'],
  'gs.crun': ['Escalera de color {n}', 'Colour run of {n}'],
  'goal.title': ['Etapa {n}', 'Stage {n}'],
  'goal.of': ['Etapa {n} de {t}', 'Stage {n} of {t}'],
  'goal.done': ['¡Lista terminada!', 'List finished!'],
  'list.corta': ['Corta', 'Short'], 'list.clasica': ['Clásica', 'Classic'], 'list.dificil': ['Difícil', 'Hard'],
  'list.cortaDesc': ['5 etapas, para una partida rápida.', '5 stages, for a quick game.'],
  'list.clasicaDesc': ['10 etapas que van subiendo poco a poco.', '10 stages that get harder step by step.'],
  'list.dificilDesc': ['10 etapas más largas, con escaleras de color.', '10 longer stages, with colour runs.'],
  'list.label': ['Lista de etapas', 'Stage list'],
  'list.show': ['Ver las etapas', 'See the stages'], 'list.hide': ['Ocultar', 'Hide']
});

// ---- Words used by app.js ----
addStrings({
  'ui.copy': ['Copiar', 'Copy'], 'ui.copied': ['¡Copiado!', 'Copied!'], 'ui.cancel': ['Cancelar', 'Cancel'],
  'ui.close': ['Cerrar', 'Close'], 'ui.retry': ['Reintentar', 'Try again'], 'ui.disconnect': ['Desconectar', 'Disconnect'],
  'ui.someone': ['Alguien', 'Someone'], 'chat.me': ['(yo)', '(me)'],
  'err.name': ['Escribe tu nombre primero', 'Type your name first'],
  'err.connecting': ['Aún conectando… intenta de nuevo', 'Still connecting… try again'],
  'err.code': ['Introduce el código de sala de 6 caracteres', 'Enter the 6-character room code'],
  'err.notFound': ['Sala no encontrada', 'Room not found'],
  'err.ended': ['La partida ya terminó', 'That game has already ended'],
  'err.started': ['La partida ya comenzó. Pide que te esperen a la siguiente.', 'That game has already started. Ask them to wait for you next game.'],
  'err.full': ['Sala llena (máximo {n})', 'Room full (max {n})'],
  'lob.removeBot': ['Quitar bot', 'Remove bot'], 'lob.back': ['vuelve', 'back'], 'lob.readyBadge': ['✓ listo', '✓ ready'],
  'lob.dc': ['desconectado', 'disconnected'], 'lob.ready': ['✓ Estás listo para jugar', "✓ You're ready to play"],
  'lob.again': ['¡Quiero jugar de nuevo!', 'I want to play again!'], 'lob.start': ['Iniciar partida', 'Start game'],
  'lob.waitingPlayers': ['Esperando jugadores…', 'Waiting for players…'], 'lob.addBot': ['+ Añadir bot', '+ Add bot'],
  'vc.title': ['Chat de voz', 'Voice chat'], 'vc.opened': ['{name} abrió el micrófono', '{name} turned their mic on'],
  'vc.left': ['{name} dejó el chat de voz', '{name} left voice chat'], 'vc.muted': ['{name} silenció el micrófono', '{name} muted their mic'],
  'vc.unmuted': ['{name} activó el micrófono', '{name} unmuted their mic'], 'vc.noMic': ['No se pudo acceder al micrófono', 'Could not use the microphone'],
  'vc.join': ['Unirse al chat de voz', 'Join voice chat'], 'vc.mute': ['Silenciar micrófono', 'Mute microphone'], 'vc.leave': ['Salir del chat de voz', 'Leave voice chat'],
  'nt.on': ['🔔 Notificaciones activadas', '🔔 Notifications on'], 'nt.onBody': ['Recibirás avisos del juego.', "You'll get game alerts."],
  'nt.disable': ['Desactivar notificaciones', 'Turn off notifications'], 'nt.enable': ['Activar notificaciones', 'Turn on notifications'],
  'nt.started': ['¡La partida comenzó!', 'The game has started!'], 'nt.first': ['{name} va primero.', '{name} goes first.'],
  'nt.won': ['🏆 ¡Ganaste!', '🏆 You won!'], 'nt.over': ['🎉 Partida terminada', '🎉 Game over'],
  'nt.congrats': ['¡Felicidades!', 'Congratulations!'], 'nt.whoWon': ['Ganó {name}', '{name} won'],
  'nt.yourTurn': ['¡Es tu turno!', "It's your turn!"], 'nt.yourTurnBody': ['Roba una carta para empezar.', 'Draw a card to start.'],
  'nt.round': ['Ronda terminada', 'Round over'],
  'mu.mute': ['Silenciar música', 'Mute music'], 'mu.play': ['Activar música', 'Play music'],
  'g.leaveQ': ['¿Seguro que quieres salir?', 'Are you sure you want to leave?'],
  'g.leaveBody': ['Si sales ahora no podrás ver la puntuación final ni serás incluido en el marcador. Si quieres terminar la partida y ver los resultados, vota para finalizar.', "If you leave now you won't see the final score or be counted in it. To end the game and see the results, vote to end instead."],
  'g.leave': ['Salir', 'Leave'], 'g.stay': ['Quedarme', 'Stay'], 'g.voteEnd': ['Votar Terminar', 'Vote to end'],
  'g.votes': ['{n}/{t} quieren terminar', '{n}/{t} want to end'], 'g.withdraw': ['Retirar voto', 'Withdraw vote'], 'g.end': ['Terminar', 'End game'],
  'w.vote': ['🤝 ¡Partida terminada!', '🤝 Game over!'], 'w.last': ['🏆 ¡Último en pie!', '🏆 Last one standing!'],
  'w.winner': ['🎉 ¡Ganador!', '🎉 Winner!'],
  'w.standing': ['Etapa {e} · {p} pts', 'Stage {e} · {p} pts'],
  'w.standingDone': ['¡Lista completa! · {p} pts', 'List complete! · {p} pts'],
  'w.how': ['Gana quien llegue más lejos en la lista; si empatan, el que tenga menos puntos.', 'Whoever got furthest down the list wins; on a tie, the one with fewest points.'],
  'sp.cancel': ['Cancelaste la conexión con Spotify.', 'You cancelled the Spotify connection.'],
  'sp.session': ['Error de sesión Spotify. Intenta de nuevo.', 'Spotify session error. Try again.'],
  'sp.fetch': ['No se pudo contactar Spotify. Revisa tu conexión.', "Couldn't reach Spotify. Check your connection."],
  'sp.other': ['Error de Spotify: {e}', 'Spotify error: {e}'], 'sp.nothing': ['Sin reproducción activa ahora mismo.', 'Nothing playing right now.'],
  'sp.connected': ['Conectado a Spotify', 'Connected to Spotify'], 'sp.on': ['Spotify conectado', 'Spotify connected'],
  'sp.connectTitle': ['Conectar Spotify', 'Connect Spotify'],
  'sp.desc': ['Comparte lo que estás escuchando con los demás jugadores. Aparecerá en la barra superior.', "Share what you're listening to with the other players. It shows in the top bar."],
  'sp.connectBtn': ['Conectar cuenta', 'Connect account'], 'sp.errTitle': ['Error de Spotify', 'Spotify error'],
  'lf.notFound': ['Usuario no encontrado en Last.fm.', 'User not found on Last.fm.'], 'lf.netError': ['Error de conexión. Intenta de nuevo.', 'Connection error. Try again.'],
  'lf.now': ['Escuchando ahora', 'Listening now'], 'lf.last': ['Última escuchada', 'Last played'], 'lf.none': ['Sin historial de Last.fm.', 'No Last.fm history.'],
  'lf.as': ['Conectado como {name}', 'Connected as {name}'], 'lf.connectTitle': ['Conectar Last.fm', 'Connect Last.fm'],
  'lf.desc': ['Introduce tu usuario de Last.fm para compartir lo que escuchas (funciona con Spotify, Apple Music, Tidal y más).', 'Enter your Last.fm username to share what you listen to (works with Spotify, Apple Music, Tidal and more).'],
  'lf.placeholder': ['Tu usuario de Last.fm', 'Your Last.fm username'], 'lf.connect': ['Conectar', 'Connect']
});

// ---- The table ----
addStrings({
  'st.draw': ['🎴 ¡Tu turno! Roba del mazo o del descarte.', '🎴 Your turn! Draw from the deck or the discard pile.'],
  'st.play': ['Baja tu etapa, añade cartas a la mesa o descarta una para terminar.', 'Lay down your stage, add to the table, or discard one to finish.'],
  'st.playLaid': ['Añade cartas a la mesa o descarta una para terminar.', 'Add cards to the table or discard one to finish.'],
  'st.turnOf': ['Turno de {name}', "{name}'s turn"],
  'st.pickTarget': ['¿A quién bloqueas?', 'Who do you block?'],
  'hand.mine': ['Tu mano', 'Your hand'], 'hand.count': ['Tu mano ({n})', 'Your hand ({n})'],
  'hand.byNum': ['Número', 'Number'], 'hand.byColor': ['Color', 'Colour'], 'hand.sort': ['Ordenar:', 'Sort:'],
  'hand.selectHint': ['Toca una carta para elegirla.', 'Tap a card to pick it.'],
  'hand.selected': ['Elegida: {card}. Descártala, o tócale un grupo de la mesa para añadirla.', 'Picked: {card}. Discard it, or tap a group on the table to add it.'],
  'hand.selectedNotLaid': ['Elegida: {card}. Descártala para terminar tu turno.', 'Picked: {card}. Discard it to end your turn.'],
  'g.drawPile': ['Robar', 'Draw'], 'g.discardPile': ['Descarte', 'Discard'],
  'act.lay': ['Bajar etapa', 'Lay down'], 'act.discard': ['Descartar', 'Discard'],
  'act.block': ['Bloquear', 'Block'],
  'act.cantTakeSkip': ['No se puede robar un Bloqueo del descarte.', "You can't take a Block from the discard pile."],
  'table.title': ['Mesa', 'Table'], 'table.empty': ['Nadie ha bajado su etapa todavía.', 'Nobody has laid down their stage yet.'],
  'table.tapHint': ['Toca un grupo para añadir tu carta', 'Tap a group to add your card'],
  'seat.turn': ['SU TURNO', 'THEIR TURN'], 'seat.card': ['{n} carta', '{n} card'], 'seat.cards': ['{n} cartas', '{n} cards'],
  'seat.laid': ['Bajó', 'Down'], 'seat.blocked': ['Bloqueado', 'Blocked'],
  'mine.goal': ['Tu etapa', 'Your stage'], 'mine.laid': ['✓ Ya la bajaste', '✓ Laid down'],
  'mine.finished': ['¡Completaste toda la lista!', 'You finished the whole list!'],
  // lay-down window
  'lay.title': ['Bajar tu etapa', 'Lay down your stage'],
  'lay.help': ['Toca un grupo y luego las cartas que van en él. Toca una carta del grupo para devolverla.', 'Tap a group, then the cards that go in it. Tap a card in a group to take it back.'],
  'lay.auto': ['🪄 Ayúdame', '🪄 Help me'], 'lay.clear': ['Vaciar', 'Clear'], 'lay.confirm': ['Bajar', 'Lay down'],
  'lay.noWay': ['Con estas cartas aún no puedes completar esta etapa.', "You can't complete this stage with these cards yet."],
  'lay.need': ['Faltan {n}', '{n} to go'],
  'why.empty': ['Vacío', 'Empty'], 'why.short': ['Faltan cartas', 'Not enough cards'],
  'why.allWild': ['Necesita al menos una carta normal', 'Needs at least one normal card'],
  'why.sameNumber': ['Deben ser del mismo número', 'They must be the same number'],
  'why.sameColor': ['Deben ser del mismo color', 'They must be one colour'],
  'why.repeat': ['Una escalera no repite números', "A run can't repeat a number"],
  'why.gap': ['Los números no siguen en orden', "The numbers aren't in a row"],
  'why.skip': ['El Bloqueo no va en grupos', "A Block can't go in a group"],
  'why.ok': ['¡Listo!', 'Ready!'],
  // block target
  'blk.title': ['¿A quién bloqueas?', 'Who do you block?'],
  'blk.sub': ['Perderá su próximo turno.', 'They lose their next turn.'],
  'blk.already': ['ya bloqueado', 'already blocked'],
  // round end
  'rd.title': ['Fin de la ronda {n}', 'End of round {n}'],
  'rd.out': ['{name} se quedó sin cartas', '{name} ran out of cards'],
  'rd.passed': ['✓ Pasa a la etapa {n}', '✓ Moves to stage {n}'],
  'rd.passedLast': ['✓ ¡Completó la lista!', '✓ Finished the list!'],
  'rd.stays': ['✗ Repite la etapa {n}', '✗ Stays on stage {n}'],
  'rd.points': ['+{n} pts', '+{n} pts'], 'rd.total': ['Total {n}', 'Total {n}'],
  'rd.next': ['Siguiente ronda', 'Next round'], 'rd.wait': ['Esperando a que {name} reparta…', 'Waiting for {name} to deal…'],
  'rd.auto': ['Siguiente ronda en {s} s', 'Next round in {s} s']
});

// ---- The log ----
addStrings({
  'log.start': ['¡Partida iniciada con la lista {list}! {name} va primero.', 'Game started with the {list} list! {name} goes first.'],
  'log.round': ['Ronda {n}. {name} empieza.', 'Round {n}. {name} starts.'],
  'log.drawDeck': ['{name} robó del mazo.', '{name} drew from the deck.'],
  'log.takeDiscard': ['{name} tomó {card} del descarte.', '{name} took {card} from the discard pile.'],
  'log.discard': ['{name} descartó {card}.', '{name} discarded {card}.'],
  'log.block': ['{name} bloqueó a {target}.', '{name} blocked {target}.'],
  'log.blocked': ['{name} pierde su turno (bloqueado).', '{name} loses their turn (blocked).'],
  'log.lay': ['🎉 {name} bajó su etapa {n}: {goal}.', '🎉 {name} laid down stage {n}: {goal}.'],
  'log.hit': ['{name} añadió {card} a la mesa.', '{name} added {card} to the table.'],
  'log.out': ['🏁 {name} se quedó sin cartas. ¡Fin de la ronda!', '🏁 {name} ran out of cards. End of the round!'],
  'log.reshuffle': ['El mazo se acabó: se barajó el descarte.', 'The deck ran out: the discard pile was shuffled.'],
  'log.reconnect': ['{name} se reconectó.', '{name} reconnected.'],
  'log.dc': ['{name} se desconectó.', '{name} disconnected.'],
  'log.skipDc': ['Se saltó el turno de {name} (desconectado).', "{name}'s turn was skipped (disconnected)."],
  'log.left': ['{name} salió de la partida.', '{name} left the game.'],
  'log.lastPlayer': ['¡{name} gana por ser el último jugador!', '{name} wins as the last player left!'],
  'log.voteEnd': ['Partida terminada por acuerdo. ¡{name} gana!', 'Game ended by agreement. {name} wins!'],
  'log.vote': ['{name} propone terminar ({n}/{t}).', '{name} wants to end the game ({n}/{t}).'],
  'log.unvote': ['{name} retiró su voto para terminar.', '{name} withdrew their vote to end.'],
  'log.timeout': ['⏰ {name} se quedó sin tiempo.', '⏰ {name} ran out of time.'],
  'log.win': ['🏆 ¡{name} completó la lista y gana!', '🏆 {name} finished the list and wins!']
});

// ---- Fixed text in index.html (its Spanish is written in the page) ----
addEnglish({
  'land.tagline':  'Climb ten stages. Make sets, runs and colours.',
  'land.how1':     'Each round you have a <strong>stage</strong> to complete with your cards: for example <em>three of a kind and a pair</em>, or <em>a run of 5</em>.',
  'land.how2':     'On your turn <strong>draw one card</strong> (from the deck or the discard pile) and <strong>discard one</strong>. Once you complete your stage, lay it down and add your other cards to the groups on the table.',
  'land.how3':     'The first to run out of cards ends the round. Whoever laid their stage down moves on to the next one. Whoever finishes the list first wins.',
  'land.howTitle': 'How to play', 'land.allRules': 'See all the rules →', 'land.howLink': 'How to play',
  'land.emoji': 'Pick an emoji', 'land.name': 'Your name', 'land.create': 'Create room', 'land.joinCode': 'Join with a code',
  'land.codePh': 'Room code (e.g. XK7M2P)', 'land.join': 'Join', 'land.players': '2 to 6 players · No account needed',
  'land.bots': 'Play against bots',
  'lob.title': 'Waiting room', 'lob.code': 'Code:', 'lob.waitHost': 'Waiting for the host…', 'lob.leave': 'Leave room',
  'lob.share': 'Share the code with friends so they can join',
  'g.copyCode': 'Copy code', 'g.rules': 'Rules', 'g.chat': 'Chat',
  'w.again': 'Play again', 'w.other': 'Join another room', 'w.home': 'Back to start', 'chat.ph': 'Message…',
  'mp.title': 'Background music?', 'mp.desc': 'Adds some atmosphere to the game', 'mp.yes': 'Yes, with music', 'mp.no': 'No music',
  'rules.title': '📖 Etapa10 rules',
  'rules.goalT': 'Goal', 'rules.goal': 'Complete every stage on the list before anyone else. You work on one stage at a time, and each round you try to complete it.',
  'rules.turnT': 'Your turn', 'rules.turn': '1. <strong>Draw</strong> the top card of the deck or of the discard pile (never a Block). 2. If you have your stage, <strong>lay it down</strong>. 3. If you already laid it down, <strong>add cards</strong> to any group on the table, yours or someone else\'s. 4. <strong>Discard</strong> one card to finish.',
  'rules.groupsT': 'The groups', 'rules.groups': '<strong>Of a kind</strong>: the same number (pair, three, four…). <strong>Run</strong>: numbers in a row, any colours (3‑4‑5‑6). <strong>One colour</strong>: cards of the same colour, any numbers. <strong>Colour run</strong>: numbers in a row, all one colour. A group may have more cards than it asks for.',
  'rules.wildT': 'Wild', 'rules.wild': 'Stands in for any number or colour. Every group needs at least one normal card.',
  'rules.skipT': 'Block', 'rules.skip': 'Discard it to choose a player who loses their next turn. It never goes in a group and can\'t be taken from the discard pile. If it is the first card turned up on the discard pile when the cards are dealt, it has no effect: nobody loses a turn.',
  'rules.endT': 'End of the round', 'rules.end': 'When someone runs out of cards the round ends. Whoever laid their stage down moves to the next one; the rest repeat theirs. The cards left in your hand count against you: 5 points (1–9), 10 (10–12), 15 (Block), 25 (Wild).',
  'rules.winT': 'Who wins', 'rules.win': 'The first to complete the last stage on the list. If several finish in the same round, the one with fewest points wins.',
  'rules.listsT': 'The lists', 'rules.lists': 'The host picks the list in the room: <strong>Short</strong> (5 stages), <strong>Classic</strong> (10) or <strong>Hard</strong> (10, longer).',
  'rules.ok': 'Got it'
});
