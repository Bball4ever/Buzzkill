// A friend in another browser. Passes our moves to them, and plays theirs when the table is ready.
export function remotePlayer(session) {
  const table = { match: null, color: null, submit: null, control: null };
  return {
    kind: 'remote',
    start(color, submit, say, control) {
      Object.assign(table, { color, submit, control, match: control.match() });
      session.seat(table);
    },
    turn() { session.theirTurn(); },
    moved(text, match) { session.moved(text, match); },
    ended(end, match) { session.ended(end, match); },
    quiet() { return session.quiet; },
    stop() { session.unseat(table); },
  };
}
