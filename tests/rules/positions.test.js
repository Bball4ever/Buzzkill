// Hand-made positions. Expected cells were worked out by hand, and setup() also checks both engines agree.
// Directions from 0,0 in ring order: 1,0  1,-1  0,-1  -1,0  -1,1  0,1
import { describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

const sorted = (...a) => a.sort();
// `mover` at the end of a line: mover, wQ, bQ. The outside of the last two is a ring of 8 cells.
const line = (mover, second = 'wQ', third = 'bQ', more = {}) => setup({ ply: 8, expansions: 'MLP', stacks: { '0,0': [mover], '1,0': [second], '2,0': [third], ...more } });

describe('gates, pins and passing', () => {
  // Five neighbours filled, only 1,0 open, and it is too narrow to slide through.
  const cup = (mid, first) => setup({ ply: 8, stacks: { '0,0': [mid], '1,-1': [first], '0,-1': ['bQ'], '-1,0': ['bA1'], '-1,1': ['bA2'], '0,1': ['bS1'] } });
  it('gate on the ground', () => {
    expect(cup('wQ', 'wS1').dests('wQ')).toEqual([]);
    expect(cup('wA1', 'wQ').dests('wA1')).toEqual([]);
  });
  it('grasshoppers ignore gates', () => {
    expect(cup('wG1', 'wQ').dests('wG1')).toEqual(sorted('2,-2', '0,-2', '-2,0', '-2,2', '0,2'));
  });
  it('gate between stacks blocks a beetle on top', () => {
    const at = tall => setup({ ply: 8, stacks: { '0,0': ['wQ', 'wB1'], '1,0': ['bQ'], '1,-1': ['bS1', 'bB1'], '0,1': tall } });
    const rest = ['1,-1', '0,-1', '-1,0', '-1,1', '0,1'];
    expect(at(['bS2', 'bB2']).dests('wB1')).toEqual(sorted(...rest)); // two high both sides: 1,0 is shut
    expect(at(['bS2']).dests('wB1')).toEqual(sorted('1,0', ...rest)); // one side low: open
  });
  it('a bug holding the group together is pinned', () => {
    const p = line('bQ', 'wA1', 'wQ');
    expect(p.dests('wA1')).toEqual([]);
    expect(p.dests('wQ')).toEqual(sorted('2,-1', '1,1'));
  });
  it('a covered bug cannot move', () => {
    expect(setup({ ply: 8, stacks: { '0,0': ['wA1', 'bB1'], '1,0': ['wQ'], '2,0': ['bQ'] } }).dests('wA1')).toEqual([]);
  });
  it('forced pass, and passing clears the frozen bug', () => {
    const p = setup({ ply: 8, last: 'bB1', stacks: { '0,0': ['wQ', 'bB1'], '1,0': ['bQ'] } });
    expect(p.moves()).toEqual(['pass']);
    p.play('pass');
    expect(p.e.last).toBe(-1);
    expect(p.dests('bB1').length).toBe(6);
  });
});

describe('how each bug moves', () => {
  it('queen', () => expect(line('wQ', 'wS1').dests('wQ')).toEqual(sorted('1,-1', '0,1')));
  it('beetle', () => expect(line('wB1').dests('wB1')).toEqual(sorted('1,-1', '0,1', '1,0')));
  it('spider', () => expect(line('wS1').dests('wS1')).toEqual(sorted('3,-1', '2,1')));
  it('grasshopper', () => expect(line('wG1').dests('wG1')).toEqual(['3,0']));
  it('ant', () => expect(line('wA1').dests('wA1')).toEqual(sorted('1,-1', '2,-1', '3,-1', '3,0', '2,1', '1,1', '0,1')));
  it('ladybug', () => expect(line('wL').dests('wL')).toEqual(sorted('2,-1', '3,-1', '3,0', '2,1', '1,1')));
  it('pillbug', () => expect(line('wP').dests('wP')).toEqual(sorted('1,-1', '0,1')));
  it('mosquito copies what it touches', () => {
    expect(line('wM').dests('wM')).toEqual(sorted('1,-1', '0,1')); // a queen
    expect(line('wM', 'bG1', 'wQ').dests('wM')).toEqual(['3,0']); // a grasshopper
  });
  it('mosquito on top of the group is only a beetle', () => {
    const p = setup({ ply: 8, expansions: 'M', stacks: { '0,0': ['bA1', 'wM'], '1,0': ['bG1'], '2,0': ['wQ'], '3,0': ['bQ'] } });
    expect(p.dests('wM')).toEqual(sorted('1,0', '1,-1', '0,-1', '-1,0', '-1,1', '0,1'));
  });
  it('mosquito beside only a mosquito cannot move', () => {
    expect(line('wM', 'bM', 'wQ', { '3,0': ['bQ'] }).dests('wM')).toEqual([]);
  });
});

describe('pillbug throws', () => {
  // Diamond: thrower 0,0, wQ 1,0, bA1 0,1, bQ 1,1. Open cells beside the thrower: these four.
  const open = ['1,-1', '0,-1', '-1,0', '-1,1'];
  const diamond = (stacks = {}, more = {}) => setup({ ply: 8, expansions: 'MLP', ...more, stacks: { '0,0': ['wP'], '1,0': ['wQ'], '0,1': ['bA1'], '1,1': ['bQ'], ...stacks } });
  it('throws a friend (who could also walk to 2,0)', () => expect(diamond().dests('wQ')).toEqual(sorted('2,0', ...open)));
  it('throws an enemy', () => expect(diamond().dests('bA1')).toEqual(sorted(...open)));
  it('only onto empty spaces, and a pinned pillbug can still throw', () => {
    const p = diamond({ '-1,0': ['wS1'] });
    expect(p.dests('wP')).toEqual([]);
    expect(p.dests('bA1')).toEqual(sorted('1,-1', '0,-1', '-1,1'));
  });
  it('not a bug in a stack', () => {
    const p = diamond({ '0,1': ['bA1', 'bB1'] });
    expect(p.dests('bB1')).toEqual([]);
    expect(p.dests('bA1')).toEqual([]);
  });
  it('not a bug that holds the group together', () => expect(diamond({ '-1,2': ['bS1'] }).dests('bA1')).toEqual([]));
  it('not the bug that moved last turn, until a placement clears it', () => {
    const p = diamond({}, { last: 'bA1' });
    expect(p.dests('bA1')).toEqual([]);
    p.play('wS1', '1,-1');
    expect(p.e.last).toBe(-1);
    expect(p.dests('bA1').length).toBeGreaterThan(0);
  });
  it('a thrown bug is frozen on the next turn', () => {
    const p = diamond();
    p.play('bA1', '0,-1');
    expect(p.dests('bA1')).toEqual([]);
  });
  it('a frozen pillbug can neither move nor throw', () => {
    const p = diamond({}, { last: 'wP' });
    expect(p.dests('wP')).toEqual([]);
    expect(p.dests('bA1')).toEqual([]);
  });
  it('a covered pillbug cannot throw', () => expect(diamond({ '0,0': ['wP', 'bB1'] }).dests('bA1')).toEqual([]));
  it('tall stacks block the way up', () => {
    expect(diamond({ '1,0': ['wQ', 'wB1'], '-1,1': ['wS1', 'wB2'] }).dests('bA1')).toEqual([]);
  });
  it('tall stacks block the way down', () => { // 0,-1 sits between two stacks; -1,1 is open
    expect(diamond({ '1,-1': ['wS1', 'wB1'], '-1,0': ['wS2', 'wB2'] }).dests('bA1')).toEqual(['-1,1']);
  });
  it('a mosquito touching a pillbug can throw', () => { // wP is frozen, so only the mosquito can be throwing
    const p = diamond({ '0,0': ['wM'], '1,0': ['wP'], '1,1': ['wQ'], '2,0': ['bQ'] }, { last: 'wP' });
    expect(p.dests('bA1')).toEqual(sorted(...open));
  });
  it('a mosquito on top of a stack cannot throw', () => {
    const p = diamond({ '0,0': ['wS1', 'wM'], '1,0': ['wP'], '1,1': ['wQ'], '2,0': ['bQ'] }, { last: 'wP' });
    expect(p.dests('bA1')).toEqual([]);
  });
});

describe('ending', () => {
  // Queens side by side with every space filled but 1,-1, which touches both.
  const ring = { '0,0': ['wQ'], '1,0': ['bQ'], '0,-1': ['bA1'], '-1,0': ['bA2'], '-1,1': ['wS1'], '0,1': ['wS2'], '1,1': ['bS1'], '2,0': ['bS2'], '2,-1': ['bG1'], '1,-2': ['wB1'] };
  it('both queens surrounded at once is a draw', () => {
    const p = setup({ ply: 20, stacks: ring });
    expect(p.result()).toBe(null);
    p.play('wB1', '1,-1');
    expect(p.result()).toBe('draw');
    expect(p.moves()).toEqual([]);
  });
  it('one queen surrounded loses, whoever filled the space', () => {
    const stacks = { ...ring };
    delete stacks['2,0']; // black's queen keeps one open side
    const q = setup({ ply: 20, stacks });
    q.play('wB1', '1,-1');
    expect(q.result()).toBe('b');
  });
});
