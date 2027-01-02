# Buzzkill: PLAN.md

A 3D browser version of the board game Hive. Surround the other player's queen bee before they surround yours. Play against bots with personalities, or send a friend a link and play from two different places.

**Status:** kickoff is finished. Every decision is below. If something is still unclear, use the "If unsure" rule for that step, or the simplest option that fits, and list it in the PR under "Picks made without asking."

---

## Done so far

- Step 1: Vite project, CI, Pages deploy, both rules engines, move text, and `match.js`.
- Step 2: the 3D table, eight bugs, camera, move paths, and Same Screen play by tapping.
- Step 3: menus, setup, trays, messages, Confirm Move, resigning, winner screen, saved settings.
- Step 4: a bot that searches in a worker, takes wins, stops losses, and beats random play.
- Step 5: six bots with their own style, face and trash talk, and a win record for each.
- Step 6: play a friend by link, browser to browser, with every move checked on both sides.
- Step 7: games survive refreshes and dropped lines, plus quick chat, draw offers and rematches.
- Step 8: sounds, the winning moment, Low graphics, keyboard play, a loading bar, and the README.
- Step 9: How to Play, with pictures of every bug's moves, and a hands-on tutorial.
- Step 10: time limits with clocks, and chat that stays open.
- Step 11: daily games, sent back and forth as links.
- Step 12: a friends list, so only the first game with someone needs a link.
- Step 13: help while playing: tips, why a bug is stuck, the last move, and taking a move back against bots.
- Step 14: replays, and a library of finished games.

## 1. Decisions already made

| Topic | Decision |
|---|---|
| Name | Buzzkill (working title). Don't use the Hive name, logo, or copied tile art inside the game. The README may say "plays by Hive rules." |
| Where it runs | A website on GitHub Pages. Must work on a Chromebook and an Android phone |
| Tech | Plain JavaScript modules, Vite, Babylon.js (import only the parts used), Vitest, Playwright, PeerJS |
| Online play | Invite link, direct browser to browser. No accounts, no server of our own, no paid services |
| Bugs | 5 base bugs, plus Mosquito, Ladybug and Pillbug as separate on/off switches. All three on by default |
| Look | Chunky 3D hex tiles on a wooden table, with a camera you can turn. Stacked bugs are visibly stacked |
| Art | Everything built in code. No outside models, image packs, or sound files |
| Extras in | Bot personalities, quick chat (preset only), rematch |
| Extras out | Move suggestions, replay, undo button, accounts, rankings, typed chat, spectators |
| Added later, at the user's request | Tutorial (step 9), time limits (step 10), daily games (step 11), a friends list (step 12) |
| Also in | A "Same Screen" two-player mode, because step 2 needs it for testing and it costs nothing to keep |

Showing where a picked-up bug can legally go is **in**. That is basic controls, not a hint. Suggesting a good move is **out**.

## 2. How autopilot should run

- **Stop when:** step 8 is done. Don't invent new steps.
- **Off-limits:** other repos, paid services, merging PRs, anything asking for a key or password.
- **Fast checks per step:** `npm run build`, `npm run lint`, `npm run test:rules`, and only the specs for files touched in that step.
- **CI on every PR:** build, lint, all unit tests, Playwright smoke tests. The slow checks (perft depth 5 for all 8 bug sets, and the bot matches) go in a separate job that runs only when `src/rules/` or `src/bots/` changes.
- **Save usage:**
  - Use the tested rules code in Section 8. Don't research Hive rules or rewrite it from memory.
  - One reviewer per plan. Add a second reviewer on the code only for steps 1, 4 and 6.
  - Take screenshots only in steps that change how something looks: at most 3 per step, one of them phone sized.
  - Don't run the full test suite in the session. CI does that.
- **Reviewer checklist, on top of the skill's own:**
  1. Is every legality question answered by the rules module, never by UI, bot, or network code?
  2. Can anything from the other player's browser crash the game, skip a turn, or show up as HTML?
  3. Does a new game or rematch clear everything: selection, highlights, bot thinking, chat, disconnect countdowns?
  4. Does it work with touch only, on a 390 x 844 screen?
  5. Did any rules test get loosened? If so, reject.

