// Sender e-post til en lærer når en administrator godkjenner dem eller fjerner lærertilgangen.
// Kalles fra Brukere-siden i Kwest Studio rett etter at endringen er lagret.
//
// Sikkerhet: bare godkjente administratorer kan bruke den, mottakeren må være en registrert lærer,
// og innholdet er fast – hvilken e-post som sendes, bestemmes av om læreren er godkjent nå.
// E-posten sendes fra Gmail-kontoen under, med app-passordet i Vercel (miljøvariabelen GMAIL_APP_PASSWORD).
import tls from 'node:tls';
import { SUPABASE_URL, SUPABASE_KEY } from '../js/config.js';

export const SENDER = 'kwestgiver@gmail.com';
const SITE = 'https://kwestlog.vercel.app';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function supa(path, token) {
  const res = await fetch(SUPABASE_URL + path, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token } });
  if (!res.ok) { const e = new Error('supabase ' + res.status); e.status = res.status; throw e; }
  return res.json();
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- E-postene ----------
export function approvedMail(name) {
  const hi = name ? `Hei ${name}!` : 'Hei!';
  const text = `${hi}

Du er nå godkjent som lærer i Kwest. Du kan lage egne kwest, bruke kollegenes og kjøre dem i undervisningen.

Logg inn her: ${SITE}/studio

Slik kommer du i gang:
- Prøv «Lag med AI». Den bruker Claude (claude.ai), en KI-assistent fra Anthropic, så du trenger en Claude-konto (gratisversjonen holder). Last opp for eksempel forelesningsnotater eller en artikkel, så lager Claude et ferdig kwest med spørsmål og forklaringer. Hvordan du kobler Claude til Kwest, står under «Lag med AI» i Kwest Studio.
- Under «Alle kwest» finner du kwest som kollegene dine har laget. Dem kan du bruke direkte.
- Elevene blir med fra mobilen på ${SITE} med koden som vises på skjermen. De trenger ingen konto.

Kwest er fortsatt en tidlig betaversjon, så noe kan svikte. Møter du på problemer, eller savner du en funksjon? Trykk «Gi tilbakemelding» i Kwest Studio. Alle tilbakemeldinger blir lest.

Lykke til!
Hilsen Kwest`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1d2433;max-width:560px">
<p>${esc(hi)}</p>
<p>Du er nå godkjent som lærer i Kwest. Du kan lage egne kwest, bruke kollegenes og kjøre dem i undervisningen.</p>
<p style="margin:24px 0"><a href="${SITE}/studio" style="background:#1d2433;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block">Gå til Kwest Studio</a></p>
<p><b>Slik kommer du i gang:</b></p>
<ul>
<li>Prøv <b>«Lag med AI»</b>. Den bruker <a href="https://claude.ai">Claude</a>, en KI-assistent fra Anthropic, så du trenger en Claude-konto (gratisversjonen holder). Last opp for eksempel forelesningsnotater eller en artikkel, så lager Claude et ferdig kwest med spørsmål og forklaringer. Hvordan du kobler Claude til Kwest, står under «Lag med AI» i Kwest Studio.</li>
<li>Under <b>«Alle kwest»</b> finner du kwest som kollegene dine har laget. Dem kan du bruke direkte.</li>
<li>Elevene blir med fra mobilen på <a href="${SITE}">kwestlog.vercel.app</a> med koden som vises på skjermen. De trenger ingen konto.</li>
</ul>
<p>Kwest er fortsatt en tidlig betaversjon, så noe kan svikte. Møter du på problemer, eller savner du en funksjon? Trykk <b>«Gi tilbakemelding»</b> i Kwest Studio. Alle tilbakemeldinger blir lest.</p>
<p>Lykke til!<br>Hilsen Kwest</p>
</div>`;
  return { subject: 'Du er godkjent som lærer i Kwest', text, html };
}

export function removedMail(name) {
  const hi = name ? `Hei ${name}!` : 'Hei!';
  const text = `${hi}

Lærertilgangen din i Kwest er fjernet av en administrator. Du kan ikke lenger lage eller kjøre kwest i Kwest Studio.

Kwestene du har laget, blir ikke slettet.

Tror du dette er en feil? Ta kontakt med den som inviterte deg til Kwest.

Hilsen Kwest`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1d2433;max-width:560px">
<p>${esc(hi)}</p>
<p>Lærertilgangen din i Kwest er fjernet av en administrator. Du kan ikke lenger lage eller kjøre kwest i Kwest Studio.</p>
<p>Kwestene du har laget, blir ikke slettet.</p>
<p>Tror du dette er en feil? Ta kontakt med den som inviterte deg til Kwest.</p>
<p>Hilsen Kwest</p>
</div>`;
  return { subject: 'Lærertilgangen din i Kwest er fjernet', text, html };
}

