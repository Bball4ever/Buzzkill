// Notices when the game can't keep up. Only time right after a drawn frame counts: an idle table draws nothing.
import { VIEW } from '../config.js';

export function watchSpeed(onSlow) { // call the result every tick with the time and whether a frame was drawn
  let last = null, drew = false, span = 0, frames = 0, slow = 0, done = false;
  return (now, drawn) => {
    const gap = last === null ? 0 : now - last, counts = drew && gap > 0 && gap < 1000; // longer gaps are a sleeping tab
    last = now;
    drew = drawn;
    if (!counts || done) return;
    span += gap;
    frames++;
    if (span < 1000) return;
    slow = (frames * 1000) / span < VIEW.slowFps ? slow + 1 : 0;
    span = frames = 0;
    if (slow >= VIEW.slowSeconds) { done = true; onSlow(); }
  };
}
