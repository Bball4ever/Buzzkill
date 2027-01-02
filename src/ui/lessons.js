// What How to Play and the tutorial teach. Positions are real games, written as move text, so the rules
// module decides what every picture and lesson allows. Nothing here says which moves are legal.
const at = moves => `1|MLP|${moves}|`;
export const SPOTS = {
  start: at(''),
  placing: at('wS1@0,0;bS1@1,0'),
  queenDue: at('wS1@0,0;bS1@1,0;wA1@-1,0;bA1@2,0;wG1@-1,1;bG1@2,-1'),
  queen: at('wS1@0,0;bS1@1,0;wQ@-1,1;bQ@2,-1;wA1@-1,0;bA1@2,0'),
  ant: at('wS1@0,0;bS1@1,0;wQ@-1,1;bQ@2,-1;wA1@-1,0;bG1@2,0'),
  spider: at('wB1@0,0;bB1@1,0;wQ@0,-1;bQ@2,-1;wS1@-1,1;bA1@2,0'),
  hopper: at('wS1@0,0;bS1@1,0;wQ@0,-1;bQ@2,0;wG1@-1,0;bA1@2,-1'),
  beetle: at('wS1@0,0;bS1@1,0;wQ@-1,0;bQ@2,-1;wB1@-1,1;bA1@2,0'),
  ladybug: at('wS1@0,0;bS1@1,0;wQ@-1,0;bQ@2,-1;wL@-1,1;bA1@2,0'),
  mosquito: at('wG1@0,0;bS1@1,0;wQ@0,-1;bQ@2,0;wM@-1,0;bA1@2,-1'),
  pillbug: at('wS1@0,0;bS1@1,0;wQ@-1,0;bQ@2,-1;wP@-1,1;bA1@2,0'),
  pinned: at('wS1@0,0;bS1@1,0;wQ@-1,0;bQ@2,0;wA1@-2,0;bA1@3,0'),
  win: at('wL@0,0;bM@1,0;wB1@-1,1;bP@2,-1;wA1@-1,0;bQ@2,0;wQ@-1,-1;bB1@2,1;wG1@0,-1;bP:2,-1>1,1;wP@-1,-2;bG1@3,-1;wB1:-1,1>0,0;bB2@2,-1;wA1:-1,0>0,-3;bL@4,-1'),
};

// --- How to Play ---
// show: the bug whose moves the picture marks. throwing: mark what this bug can throw instead.
export const BUGS = [
  { type: 'Q', spot: 'queen', show: 'wQ', text: 'Moves 1 space. Keep her safe: when all 6 of her sides are filled, you lose.' },
  { type: 'B', spot: 'beetle', show: 'wB1', text: 'Moves 1 space, and can climb on top of other bugs. A bug with a beetle on it is stuck until the beetle leaves. The stack counts as the top bug\'s color when you place new bugs.' },
  { type: 'S', spot: 'spider', show: 'wS1', text: 'Moves exactly 3 spaces around the edge. Not 1, not 2, and no doubling back.' },
  { type: 'G', spot: 'hopper', show: 'wG1', text: 'Jumps in a straight line over 1 or more bugs, and lands in the first empty space. It can jump into gaps other bugs can\'t reach.' },
  { type: 'A', spot: 'ant', show: 'wA1', text: 'Moves as far as you like around the edge.' },
  { type: 'L', extra: true, spot: 'ladybug', show: 'wL', text: 'Moves exactly 3 spaces: 2 on top of other bugs, then 1 down into an empty space. It never ends its move on top.' },
  { type: 'M', extra: true, spot: 'mosquito', show: 'wM', text: 'Copies any bug it touches, yours or theirs. Here it touches a grasshopper and a queen, so it can jump or move 1 space. Touching only the other mosquito, it can\'t move. Once it has climbed up like a beetle, it stays a beetle until it comes down.' },
  { type: 'P', extra: true, spot: 'pillbug', show: 'wP', text: 'Moves 1 space like the queen. Or, instead of moving, it throws a bug beside it over itself to another empty space it touches. It can throw either color.' },
];
export const TIPS = { // one line each, shown when a bug is tapped
  Q: 'Moves 1 space. Keep her safe!',
  B: 'Moves 1 space, and can climb on other bugs.',
  S: 'Moves exactly 3 spaces around the edge.',
  G: 'Jumps in a straight line over other bugs.',
  A: 'Moves as far as you like around the edge.',
  L: 'Moves 2 spaces on top of other bugs, then 1 down.',
  M: 'Copies the moves of any bug it touches.',
  P: 'Moves 1 space, or throws a bug beside it over itself.',
};
export const STUCK = { // by the answers in rules/stuck.js
  queen: "Your bugs can't move until your queen is down.",
  thrown: 'A pillbug just threw it, so it has to rest for a turn.',
  group: 'Moving it would split the group.',
  copycat: "It isn't touching a bug it can copy.",
  blocked: "There's no space it can reach right now.",
};
export const THROWING = { spot: 'pillbug', throwing: 'wP', text: 'The pink spaces are where this pillbug can throw the queen. It can\'t throw a bug that moved on the turn just before, one that is in a stack, or one that holds the group together. A bug that was just thrown can\'t move, throw or be thrown on the next turn. A mosquito touching a pillbug can throw too.' };
export const RULES = [
  { title: 'The goal', text: ['Surround the other queen on all 6 sides. It doesn\'t matter whose bugs do it. If both queens are surrounded by the same move, it\'s a draw.'] },
  { title: 'Your turn', text: ['White goes first. On your turn, do one thing: place a new bug from your hand, or move one that is already on the table.', 'Tap a bug and the spaces it can go to light up. Green is for moving and placing, pink is for a pillbug\'s throw.'] },
  { title: 'Placing bugs', spot: 'placing', show: 'hand', text: ['A new bug must touch your own color, and not the other player\'s. Only each player\'s first bug is free from that.', 'Your queen can\'t be your first bug, and she has to be down by your 4th turn. Your bugs can\'t move until she is.'] },
  { title: 'One group, always', spot: 'pinned', show: 'wQ', text: ['All the bugs on the table must stay in one connected group, even in the middle of a move. A bug that holds two parts together is stuck. Here, the white queen can\'t move: the ant would be cut off.'] },
  { title: 'Tight gaps', text: ['Bugs slide along the table, so they can\'t squeeze through a gap that is too narrow. Grasshoppers jump over that problem, and beetles and ladybugs climb over it.'] },
  { title: 'Stuck, or going in circles', text: ['If you can\'t place or move anything, your turn is passed for you. If the same position comes up 3 times, the game is a draw.'] },
];

