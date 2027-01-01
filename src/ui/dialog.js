// Pop-up panels. Only one is open at a time.
import { el } from './dom.js';

let open = null;
export function closeDialog() { open?.close(null); }

// buttons: [{ label, value, main }]. Resolves to the pressed value, or null when dismissed.
export function ask({ title, text, body, buttons }) {
  closeDialog();
  return new Promise(done => {
    const box = el('dialog', { class: 'panel', 'aria-label': title });
    const close = value => {
      if (open !== handle) return;
      open = null;
      box.close();
      box.remove();
      done(value);
    };
    const handle = open = { close };
    box.append(...[el('h2', {}, title), text && el('p', {}, text), body, el('div', { class: 'choices' }, ...buttons.map(b => el('button', { type: 'button', class: b.main ? 'main' : '', onclick: () => close(b.value) }, b.label)))].filter(Boolean));
    box.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    document.body.append(box);
    box.showModal();
    box.scrollTop = 0; // a long one starts at the top, not at its focused button
  });
}
