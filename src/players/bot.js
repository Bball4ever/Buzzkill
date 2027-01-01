// A computer player. Its brain runs in a worker that ends the moment the game does.
import { BOT } from '../config.js';
import { createTalk } from '../bots/talk.js';
import { think } from '../bots/brain.js';

const makeWorker = () => new Worker(new URL('../bots/worker.js', import.meta.url), { type: 'module' });

export function botPlayer(bot, { seed = Math.floor(Math.random() * 2 ** 31), newWorker = makeWorker } = {}) {
  let worker = null, submit = null, talk = null, say = null, asked = 0, watchdog = 0, pause = 0;
  const api = { kind: 'bot', bot, lastMs: null };
  const quit = () => {
    asked++; // anything still on its way is now out of date
    clearTimeout(watchdog);
    clearTimeout(pause);
    worker?.terminate();
    worker = null;
  };
  const wake = () => {
    worker = newWorker();
    worker.onmessage = ({ data }) => api.answer?.(data);
    worker.onerror = e => { e.preventDefault?.(); api.answer?.({ id: asked, error: 'worker failed' }); };
  };
  return Object.assign(api, {
    start(color, send, speak) { submit = send; say = speak; talk = createTalk(bot.id, color); wake(); }, // ready early, so loading doesn't eat into thinking time
    turn(match) {
      const id = ++asked, began = performance.now();
      const play = move => {
        pause = setTimeout(() => { if (id === asked && !submit(move)) rescue(); }, Math.max(0, BOT.minThinkMs - (performance.now() - began)));
      };
      // The worker broke or went quiet: a tiny think right here, which still takes wins and stops losses.
      const rescue = () => {
        if (id !== asked) return;
        quit();
        submit(think(match, { bot, seed, nodes: 200 }).move);
      };
      api.answer = data => {
        if (data.id !== id || id !== asked) return;
        clearTimeout(watchdog);
        if (data.error) return rescue();
        api.lastMs = data.ms;
        play(data.move);
      };
      if (!worker) wake();
      watchdog = setTimeout(rescue, bot.thinkMs + BOT.graceMs);
      worker.postMessage({ id, text: match.toText(), bot: bot.id, seed });
    },
    moved(text, match) { const line = talk.moved(match); if (line) say?.(line); },
    lastWord: end => talk.lastWord(end),
    ended: quit,
    stop: quit,
  });
}
