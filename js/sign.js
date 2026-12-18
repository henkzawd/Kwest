// Digital signatur for hver elev-mobil, slik at ingen kan svare på vegne av en annen elev.
// Mobilen lager et nøkkelpar når eleven blir med. Elev-id-en regnes ut fra den offentlige nøkkelen,
// og hvert svar signeres med den hemmelige nøkkelen (som aldri forlater mobilen).
// Storskjermen sjekker signaturen før svaret godtas.
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SIG = { name: 'ECDSA', hash: 'SHA-256' };
const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const bytes = v => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));

// Signering krever en sikker forbindelse (https eller localhost).
export const canSign = () => !!globalThis.crypto?.subtle;

// Elev-id-en avledes av den offentlige nøkkelen, så ingen kan koble en annen nøkkel til en id som finnes.
export async function idFor(pub) {
  if (!pub || typeof pub.x !== 'string' || typeof pub.y !== 'string') return '';
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(pub.x + '.' + pub.y)));
  return 'k' + Array.from(d.slice(0, 14), b => CHARS[b % 36]).join('');
}

export async function newIdentity() {
  const kp = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const { x, y } = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { priv, pub: { x, y }, id: await idFor({ x, y }) };
}

export async function signer(priv) {
  const key = await crypto.subtle.importKey('jwk', priv, ALG, false, ['sign']);
  return async data => b64(await crypto.subtle.sign(SIG, key, bytes(data)));
}

export async function verifier(pub) {
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y, ext: true }, ALG, false, ['verify']);
  return async (data, sig) => {
    try { return await crypto.subtle.verify(SIG, key, unb64(sig), bytes(data)); } catch { return false; }
  };
}
