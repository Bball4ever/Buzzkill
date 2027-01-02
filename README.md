# Buzzkill

A 3D browser board game about trapping the other player's queen bee. Plays by Hive rules, with the Mosquito, Ladybug and Pillbug included.

- **Play a Bot:** six opponents, from Doug the Slug (Easiest) to Queen Mildred (Hardest).
- **Play a Friend:** send a link once, then challenge them from your list. No accounts.
- **Same Screen:** two players, one device.

Everything you see and hear is made in code. Works with a mouse, a touch screen or a keyboard.

## Play

Once GitHub Pages is on (below), the game lives at https://bball4ever.github.io/Buzzkill/

1. Tap a bug in your hand or on the table. The spaces it can go to light up.
2. Tap a lit space. On a touch screen, press **Confirm**.
3. Surround the other queen on all 6 sides to win. Your own queen must be down by your 4th turn.

Pink spaces are where a Pillbug can throw a bug.

New to it? The main menu has **How to Play**, with every bug's moves in pictures, and a **Tutorial** you play through.

Tap any bug for a one-line reminder of how it moves, or why it can't. An orange dot and circle show where the last bug came from and where it went. Against a bot, **Menu > Take back my move** undoes a mistake.

**View:** drag to turn it, pinch or scroll to zoom, two fingers or right drag to move it. Lost? Press **Re-center**.

**Keyboard:** Tab reaches your bugs and the buttons, arrow keys move between spaces, Enter picks, Escape cancels.

## Replays

During a game, **Menu > Look back** steps through the moves so far. When a game ends, press **Watch replay**. Finished games are kept under **Game Library** on the main menu, up to 200 of them. They live in your browser, so clearing it removes them.

## Daily games

Play over days: make a move, then text your friend the link it gives you. They open it, move, and send one back. Games are kept in each browser, so clearing your browser removes them. Opening the newest link brings a game back.

## Play a friend online

After the first game you are in each other's friends list. From then on, press **Play a Friend** and pick them; you both need to have the game open.

The first time:

1. Press **Play a Friend**, choose a name and the extra bugs, then **Make a link**.
2. Send the link, and keep the page open until your friend joins.
3. If someone refreshes or loses signal, the game picks up where it was. After 3 minutes away, the other player can claim the win.

**Known limit:** the two browsers talk straight to each other. PeerJS's free public server only introduces them. Some work, school and mobile networks block that kind of connection. If it won't connect, try another network, such as a phone hotspot.

## Turn on the website

In the repository on GitHub: **Settings > Pages > Source > GitHub Actions**. Every merge to `main` then publishes the game.

## Run it

```bash
npm ci
npm run dev
```

## Check it

- `npm run test:rules`: the rules tests
- `npm test`: all unit tests
- `npm run build && npm run test:smoke`: browser tests against the built site
- `npm run test:slow`: the long rules checks and bot matches

## How it's laid out

- `src/rules/`: what is legal. Nothing else decides that.
- `src/game/match.js`: one game: whose turn, the history, the result.
- `src/bots/`, `src/players/`, `src/net/`: who makes the moves: bots, people, friends online.
- `src/view/` and `src/ui/`: the 3D table, and everything around it.
- `src/config.js`: every number you might want to tune.
- `PLAN.md`: the steps and decisions behind it all.