// --- Tutorial ---
// goal(move, match): is this the move the lesson is about? The move is already known to be legal.
// tap: the lesson is done by tapping this bug instead.
const moved = id => m => m.id === id && m.from !== null && !m.by;
export const LESSONS = [
  { title: 'Place a bug', spot: 'start', text: 'Tap a bug in your hand, at the bottom. Then tap the green space.', goal: m => m.from === null, done: 'Your first bug is down.' },
  { title: 'Grow your side', spot: 'placing', text: 'New bugs must touch your color, and not the other player\'s. Place another one.', goal: m => m.from === null, done: 'Only the spaces away from Black lit up.' },
  { title: 'Place your queen', spot: 'queenDue', text: 'Your queen has to be down by your 4th turn, and this is your 4th. Place her now.', goal: m => m.from === null && m.id === 'wQ', done: 'Now your other bugs are allowed to move.' },
  { title: 'The queen', spot: 'queen', text: 'She moves 1 space. Tap your queen on the table, then a green space.', goal: moved('wQ'), miss: 'This one is about the queen.', done: 'Slow, but sometimes one step saves her.' },
  { title: 'The ant', spot: 'ant', text: 'An ant goes as far as it likes around the edge. Move your ant.', goal: moved('wA1'), miss: 'This one is about the ant.', done: 'Ants are great for filling the last side of a queen.' },
  { title: 'The spider', spot: 'spider', text: 'A spider goes exactly 3 spaces around the edge. Move your spider.', goal: moved('wS1'), miss: 'This one is about the spider.', done: 'Exactly 3, every time.' },
  { title: 'The grasshopper', spot: 'hopper', text: 'A grasshopper jumps in a straight line over other bugs. Make yours jump.', goal: moved('wG1'), miss: 'This one is about the grasshopper.', done: 'It lands in the first empty space.' },
  { title: 'The beetle', spot: 'beetle', text: 'A beetle moves 1 space, and it can climb. Move your beetle on top of another bug.', goal: (m, match) => m.id === 'wB1' && match.board().some(c => c.stack.length > 1 && c.stack.at(-1) === 'wB1'), miss: 'Try to end on top of another bug.', done: 'The bug underneath is stuck until the beetle leaves.' },
  { title: 'The ladybug', spot: 'ladybug', text: 'An extra bug. It walks 2 spaces over the top, then 1 down. Move your ladybug.', goal: moved('wL'), miss: 'This one is about the ladybug.', done: 'Good for getting into tight places.' },
  { title: 'The mosquito', spot: 'mosquito', text: 'An extra bug. It copies any bug it touches. Yours touches a grasshopper and your queen. Move it.', goal: moved('wM'), miss: 'This one is about the mosquito.', done: 'Keep it next to useful bugs.' },
  { title: 'The pillbug', spot: 'pillbug', text: 'An extra bug. It can throw a bug beside it over itself. Tap your queen, then a pink space.', goal: m => !!m.by, miss: 'That was a normal move. Pink spaces are throws.', done: 'The pillbug can rescue your queen, or drag theirs into trouble.' },
  { title: 'Keep it together', spot: 'pinned', text: 'All bugs must stay in one group. Your queen holds your ant to the rest. Tap her and see.', tap: 'wQ', miss: 'That\'s allowed, but tap the queen in the middle first.', done: 'Nothing lights up. She\'s stuck, because moving would split the group.' },
  { title: 'Win the game', spot: 'win', text: 'Black\'s queen has 5 sides filled. Find the last gap, and fill it with your ant.', goal: (m, match) => match.result()?.winner === 'w', miss: 'Her last side is still open.' },
];