// ---------- Sending (SMTP, uten ekstra biblioteker) ----------
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n');
const encWord = s => `=?UTF-8?B?${b64(s)}?=`;
const cleanHeader = s => String(s).replace(/[\r\n]+/g, ' ').trim();

export function buildMessage({ from, fromName, to, subject, text, html }) {
  const boundary = 'kwest-' + Math.random().toString(36).slice(2);
  return [
    `From: ${encWord(fromName)} <${from}>`,
    `To: <${cleanHeader(to)}>`,
    `Subject: ${encWord(cleanHeader(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@kwestlog.vercel.app>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(text)),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(html)),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

// Snakker SMTP med e-posttjeneren. connect() gir en åpen forbindelse (kryptert mot Gmail; vanlig i testene).
export function smtpSend({ user, pass, to, message, connect, timeout = 15000 }) {
  return new Promise((resolve, reject) => {
    const sock = connect();
    let buf = '';
    let waiting = null;
    const fail = e => { sock.destroy(); reject(e); };
    const timer = setTimeout(() => fail(new Error('smtp timeout')), timeout);
    sock.setEncoding('utf8');
    sock.on('error', fail);
    sock.on('data', d => {
      buf += d;
      // Et svar er ferdig når siste linje har mellomrom etter koden (f.eks. «250 OK»).
      const m = buf.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/);
      if (m && waiting) { const w = waiting; waiting = null; const text = buf; buf = ''; w(Number(m[1]), text); }
    });
    const reply = () => new Promise(r => { waiting = (code, text) => r({ code, text }); });
    const cmd = async (line, ok) => {
      const p = reply();
      if (line != null) sock.write(line + '\r\n');
      const { code, text } = await p;
      if (!ok.includes(code)) throw new Error(`smtp ${code}: ${text.trim().split('\r\n').pop()}`);
    };
    (async () => {
      await cmd(null, [220]);
      await cmd('EHLO kwestlog.vercel.app', [250]);
      await cmd('AUTH PLAIN ' + Buffer.from(`\0${user}\0${pass}`).toString('base64'), [235]);
      await cmd(`MAIL FROM:<${user}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      // Base64-innholdet har ingen linjer som starter med punktum, men ta det sikre.
      await cmd(message.replace(/\r\n\./g, '\r\n..') + '\r\n.', [250]);
      sock.write('QUIT\r\n');
      sock.end();
      clearTimeout(timer);
      resolve();
    })().catch(e => { clearTimeout(timer); fail(e); });
  });
}

export function sendMail({ to, subject, text, html }, connect) {
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const message = buildMessage({ from: SENDER, fromName: 'Kwest', to, subject, text, html });
  return smtpSend({ user: SENDER, pass, to, message,
    connect: connect || (() => tls.connect({ host: 'smtp.gmail.com', port: 465, servername: 'smtp.gmail.com' })) });
}

// ---------- Selve adressen /api/varsle ----------
export async function handle(req, send = sendMail) {
  if (req.method !== 'POST') return json({ error: 'Bruk POST.' }, 405);
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') || '')?.[1]?.trim();
  if (!token) return json({ error: 'Ikke innlogget.' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Ugyldig forespørsel.' }, 400); }
  const id = String(body?.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Ugyldig forespørsel.' }, 400);

  let target;
  try {
    const me = await supa('/auth/v1/user', token);
    const [admin] = await supa(`/rest/v1/profiles?id=eq.${me.id}&select=is_admin,approved`, token);
    if (!admin?.is_admin || !admin?.approved) return json({ error: 'Bare administratorer kan sende dette.' }, 403);
    if (me.id === id) return json({ error: 'Ugyldig forespørsel.' }, 400);
    [target] = await supa(`/rest/v1/profiles?id=eq.${id}&select=email,name,approved`, token);
  } catch (e) {
    return e.status === 401 ? json({ error: 'Ikke innlogget.' }, 401) : json({ error: 'Kwest er ikke tilgjengelig akkurat nå.' }, 503);
  }
  if (!target?.email || !/^[^\s@<>]+@[^\s@<>]+$/.test(target.email)) return json({ error: 'Fant ikke læreren.' }, 404);
  if (!process.env.GMAIL_APP_PASSWORD) return json({ sent: false, reason: 'not-configured' });

  const mail = target.approved ? approvedMail(target.name) : removedMail(target.name);
  try {
    await send({ to: target.email, ...mail });
  } catch (e) {
    console.error('varsle:', e.message);
    return json({ sent: false, reason: 'send-failed' }, 502);
  }
  return json({ sent: true, kind: target.approved ? 'approved' : 'removed' });
}

export default { fetch: req => handle(req) };
