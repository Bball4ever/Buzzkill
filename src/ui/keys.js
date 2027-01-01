// Keyboard play. Menus, panels and buttons already work with Tab and Enter; this adds the table.
import { isArrow } from './steer.js';

export function attachKeys({ game, page, online }) {
  const skip = () => game.endParty(); // any tap or key ends the winning moment; buttons still get their press
  addEventListener('pointerdown', skip, true);
  addEventListener('wheel', skip, { capture: true, passive: true });
  addEventListener('keydown', e => {
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) skip();
    if (!game.match || !page.hidden || document.querySelector('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey) return;
    const focused = document.activeElement?.closest?.('button, input');
    if (e.key === 'Enter' && (e.repeat || focused)) return; // the focused button takes it, and holding Enter never confirms
    if (e.key === 'Escape' && online.chat.close()) return;
    if (isArrow(e.key)) focused?.blur(); // from here on Enter is for the table
    if (game.key(e.key)) e.preventDefault();
  });
}
