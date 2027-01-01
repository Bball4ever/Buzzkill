// The tutorial: one small task at a time, on the real table with the real rules.
import { Match } from '../game/match.js';
import { localPlayer } from '../players/local.js';
import { el } from './dom.js';
import { LESSONS, SPOTS } from './lessons.js';

const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);

export function startTutorial(app, number = 0) {
  const { game } = app, lesson = LESSONS[number], last = number === LESSONS.length - 1, again = () => startTutorial(app, number), next = () => startTutorial(app, number + 1);
  let over = false;
  const tell = (text, ...buttons) => game.setNotice(el('strong', {}, lesson.title), el('p', {}, text), el('div', { class: 'choices' }, ...buttons));
  const judge = good => {
    if (over) return;
    over = true;
    if (good) tell(`Well done! ${lesson.done}`, button('Next', next, { class: 'main' }));
    else tell(lesson.miss, button('Try again', again, { class: 'main' }));
  };
  // Sits in Black's seat and never plays: it looks at the move White just made.
  let move = null;
  const coach = {
    kind: 'coach', stop() {},
    moved(text, match, made) { move = made; },
    turn(match) { judge(!!lesson.goal?.(move, match)); },
  };
  app.page.hidden = true;
  game.start({
    match: Match.fromText(SPOTS[lesson.spot]), players: { w: localPlayer(), b: coach }, names: { w: 'You', b: 'Coach' },
    lesson: {
      title: `Lesson ${number + 1} of ${LESSONS.length}`,
      tapped: id => { if (id === lesson.tap) judge(true); },
      ended: () => { over = true; game.setNotice(null); },
      winner: () => [el('p', {}, "That's everything you need to play. Doug the Slug is a gentle first opponent.")],
      buttons: () => [button('Play a Bot', () => { app.showMenu(); app.showBots(); }, { class: 'main' }), button('Main menu', () => app.showMenu())],
    },
  });
  tell(lesson.text, button(last ? 'Leave' : 'Skip', last ? () => app.showMenu() : next));
  game.recenter(true); // now that the size of the message is known
}
