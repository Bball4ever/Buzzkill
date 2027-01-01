// Quick chat for online games: always open, just above your bugs. Set phrases and faces only; nothing can be typed.
import { NET } from '../config.js';
import { el } from './dom.js';
import { CHAT_COUNT, PHRASES, chatLabel, face } from './emotes.js';

const KEEP = 20; // lines remembered
export const chatBubble = id => (id < PHRASES.length ? el('p', {}, PHRASES[id]) : el('p', { 'aria-label': chatLabel(id) }, face(id)));

export function createChat(send) { // send(id)
  const ids = Array.from({ length: CHAT_COUNT }, (_, i) => i);
  let wait = 0, muted = false;
  const choices = ids.map(id => el('button', { type: 'button', class: id < PHRASES.length ? '' : 'face', 'aria-label': chatLabel(id), onclick: () => say(id) }, id < PHRASES.length ? PHRASES[id] : face(id)));
  const mute = el('button', { type: 'button', class: 'chat-mute', onclick: () => setMuted(!muted) }, 'Mute');
  const log = el('div', { class: 'chat-log', role: 'log', 'aria-label': 'Chat', tabIndex: 0 });
  const setMuted = on => { muted = on; mute.textContent = on ? 'Unmute' : 'Mute'; };
  const pause = on => { for (const c of choices) c.disabled = on; };
  function say(id) {
    if (choices[0].disabled) return;
    send(id);
    pause(true);
    wait = setTimeout(() => pause(false), NET.chatMs);
  }
  return {
    root: el('div', { class: 'chat', hidden: true }, el('div', { class: 'chat-top' }, log, mute), el('div', { class: 'chat-choices', role: 'group', 'aria-label': 'Say something' }, ...choices)),
    get muted() { return muted; },
    add(name, id) {
      log.append(el('div', { class: 'chat-line' }, el('strong', {}, `${name}:`), id < PHRASES.length ? el('span', {}, PHRASES[id]) : el('span', { role: 'img', 'aria-label': chatLabel(id) }, face(id))));
      while (log.childNodes.length > KEEP) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
    },
    reset(shown, keepMuted = false) { // a new game starts empty and ready
      clearTimeout(wait);
      pause(false);
      setMuted(keepMuted);
      log.replaceChildren();
      this.root.hidden = !shown;
    },
  };
}
