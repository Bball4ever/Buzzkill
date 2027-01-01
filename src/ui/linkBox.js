// A link to send somebody: the text, Copy, and Share where the device has it.
import { el } from './dom.js';

export const linkTo = hash => `${location.origin}${location.pathname}${location.search}#${hash}`;
export function linkBox(link, { label = 'Game link', text = 'Play me at Buzzkill', sent = () => {} } = {}) {
  const box = el('input', { type: 'text', readOnly: true, value: link, 'aria-label': label, onfocus: e => e.target.select() });
  const copy = el('button', { type: 'button', class: 'main', onclick: async () => {
    try { await navigator.clipboard.writeText(link); } catch { box.select(); document.execCommand('copy'); }
    copy.textContent = 'Copied';
    sent();
  } }, 'Copy');
  const share = navigator.share && el('button', { type: 'button', onclick: () => navigator.share({ title: 'Buzzkill', text, url: link }).then(sent, () => {}) }, 'Share');
  return el('div', { class: 'link' }, box, copy, share);
}
