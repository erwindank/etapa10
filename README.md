# Etapa10

An online card game for 2–6 players, built in the style of UNO Fiesta, UNO Mentiroso and VIRUS!:
plain HTML and JavaScript, rooms in Firebase, Spanish with an English switch, bots, chat,
voice, music and effects.

Each round you try to complete your **stage** (etapa): a combination of groups such as
"two of a kind and a run of 4". Lay it down, add cards to any group on the table, and run out
of cards to end the round. Whoever laid down moves to the next stage. First to finish the list wins.

## The rules in one place

- Deck: 108 cards — numbers 1–12 in four colours (orange, teal, purple, pink), two of each;
  8 wilds (Comodín) and 4 Blocks (Bloqueo).
- Each colour has its own symbol (circle, triangle, square, star), so no colour is told apart by colour alone.
- Groups: *of a kind* (same number), *run* (numbers in a row), *one colour*, *colour run*.
  Every group needs at least one normal card. A group may be longer than asked.
- A Block is discarded to make one player lose their next turn. It never joins a group and
  cannot be taken from the discard pile.
- Points left in hand: 1–9 = 5, 10–12 = 10, Block = 15, wild = 25. Fewest points breaks a tie.
- Lists, chosen by the host in the room: **Corta** (5 stages), **Clásica** (10), **Difícil** (10, longer).
  They are in `LISTS` in `rules.js`. A room stores only which list it plays, not the stages
  themselves, so editing a list changes games already under way — change one only between games.

## Files

| File | What it is |
|---|---|
| `rules.js` | The game rules, with no screen and no Firebase: the deck, group checks, adding to a group, the solver that finds a stage in a hand, scoring, the lists. Also loads in Node for tests. |
| `app.js` | Rooms, turns, every move (each one a Firestore transaction), drawing the screen, the lay-down sheet, the end-of-round window, bots. |
| `extras.js` | Faces, turn timer, settings menu, rules window, awards, badges, invite and QR, the lobby options. Calls `init()` last. |
| `fx.js` | Sounds and animations, replayed from the room's `actions` list. |
| `shared.js` | Chat, notifications, music, Spotify, Last.fm and voice — copied unchanged from UNO Fiesta. |
| `i18n.js` | Spanish and English. The page's own Spanish is in `index.html`; its English is in `addEnglish`. |
| `style.css`, `extras.css`, `look.css` | UNO Fiesta's base styles, unchanged. |
| `etapa.css` | Etapa10's own look, loaded last: colours, cards, table, windows. |
| `sw.js`, `manifest.webmanifest`, icons | Install as an app. |

## Firebase

Uses the same project as the other games (`unomentiroso-b5742`). Rooms live in the shared
`rooms` collection with `game: 'etapa10'`. The rules already allow it, so nothing had to be
deployed.

## Before it goes live

- **Spotify:** add `https://erwindank.github.io/etapa10/` as a Redirect URI in the Spotify app's
  dashboard, or connecting Spotify will fail.
- Hosting is planned on GitHub Pages at that address.

## Not built yet

- A guided first game (UNO Fiesta's tutorial), left out of the first version.