## 3. The rules

The code in Section 8 is the authority. This is the plain version for reading and for tests.

**Setup.** Each side has 1 Queen, 2 Beetles, 2 Spiders, 3 Grasshoppers and 3 Ants, plus 1 each of Mosquito, Ladybug and Pillbug when switched on. White goes first.

**Placing**
- White's first bug goes anywhere. Black's first bug touches it.
- After that, a new bug must touch your own color and can't touch the enemy color. For a stack, only the top bug's color counts.
- The queen can't be your first bug, and must be placed by your 4th turn.
- You can't move anything until your queen is placed.

**Moving**
- **One group:** the bugs must stay in one connected group, even while a bug is in the air.
- **Gates:** a bug can't squeeze through a gap that is too narrow. This also applies on upper levels, between tall stacks. Grasshoppers ignore gates.
- **Covered:** a bug with something on top of it can't do anything.

| Bug | Movement |
|---|---|
| Queen | 1 space |
| Beetle | 1 space, and can climb on top of other bugs |
| Spider | Exactly 3 spaces, no backtracking |
| Grasshopper | Jumps in a straight line over 1 or more bugs to the first empty space |
| Ant | Any distance around the outside |
| Ladybug | Exactly 3: two on top of the group, then down to an empty space |
| Mosquito | Moves like any bug it touches. On top of the group it is only a beetle. Touching only another mosquito, it can't move |
| Pillbug | 1 space, **or** throws a neighbor over itself to another empty space beside it |

**Pillbug throw limits.** It can throw friend or enemy. It can't throw a bug that is in a stack, that holds the group together, or that moved on the turn just before. Gates between tall stacks block throws. A mosquito touching a pillbug can throw too.

**Frozen.** Whatever bug moved last turn, including one that got thrown, can't move, be thrown, or throw this turn. In practice this only matters when a pillbug power is around.

**Ending**
- A queen with all 6 sides filled loses, no matter whose bugs surround her. Both at once is a draw.
- If you have no legal move, you pass automatically, with a message saying so.
- The same position 3 times (same player to move, same frozen bug) is a draw.
- Players can resign. Online players can offer a draw.

## 4. How the code is laid out

```
src/
  rules/     reference.js (Section 8, unchanged), engine.js (fast version), notation.js
  game/      match.js: one game, its turn order, result and move list
  players/   local.js, bot.js, remote.js: all share the same interface
  bots/      search.js, evaluate.js, personalities.js, worker.js
  net/       connection.js (wraps PeerJS), protocol.js (message checks)
  view/      scene, tiles, bug models, camera, animation, input
  ui/        menus, trays, messages, quick chat
  config.js  every tunable number
```

**The rule that keeps this sane:** `match.js` is the only thing that applies moves. A local player, a bot and a friend online are all just "something that hands match.js a move." It checks each one against the rules before applying it. `rules/` never imports from any other folder.

---

## 5. The steps

### Step 1: Project, CI and the rules engine (done)
**This step adds** a tested rules engine and a live, mostly empty web page.

- Set up Vite, lint, tests, CI on PRs, and GitHub Pages deploy from `main`. Set the Vite base path to the repo name.
- Copy Section 8 into `rules/reference.js` exactly. It is the answer key.
- Write `rules/engine.js` as the fast version for bots: number-based cells in place of text keys, make and unmake moves, and a running position hash that covers the board, the player to move and the frozen bug.
- Add repetition draws, resigning, and a text form for moves so a full game can be saved as a short string.

**Done when**
- Both engines match the table in Section 6 through depth 4 in the normal run, and depth 5 in the slow job.
- Both engines give identical legal moves on every turn of 200 seeded random games with all bugs on, stopping each at 200 turns.
- There is a hand-made position test for each: gate on the ground, gate between stacks, pinned bug, every bug's movement, every pillbug limit, frozen pillbug, mosquito beside only a mosquito, forced pass, both queens surrounded, 3-time repetition.
- The fast engine averages at least 5 times faster than the reference on the same positions.

**If unsure:** the reference wins every disagreement. If the 5x speed goal isn't reached after one honest optimization pass, record the real number and move on.

