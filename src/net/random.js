// 22 random letters and digits (about 130 bits). Only those: the matchmaking server refuses some other characters.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function randomCode() {
  let out = '';
  while (out.length < 22) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 22) out += ALPHABET[b % 62]; // 248 = 4 x 62, so no letter is likelier
  return out;
}
