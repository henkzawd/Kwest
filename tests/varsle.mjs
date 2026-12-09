// Tester e-post til lærere ved godkjenning / fjerning (api/varsle.js).
// Bruker en falsk database og en falsk e-posttjener – ingenting sendes på ordentlig. Kjør: node tests/varsle.mjs
import assert from 'node:assert/strict';
import net from 'node:net';
import { SUPABASE_URL } from '../js/config.js';

const ADMIN = '11111111-1111-1111-1111-111111111111';
const TEACHER = '22222222-2222-2222-2222-222222222222';
const OTHER = '33333333-3333-3333-3333-333333333333';
const tokens = { 'tok-admin': ADMIN, 'tok-teacher': TEACHER };
const profiles = {
  [ADMIN]: { email: 'admin@skole.no', name: 'Ada', is_admin: true, approved: true },
  [TEACHER]: { email: 'tor@skole.no', name: 'Tor <b>', is_admin: false, approved: true },
};

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (!url.href.startsWith(SUPABASE_URL)) throw new Error('Uventet nettverkskall: ' + url.href);
  const uid = tokens[(init.headers?.Authorization || '').replace('Bearer ', '')];
  const reply = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
  if (!uid) return reply({ msg: 'invalid JWT' }, 401);
  if (url.pathname === '/auth/v1/user') return reply({ id: uid });
  if (url.pathname === '/rest/v1/profiles') {
    const p = profiles[url.searchParams.get('id').replace('eq.', '')];
    return reply(p ? [p] : []);
  }
  return reply({}, 404);
};

const { handle, smtpSend, buildMessage, approvedMail, removedMail } = await import('../api/varsle.js');
const step = m => console.log('•', m);
const sent = [];
const fakeSend = async m => { sent.push(m); };
const post = (body, token) => handle(new Request('https://kwest.test/api/varsle', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body),
}), fakeSend);

step('Uten app-passord sendes ingenting, men det går ikke i stykker');
delete process.env.GMAIL_APP_PASSWORD;
let r = await post({ id: TEACHER }, 'tok-admin');
assert.deepEqual(await r.json(), { sent: false, reason: 'not-configured' });
process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';

step('Bare innloggede administratorer kan sende');
assert.equal((await post({ id: TEACHER })).status, 401);
assert.equal((await post({ id: TEACHER }, 'tok-feil')).status, 401);
assert.equal((await post({ id: ADMIN }, 'tok-teacher')).status, 403);
assert.equal((await post({ id: 'ikke-en-id' }, 'tok-admin')).status, 400);
assert.equal((await post({ id: OTHER }, 'tok-admin')).status, 404);
assert.equal((await post({ id: ADMIN }, 'tok-admin')).status, 400, 'ikke til seg selv');
assert.equal(sent.length, 0);

step('Godkjent lærer får velkomst-e-post');
r = await post({ id: TEACHER }, 'tok-admin');
assert.deepEqual(await r.json(), { sent: true, kind: 'approved' });
assert.equal(sent[0].to, 'tor@skole.no');
assert.match(sent[0].subject, /godkjent/);
assert.match(sent[0].text, /Lag med AI/);
assert.ok(sent[0].html.includes('Tor &lt;b&gt;') && !sent[0].html.includes('Tor <b>'), 'navnet er trygt i HTML');

step('Fjernet lærer får beskjed om det');
profiles[TEACHER].approved = false;
r = await post({ id: TEACHER }, 'tok-admin');
assert.deepEqual(await r.json(), { sent: true, kind: 'removed' });
assert.match(sent[1].subject, /fjernet/);

step('Feiler sendingen, får administratoren vite det');
r = await handle(new Request('https://kwest.test/api/varsle', { method: 'POST', headers: { Authorization: 'Bearer tok-admin' }, body: JSON.stringify({ id: TEACHER }) }),
  async () => { throw new Error('nede'); });
assert.equal(r.status, 502);
assert.equal((await r.json()).sent, false);

step('E-posten snakker riktig med en (falsk) e-posttjener');
const log = [];
let data = '';
const server = net.createServer(sock => {
  let inData = false;
  sock.write('220 fake ESMTP\r\n');
  let buf = '';
  sock.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) {
        if (line === '.') { inData = false; sock.write('250 2.0.0 OK queued\r\n'); } else data += line + '\n';
        continue;
      }
      log.push(line);
      if (line.startsWith('EHLO')) sock.write('250-fake\r\n250-AUTH LOGIN PLAIN\r\n250 SMTPUTF8\r\n');
      else if (line.startsWith('AUTH PLAIN')) sock.write(Buffer.from(line.slice(11), 'base64').toString() === '\0kwestgiver@gmail.com\0abcdefghijklmnop' ? '235 OK\r\n' : '535 bad\r\n');
      else if (line === 'DATA') { inData = true; sock.write('354 go\r\n'); }
      else if (line === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
      else sock.write('250 OK\r\n');
    }
  });
});
await new Promise(res => server.listen(0, '127.0.0.1', res));
const port = server.address().port;
const { sendMail } = await import('../api/varsle.js');
await sendMail({ to: 'tor@skole.no', ...approvedMail('Tor') }, () => net.connect(port, '127.0.0.1'));
assert.deepEqual(log.slice(0, 1), ['EHLO kwestlog.vercel.app']);
assert.ok(log.includes('MAIL FROM:<kwestgiver@gmail.com>') && log.includes('RCPT TO:<tor@skole.no>'));
assert.match(data, /^From: =\?UTF-8\?B\?S3dlc3Q=\?= <kwestgiver@gmail.com>$/m);
assert.match(data, /^Subject: =\?UTF-8\?B\?/m);
const parts = data.split(/^--kwest-[a-z0-9]+(?:--)?$/m);
const textPart = parts.find(p => p.includes('text/plain'));
const decoded = Buffer.from(textPart.split('\n\n')[1].replace(/\s+/g, ''), 'base64').toString();
assert.match(decoded, /Du er nå godkjent som lærer i Kwest/);

step('Feil passord gir feilmelding');
process.env.GMAIL_APP_PASSWORD = 'feil';
await assert.rejects(sendMail({ to: 'tor@skole.no', ...removedMail('Tor') }, () => net.connect(port, '127.0.0.1')), /535/);
server.close();

step('Ingen linjeskift kan snike seg inn i overskriftene');
assert.ok(!/\r\nBcc:/i.test(buildMessage({ from: 'a@b.no', fromName: 'Kwest', to: 'x@y.no\r\nBcc: z@q.no', subject: 's', text: 't', html: 'h' })));

console.log('\nAlt i orden ✓');