### Step 2: The 3D table (done)
**This step adds** a board you can see and play on, two people sharing one screen.

- Wooden table, soft shadows, warm light. Rounded hex tiles in cream (White) and charcoal (Black), so sides are clear without relying on color.
- A simple raised 3D bug on each tile, built from basic shapes. Each type has its own color **and** its own silhouette, readable from straight above.
- Colors: Queen gold, Beetle purple, Spider brown, Grasshopper green, Ant blue, Mosquito gray, Ladybug red, Pillbug teal.
- Tap a bug to lift it slightly and show its legal spaces. Tap a space to move. Tap elsewhere to cancel.
- Throws: tapping any bug your pillbug can throw, including an enemy, shows throw spaces in a different color and shape from normal moves.
- Tapping a stack shows a small list of what is in it, top to bottom.
- Camera: drag to turn, pinch or wheel to zoom, two fingers or right-drag to pan, a button to re-center. It can't go under the table. It eases outward when the group grows off screen, but never fights the player's own dragging.
- Bugs move along their real path: ants run around, grasshoppers hop, beetles climb. Any move takes 0.8 seconds at most.

**Done when** a scripted full game can be played by tapping, on desktop and phone sizes, and every highlighted space matches the rules engine exactly.

**If unsure:** readable beats pretty.

### Step 3: Menus and game flow (done)
**This step adds** a complete game from main menu to winner.

- Main menu: Play a Bot, Play a Friend, Same Screen, Settings. Hide Play a Friend until step 6.
- Game setup: three expansion switches, and who plays White (random by default).
- Trays showing the bugs each side has left, with counts. Tap one, then tap a space.
- Always visible: whose turn it is, turn number, and how many sides of each queen are filled (such as 4/6).
- Clear messages for "you must place your queen now" and "no legal move, turn passed."
- **Confirm Move** setting: on by default for touch, off for mouse. The bug sits in place see-through until you press Confirm. There is no undo, so a fat-finger tap shouldn't lose a game.
- Winner screen leaves the board visible and highlights the surrounded queen.
- Settings saved in the browser: sound, confirm move, reduced motion, graphics quality.

**Done when** a game can be started, finished and restarted 3 times in a row with nothing left over from the previous one.

### Step 4: The bot brain (done)
**This step adds** one solid bot opponent.

- Runs in a web worker so the 3D view never freezes. Canceling a game stops it immediately.
- Alpha-beta search that goes deeper until its time runs out, remembers positions by hash, and tries promising moves first (winning, filling a queen side, pinning).
- Scores a position from these parts, with every weight in `config.js`:
  - sides filled around each queen (rises steeply, by far the biggest part)
  - how many bugs each side can still move
  - important bugs pinned or covered, ants and beetles above all
  - a beetle sitting on a queen
  - pillbug beside your own queen
  - bugs still in hand
- Must take a win available this turn, and must stop a loss next turn if any move can.
- Small built-in opening list so games don't all start the same way.

**Done when**
- It solves 10 hand-made "win this turn" and 10 "stop the loss" positions.
- It wins at least 19 of 20 seeded games against a random-move bot. A game reaching 300 turns counts as not won.
- It never returns an illegal move in those games.
- It answers within its time limit plus 0.3 seconds.

**If unsure:** tests use a fixed number of positions searched, not a clock, so results don't change with a slow CI machine.

### Step 5: Bot personalities (done)
**This step adds** six bots that actually play differently.

| Bot | Level | Style | Think time |
|---|---|---|---|
| Doug the Slug | Easiest | Looks 1 move ahead, often picks a merely okay move | 0.3s |
| Auntie Ant | Easy | Gets ants out early and swarms | 0.6s |
| Sir Hopsalot | Medium | Loves grasshoppers and jumping into tight spots | 1s |
| Beetle Bailiff | Medium | Marches a beetle onto your queen and sits there | 1.5s |
| The Warden | Hard | Pins everything you own, then takes his time | 2s |
| Queen Mildred | Hardest | Balanced, no mistakes on purpose, full search | 4s |

