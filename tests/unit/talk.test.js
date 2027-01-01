import { expect, it } from 'vitest';
import { LINES } from '../../src/bots/lines.js';
import { createTalk } from '../../src/bots/talk.js';
import { BOTS, UI } from '../../src/config.js';
import { think } from '../../src/bots/brain.js';
import { Match } from '../../src/game/match.js';
import { seeded } from '../../src/bots/brain.js';

it('six bots, each with an intro and four different lines for every moment', () => {
  expect(BOTS.length).toBe(6);
  for (const { id } of BOTS) {
    const all = ['good', 'trouble', 'win', 'lose'].flatMap(m => { expect(LINES[id][m].length).toBe(4); return LINES[id][m]; });
    expect(new Set([LINES[id].intro, ...all]).size).toBe(17);
    for (const t of all) expect(t.length).toBeLessThan(70); // fits a phone
  }
});
it('speaks up, but never twice within three turns', () => {
  let said = 0;
  for (let g = 0; g < 12; g++) {
    const m = new Match('MLP'), talk = createTalk('ant', 'b', seeded(g)), turns = [];
    while (!m.result() && m.ply < 120) {
      m.play(think(m, { bot: BOTS[m.turn === 'w' ? 2 : 1], seed: g, nodes: 150 }).move);
      const turn = m.turnNumber;
      if (talk.moved(m)) turns.push(turn);
    }
    for (let i = 1; i < turns.length; i++) expect(turns[i] - turns[i - 1]).toBeGreaterThanOrEqual(UI.talkEvery);
    said += turns.length;
  }
  expect(said).toBeGreaterThan(8);
});
it('the last word fits the result', () => {
  const talk = createTalk('doug', 'w');
  expect(LINES.doug.win).toContain(talk.lastWord({ winner: 'w' }));
  expect(LINES.doug.lose).toContain(talk.lastWord({ winner: 'b' }));
  expect(talk.lastWord({ winner: null })).toBe(null);
});
