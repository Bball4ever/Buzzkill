// Quick chat for online games: a button, and a panel of set phrases and faces. Nothing can be typed.
import { NET } from '../config.js';
import { el } from './dom.js';
import { CHAT_COUNT, PHRASES, chatLabel, face } from './emotes.js';

export const chatBubble = id => (id < PHRASES.length ? el('p', {}, PHRASES[id]) : el('p', { 'aria-label': chatLabel(id) }, face(id)));

export function createChat(send) { // send(id)
  const ids = Array.from({ length: CHAT_COUNT }, (_, i) => i);
  let wait = 0, muted = false;
  const choices = ids.map(id => el('button', { type: 'button', class: id < PHRASES.length ? '' : 'face', 'aria-label': chatLabel(id), onclick: () => say(id) }, id < PHRASES.length ? PHRASES[id] : face(id)));
  const mute = el('input', { type: 'checkbox', role: 'switch', onchange: e => { muted = e.target.checked; } });
  const panel = el('div', { class: 'chat-panel panel', hidden: true }, el('div', { class: 'chat-choices' }, ...choices), el('label', { class: 'switch' }, el('span', {}, 'Mute your friend'), mute));
  const open = el('button', { type: 'button', class: 'chat-open', 'aria-expanded': 'false', onclick: () => show(panel.hidden) }, 'Chat');
  const show = on => { panel.hidden = !on; open.setAttribute('aria-expanded', String(on)); };
  const pause = on => { for (const c of choices) c.disabled = on; };
  function say(id) {
    if (choices[0].disabled) return;
    send(id);
    show(false);
    pause(true);
    wait = setTimeout(() => pause(false), NET.chatMs);
  }
  return {
    root: el('div', { class: 'chat', hidden: true }, panel, open),
    get muted() { return muted; },
    close() { const was = !panel.hidden; show(false); return was; }, // true when there was something to close
    reset(shown, keepMuted = false) { // a new game starts closed and ready
      clearTimeout(wait);
      pause(false);
      show(false);
      muted = mute.checked = keepMuted;
      this.root.hidden = !shown;
    },
  };
}