- Style comes from different scoring weights and openings. Level comes from think time and how often it picks a lesser move. Nobody cheats.
- Every bot, even Doug, takes a win sitting right in front of it.
- Each has a small portrait built in code, a one-line intro, and 4 short lines each for: good move, being in trouble, winning, losing. Playful trash talk, clean language. At most one line every 3 turns.
- The menu shows a win/loss record per bot, saved in the browser.

**Done when**
- In 20-game matches with colors split evenly, Mildred scores at least 14 against Sir Hopsalot, and Sir Hopsalot scores at least 14 against Doug. A draw or 300-turn game is worth half a point.
- A test measures each style. For example, Auntie Ant places her ants earlier on average than the others, and Beetle Bailiff gets on top of the enemy queen more often.

**If unsure:** if a match misses its number, strengthen the better bot. Don't sabotage the weaker one.

### Step 6: Play a friend online (done)
**This step adds** real games between two people in different places.

**Flow:** Play a Friend, then pick the bugs and color, then get a link with Copy and Share buttons. The friend opens it, types a name, and the game starts. The game code is long and random, and sits after the `#` in the link.

**How it works**
- PeerJS with its free cloud server, which only introduces the two browsers. The game itself goes directly between them.
- Everything PeerJS touches stays inside `net/connection.js`, so it can be swapped later without changing the game.
- Both browsers run the full rules. Each move sends its number, the move, and a hash of the board after it. The receiver checks legality first, then compares hashes.
- If the hashes differ, the browsers compare move lists and rebuild from the longest matching legal part. If that fails, say so and end the game with no winner.
- Message types: `hello` (game version, name), `setup`, `move`, `resign`, `drawOffer`, `drawAnswer`, `chat`, `rematch`, `sync`, `ping`. Anything unknown, too big (over 32 KB), out of turn, or badly formed is ignored and counted. Close the connection after 20.
- Different game versions: tell both players to refresh.
- Names are 16 characters at most and always shown as plain text, never HTML.
- A third person opening the link gets "this game is full."

**Clear messages for:** waiting for friend, connecting, link expired, can't reach the matchmaking server, and the two networks refuse to connect directly.

**Done when**
- Two separate Playwright browsers play a full game through a local PeerJS server. CI never touches the public one.
- Tests cover an illegal move, an out-of-turn move, a junk message, a version mismatch, and a third person.

**Known limit, don't try to hide it:** with no paid relay, a small number of network pairs can't connect directly. Show a message suggesting a different network or a phone hotspot. Leave a `config.js` slot for relay servers, empty by default.

### Step 7: Reconnect, quick chat and rematch (done)
**This step adds** the things that make online play not annoying.

- **Reconnect:** both sides save the current game in the browser after every move. A dropped connection or refresh puts you back in the same game, with the same color. Show "friend disconnected, waiting" and retry with growing gaps. After 3 minutes, the player still there can claim the win or keep waiting.
- A host who refreshes may find their old game code still held by the server for a short time. Keep retrying it. Don't make a new code, because the friend's link would stop working.
- **Quick chat:** 8 preset buttons only: "Good luck!", "Nice move", "Ouch", "Hmm...", "Buzz off", "Oops", "Good game", "One more?" Plus 6 bug emotes drawn in code. Limit of 1 every 2 seconds. A mute button.
- **Rematch:** both must agree, colors swap, same bugs, running score such as 2 to 1.
- **Draw offers** and **resign**, both with a confirmation.
- A soft sound and a changed tab title when it becomes your turn.

**Done when** tests refresh each side mid-game, cut the connection for 10 seconds, and play 2 rematches, with both boards identical after each.

### Step 8: Polish and full check (done)
**This step adds** the finish, and proves the whole thing holds up.

- Sounds made in code: tile clack, climb, hop, throw, your turn, win, lose. Nothing plays before the first tap.
- Winning moment: the last bug lands, the camera swings to the trapped queen, brief confetti. Skippable. Reduced motion turns it off.
- Graphics setting: Low turns off shadows and lowers resolution. If the game runs under 30 frames a second for 5 seconds, switch to Low by itself, once, and say so.
- Keyboard play: arrow keys to pick spaces, Enter to confirm, Escape to cancel.
- Loading: under 5 MB total, with a progress bar.
- README: what it is, how to play online, how to run it, and the known connection limit.
- Final pass: play every mode from start to finish, fix what breaks, and list anything left.

