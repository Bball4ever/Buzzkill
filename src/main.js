import { BOTS } from './config.js';
import { readDaily, writeDaily } from './game/daily.js';
import { Match } from './game/match.js';
import { localPlayer } from './players/local.js';
import { setupSound, soundsPlayed } from './ui/sound.js';
import { App } from './ui/app.js';
import { el } from './ui/dom.js';
import { createSettings } from './ui/settings.js';
import { createBoard } from './view/board.js';
import { createCamera } from './view/camera.js';
import { createStage } from './view/scene.js';

const breathe = () => new Promise(done => setTimeout(done)); // lets the loading bar move
export async function start(progress) {
  const root = document.getElementById('app'), test = new URLSearchParams(location.search).has('test');
  const canvas = el('canvas', { 'aria-label': 'Game table' });
  root.append(canvas);
  progress(0.6);
  await breathe();
  const stage = createStage(canvas), camera = createCamera(stage), board = createBoard(stage);
  progress(0.8);
  await breathe();
  board.prepare();
  progress(0.95);
  await breathe();
  const settings = createSettings(), app = new App({ root, stage, camera, board, settings });
  setupSound(() => settings.get('sound'));
  if (location.hash.startsWith('#play=')) app.online.openLink(); // came here through a friend's link
  else if (location.hash.startsWith('#daily=')) app.daily.openLink(); // or with a move in a daily game
  else app.showMenu();
  if (test) addHooks({ app, board, camera, stage });
  else app.watchSpeed(); // not in tests, which draw without a graphics card
}

// For browser tests: read what is on screen, and load a saved game (every move in it is still checked).
function addHooks({ app, board, camera, stage }) {
  const { game } = app;
  window.buzzkill = {
    marks: board.marksShown,
    pieces: board.piecesShown,
    lifted: board.liftedShown,
    ghost: board.ghostShown,
    screenPoint: board.screenPoint,
    cellAt: board.cellAt,
    outline: board.outline,
    moves: () => game.match?.moves() ?? null,
    text: () => game.match?.toText() ?? null,
    result: () => game.match?.result() ?? null,
    settled: () => !game.busy && !board.moving && !camera.easing,
    camera: () => ({ alpha: camera.cam.alpha, beta: camera.cam.beta, radius: camera.cam.radius, x: camera.cam.target.x, z: camera.cam.target.z, y: camera.cam.position.y }),
    bot: () => { const p = Object.values(game.players ?? {}).find(x => x.kind === 'bot'); return p ? { lastMs: p.lastMs, thinkMs: p.bot.thinkMs } : null; },
    speak: text => { game.speak(['w', 'b'].find(c => game.players[c].kind === 'bot'), text); return true; },
    // A game part way through against a bot who never moves, and everything that can float over the table.
    sitWithBot(moves) {
      app.page.hidden = true;
      const bot = { kind: 'bot', bot: BOTS.at(-1), turn() {}, stop() {} };
      game.start({ match: Match.fromText(`1|MLP|${moves}|`), players: { w: localPlayer(), b: bot }, names: { w: 'You', b: bot.bot.name } });
    },
    showAll: text => { game.speak('b', text); game.confirmBar.hidden = false; },
    clock: () => game.clock?.snapshot() ?? null,
    setClock: (color, ms) => game.clock.set(color, ms),
    later(days) { // pretend every daily game was last touched this long ago
      for (const k of Object.keys(localStorage)) if (k.startsWith('buzzkill.daily.')) { const s = JSON.parse(localStorage[k]), g = readDaily(s.link); localStorage[k] = JSON.stringify({ ...s, link: writeDaily({ ...g, at: g.at - days * 86_400_000 }) }); }
    },
    sounds: soundsPlayed,
    line: () => app.online.line?.log() ?? null,
    cursor: board.cursorShown,
    last: board.lastShown,
    occupied: () => game.match.board().map(c => `${c.q},${c.r}`),
    party: () => game.partying,
    quality: () => ({ shadows: stage.sun.shadowEnabled, width: stage.engine.getRenderingCanvas().width }),
    tooSlow: () => app.tooSlow(),
    cut(ms) { // the line drops, and nobody gets through for a while
      const { session } = app.online;
      session.banned = true;
      session.drop('gone');
      setTimeout(() => { session.banned = false; }, ms);
    },
    wire(text) { app.online.session.link.send(text); }, // say anything at all to the other browser
    load(text) { const match = Match.fromText(text); if (match) app.startSameScreen({ match }); return !!match; },
    // Swap in a player who can be made to answer whenever the test likes, even after the game is gone.
    slowPlayer() {
      const late = { kind: 'bot', turn() {}, stop() {}, start(color, submit) { window.buzzkill.answer = submit; } };
      game.start({ expansions: 'MLP', players: { w: late, b: localPlayer() }, names: { w: 'Late', b: 'Player' } });
    },
  };
}
