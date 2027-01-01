# Buzzkill: working rules

PLAN.md holds the steps and every decision. Work the first step not marked done.

- `src/rules/reference.js` is the answer key. Never edit it, never loosen a rules test.
- `src/rules/` imports nothing from other folders. Only `src/game/match.js` applies moves.
- UI, bot and network code never decide legality; they ask the rules module.
- Tunable numbers live in `src/config.js`.
- No outside art, sound, fonts, accounts, paid services or keys. Don't use the Hive name in the game.
- Fast checks: `npm run build`, `npm run lint`, `npm run test:rules`, plus specs for files touched. CI runs the rest.
- Never merge PRs.

## Reviewer checklist
1. Is every legality question answered by the rules module, never by UI, bot, or network code?
2. Can anything from the other player's browser crash the game, skip a turn, or show up as HTML?
3. Does a new game or rematch clear everything: selection, highlights, bot thinking, chat, disconnect countdowns?
4. Does it work with touch only, on a 390 x 844 screen?
5. Did any rules test get loosened? If so, reject.