**Done when** CI is green, no errors appear in the console in any mode, and the "what to try" list is written.

### Step 9: How to Play and the tutorial (done)
**This step adds** a way to learn the game from inside it.

- How to Play on the main menu, and in the Menu during a game: the rules, and how all 8 bugs move, extra bugs included.
- The pictures ask the rules module where each bug can go, so they can't be wrong.
- Tutorial on the main menu: 13 short lessons on the real table, ending with a win. A wrong answer can be tried again, and any lesson can be skipped.
- Words, positions and lessons all live in `src/ui/lessons.js`.

### Step 10: Time limits and open chat (done)
**This step adds** clocks for every kind of game, and a chat you don't have to open.

- Time limit in every setup screen: No limit, 5 min (+5 seconds a move), 10 min (+10), 20 min (+10). Running out loses.
- Clocks wait until each side has made its first move, and stand still while two friends are disconnected.
- Each browser keeps its own player's time and reports it. The other side believes it only up to a little more than it measured itself.
- Chat sits above your bugs the whole game, with what was said, the phrases and faces, and Mute.

### Step 11: Daily games (done)
**This step adds** games played over days, with no server and no accounts.

- The whole game is in the link. Each move is its number in the rules module's sorted list of legal moves, so links stay short and can't hold an illegal move. A change to the rules or the links means raising `DAILY.format`.
- 1, 3 or 7 days for each move, or no limit. When your friend is late you may claim the win. Times come from the two devices, so this relies on trust.
- A link is checked against your own copy: it may only add your friend's moves, never change yours.
- Games are kept in the browser. The list on the main menu shows the ones waiting for you first.

### Step 12: Friends list (done)
**This step adds** live games without a link, after the first one. Daily games keep using links.

- When two people play by link, their browsers swap a random room code and a public key, and remember each other.
- Later, either one picks the other from Play a Friend. Both need the game open. The other side gets Play or Not now.
- A call starts with both sides signing random characters, so nobody can pose as a friend. Anyone not in the list is turned away unheard.
- No usernames, accounts or passwords. With an empty list nothing outside is contacted.

### Step 13: Help while playing (done)
**This step adds** small helpers for newer players.

- Tapping a bug shows one line on how it moves. Settings can turn these tips off.
- Tapping one of your bugs that can't move says why. This stays on. The reason comes from `src/rules/stuck.js`.
- The last move is marked in orange: a dot where it came from and a circle on the bug. Round, so it doesn't look like a space you can move to.
- Against bots, the menu has Take back my move, on your turn, as often as you like. Not in games with people.

### Step 14: Replays and the game library (done)
**This step adds** looking back over a game, move by move.

- One replay bar: first, back, play or pause, next, last. Arrow keys work too. It says who did what.
- During a game: Menu, then Look back. The game and its clock go on, and a move by the other side brings you back to it.
- After a game: Watch replay on the winner screen.
- Finished games of every kind are kept in this browser, the latest 200, in Game Library on the main menu. A game you leave early is not kept, except with a friend, where leaving loses it.

---

## 6. Answer key for the rules

The number of possible games after each number of turns. If one number is off, a rule is wrong.

| Bugs | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Base | 4 | 96 | 1,440 | 21,600 | 516,240 |
| Base + M | 5 | 150 | 2,610 | 45,414 | 1,252,800 |
| Base + L | 5 | 150 | 2,610 | 45,414 | 1,252,800 |
| Base + P | 5 | 150 | 2,610 | 45,414 | 1,255,932 |
| Base + ML | 6 | 216 | 4,320 | 86,400 | 2,725,920 |
| Base + MP | 6 | 216 | 4,320 | 86,400 | 2,730,888 |
| Base + LP | 6 | 216 | 4,320 | 86,400 | 2,730,240 |
| Base + MLP | 7 | 294 | 6,678 | 151,686 | 5,427,108 |

