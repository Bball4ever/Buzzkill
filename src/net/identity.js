// Who somebody is, without accounts or passwords: a secret key that never leaves this browser.
// The key signs a few random characters from the other side, which proves it's the same person as last time.
import { randomCode } from './random.js';

const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const toText = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const toBytes = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const PUB = /^[\w-]{87}$/, SIG = /^[\w-]{86}$/;

export const isPub = v => typeof v === 'string' && PUB.test(v);
export const isSig = v => typeof v === 'string' && SIG.test(v);
export const nonce = () => toText(crypto.getRandomValues(new Uint8Array(16)));

// room: where friends can call this browser. Nobody can guess it; only people you have played are told.
export async function newIdentity() {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  return { room: randomCode(), pub: toText(await crypto.subtle.exportKey('raw', pair.publicKey)), key: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}
export async function sign(me, text) {
  const key = await crypto.subtle.importKey('jwk', me.key, ALG, false, ['sign']);
  return toText(await crypto.subtle.sign(SIGN, key, new TextEncoder().encode(text)));
}
export async function signedBy(pub, sig, text) { // never throws
  try {
    const key = await crypto.subtle.importKey('raw', toBytes(pub), ALG, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, toBytes(sig), new TextEncoder().encode(text));
  } catch { return false; }
}
