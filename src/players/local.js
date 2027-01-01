// A person at this screen. Their taps come through the game screen, so there is nothing to do on their turn.
// Every kind of player has the same shape:
//   kind                  'local', 'bot' or 'remote'
//   start(color, submit)  optional. submit(move) hands a move over; it returns false when refused,
//                         and only works between turn() and the move, so hold early moves until turn()
//   turn(match)           it is this player's turn. Not called when they are stuck: the game passes for them
//   moved(text, match)    optional. Any move was made, by either side, passes included
//   ended(result, match)  optional. The game is over
//   stop()                the game was closed; stop working on it
export const localPlayer = () => ({ kind: 'local', turn() {}, stop() {} });