M is Mosquito, L is Ladybug, P is Pillbug. Depth 6 is 12,219,480 for Base and 192,353,904 for Base + MLP. Source: the Mzinga project wiki, https://github.com/jonthysell/Mzinga/wiki/Perft

Section 8 was run against this whole table, plus both depth 6 numbers, and matched every one. These counts only cover early turns, so they barely touch pillbug throws and stacks. The hand-made positions in step 1 cover those.

## 7. Ideas for later (don't build these)

Tutorial, replay viewer, undo against bots, saved games you come back to, turn timers, tile skins, a daily puzzle.

## 8. Tested rules code

Copy into `src/rules/reference.js` unchanged. It is written to be correct and readable, not fast.

```js
// Pieces: Q queen, B beetle, S spider, G grasshopper, A ant, M mosquito, L ladybug, P pillbug
export const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]]; // axial, in ring order
const key = (q, r) => q + ',' + r;
const parse = k => k.split(',').map(Number);
const near = k => { const [q, r] = parse(k); return DIRS.map(d => key(q + d[0], r + d[1])); };

export function newGame(expansions = '') { // e.g. 'MLP'
  const hand = () => { const h = { Q: 1, B: 2, S: 2, G: 3, A: 3 }; for (const x of expansions) h[x] = 1; return h; };
  // board: Map of cell -> stack, bottom first. Each piece is { id:'wA1', c:'w', t:'A' }
  return { board: new Map(), hands: { w: hand(), b: hand() }, ply: 0, last: null, log: [] };
}
export const toMove = s => (s.ply % 2 ? 'b' : 'w');
const H = (s, k) => s.board.get(k)?.length || 0;
const top = (s, k) => s.board.get(k)?.at(-1);

// Can a piece already lifted off `a` step to neighbor `b`? Handles gates at every height, and contact.
function canStep(s, a, b) {
  const n = near(a), i = n.indexOf(b), h1 = H(s, n[(i + 1) % 6]), h2 = H(s, n[(i + 5) % 6]);
  const level = Math.max(H(s, a), H(s, b));
  if (Math.min(h1, h2) > level) return false;          // gate too narrow
  return level > 0 || h1 > 0 || h2 > 0;                // must keep touching the hive
}
// Cells whose single piece holds the hive together (these cannot be lifted).
function pinned(s) {
  const out = new Set(), cells = [...s.board.keys()];
  for (const k of cells) {
    if (H(s, k) > 1 || cells.length < 3) continue;
    const start = cells[0] === k ? cells[1] : cells[0], seen = new Set([k, start]), q = [start];
    while (q.length) for (const n of near(q.pop())) if (s.board.has(n) && !seen.has(n)) { seen.add(n); q.push(n); }
    if (seen.size !== cells.length) out.add(k);
  }
  return out;
}
const walk = { // each takes the state with the moving piece lifted off `a`
  Q: (s, a) => near(a).filter(b => !H(s, b) && canStep(s, a, b)),
  B: (s, a) => near(a).filter(b => canStep(s, a, b)),
  A: (s, a) => { const seen = new Set([a]), q = [a]; while (q.length) for (const n of walk.Q(s, q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } seen.delete(a); return [...seen]; },
  S: (s, a) => { const out = new Set(); const go = (k, path) => { if (path.length === 4) return void out.add(k); for (const n of walk.Q(s, k)) if (!path.includes(n)) go(n, [...path, n]); }; go(a, [a]); return [...out]; },
  G: (s, a) => { const [q, r] = parse(a), out = []; for (const [dq, dr] of DIRS) { let i = 1; while (H(s, key(q + dq * i, r + dr * i))) i++; if (i > 1) out.push(key(q + dq * i, r + dr * i)); } return out; },
  L: (s, a) => { const out = new Set(), up = k => near(k).filter(n => H(s, n) && canStep(s, k, n)); for (const x of up(a)) for (const y of up(x)) for (const z of near(y)) if (!H(s, z) && z !== a && canStep(s, y, z)) out.add(z); return [...out]; },
};
walk.P = walk.Q;

export function queenSurrounded(s, c) {
  for (const [k, st] of s.board) if (st.some(p => p.t === 'Q' && p.c === c)) return near(k).every(n => H(s, n));
  return false;
}
export function result(s) { // null while playing, else 'w', 'b' or 'draw'
  const w = queenSurrounded(s, 'w'), b = queenSurrounded(s, 'b');
  return w && b ? 'draw' : w ? 'b' : b ? 'w' : null;
}
export function legalMoves(s) { // [{ id, from|null, to, by? }] or [{ pass:true }]; `by` = cell of the thrower
  if (result(s)) return [];
  const c = toMove(s), hand = s.hands[c], turn = (s.ply >> 1) + 1, moves = [], seen = new Set();
  const add = m => { const k = m.id + '>' + m.to; if (!seen.has(k)) { seen.add(k); moves.push(m); } };
  // --- placing ---
  let spots;
  if (s.ply === 0) spots = ['0,0'];
  else if (s.ply === 1) spots = near('0,0');
  else {
    spots = new Set();
    for (const k of s.board.keys()) if (top(s, k).c === c) for (const n of near(k))
      if (!H(s, n) && near(n).every(x => !H(s, x) || top(s, x).c === c)) spots.add(n);
  }
  const full = { Q: 1, B: 2, S: 2, G: 3, A: 3, M: 1, L: 1, P: 1 };
  for (const t in hand) {
    if (!hand[t] || (t === 'Q' && turn === 1) || (turn === 4 && hand.Q && t !== 'Q')) continue;
    const id = c + t + (full[t] > 1 ? full[t] - hand[t] + 1 : '');
    for (const to of spots) add({ id, from: null, to });
  }
  // --- moving (only once your queen is down) ---
  if (!hand.Q) {
    const pins = pinned(s);
    for (const [k, st] of [...s.board]) {
      const p = st.at(-1);
      if (p.c !== c || p.id === s.last) continue;      // the piece moved last turn is frozen
      const onTop = st.length > 1;
      const copies = p.t !== 'M' ? [p.t] : onTop ? ['B'] : [...new Set(near(k).map(n => top(s, n)?.t).filter(t => t && t !== 'M'))];
      if (!pins.has(k)) {
        st.pop(); if (!st.length) s.board.delete(k);
        const dests = copies.flatMap(t => walk[t](s, k));
        if (st.length) st.push(p); else s.board.set(k, [p]);
        for (const to of dests) add({ id: p.id, from: k, to });
      }
      if (copies.includes('P') && !onTop) for (const a of near(k)) { // throw a neighbor over the pillbug
        if (H(s, a) !== 1 || pins.has(a) || top(s, a).id === s.last) continue;
        const v = s.board.get(a); s.board.delete(a);
        if (canStep(s, a, k)) for (const b of near(k)) if (!H(s, b) && b !== a && canStep(s, k, b)) add({ id: v[0].id, from: a, to: b, by: k });
        s.board.set(a, v);
      }
    }
  }
  return moves.length ? moves : [{ pass: true }];
}
export function play(s, m) { // mutates; undo(s) reverses it
  s.log.push({ m, last: s.last });
  if (!m.pass) {
    let p;
    if (m.from === null) { p = { id: m.id, c: m.id[0], t: m.id[1] }; s.hands[p.c][p.t]--; }
    else { const st = s.board.get(m.from); p = st.pop(); if (!st.length) s.board.delete(m.from); }
    if (s.board.has(m.to)) s.board.get(m.to).push(p); else s.board.set(m.to, [p]);
  }
  s.last = m.pass || m.from === null ? null : m.id;
  s.ply++;
}
export function undo(s) {
  const { m, last } = s.log.pop(); s.ply--; s.last = last;
  if (m.pass) return;
  const st = s.board.get(m.to), p = st.pop(); if (!st.length) s.board.delete(m.to);
  if (m.from === null) s.hands[p.c][p.t]++;
  else if (s.board.has(m.from)) s.board.get(m.from).push(p); else s.board.set(m.from, [p]);
}
export function perft(s, d) {
  if (!d) return 1;
  const ms = legalMoves(s); if (d === 1) return ms.length;
  let n = 0; for (const m of ms) { play(s, m); n += perft(s, d - 1); undo(s); } return n;
}
```
