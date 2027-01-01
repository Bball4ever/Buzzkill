import './style.css';
import { Match } from './game/match.js';
import { el } from './ui/dom.js';
import { GameScreen } from './ui/gameScreen.js';
import { createBoard } from './view/board.js';
import { createCamera } from './view/camera.js';
import { createStage } from './view/scene.js';

const app = document.getElementById('app');
const canvas = el('canvas', { 'aria-label': 'Game table' });
app.append(canvas);
const stage = createStage(canvas), camera = createCamera(stage), board = createBoard(stage);
const game = new GameScreen(app, stage, camera, board);
game.newGame();

if (new URLSearchParams(location.search).has('test')) {
  // For browser tests: read what is on screen, and load a saved game (every move in it is still checked).
  window.buzzkill = {
    marks: board.marksShown,
    pieces: board.piecesShown,
    lifted: board.liftedShown,
    screenPoint: board.screenPoint,
    cellAt: board.cellAt,
    moves: () => game.match.moves(),
    text: () => game.match.toText(),
    result: () => game.match.result(),
    settled: () => !game.busy && !board.moving && !camera.easing,
    camera: () => ({ alpha: camera.cam.alpha, beta: camera.cam.beta, radius: camera.cam.radius, x: camera.cam.target.x, z: camera.cam.target.z, y: camera.cam.position.y }),
    load(text) { const m = Match.fromText(text); if (m) game.newGame(m); return !!m; },
  };
}
