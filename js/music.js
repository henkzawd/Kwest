// Bakgrunnsmusikk og lydeffekter for storskjermen. Alt lages i nettleseren med Web Audio – ingen lydfiler.
// Instrumenter: bambusfløyte, klimpret streng (guzheng-aktig), rammetromme, klokker/syngeskål og en dyp bordun.
// Stemninger: «lobby» (tempelporten), «question» (klatringen, raskere når tiden renner ut),
// «calm» (fasit/diskusjon), «scoreboard» (leirbålet) og «podium» (toppen).
import { h } from './util.js';
import { t } from './i18n.js';
import { icon } from './icons.js';

// ---------- Noter ----------
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = n => { const m = /^([A-G])(#|b)?(\d)$/.exec(n); return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
const hz = m => 440 * 2 ** ((m - 69) / 12);
const f = n => hz(midi(n));
const MINOR = [0, 3, 5, 7, 10]; // D F G A C – tempelet
const D3 = 50, D4 = 62;
const deg = (root, d) => hz(root + 12 * Math.floor(d / 5) + MINOR[((d % 5) + 5) % 5]); // trinn i pentatonen
const rnd = () => Math.random();
const pick = a => a[Math.floor(rnd() * a.length)];
// [note, åttedeler] – «r» er pause
const seq = s => s.trim().split(/\s+/).map(x => { const [n, l] = x.split(':'); return [n, +l]; });

// ---------- Lydmotoren (brukes både live og til forhåndsvisning) ----------
export function createEngine(ac, { cleanup = true, soundtrack = 'jotunheimen' } = {}) {
  const E = {};
  const gain = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const filter0 = (type, fq) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = fq; return b; };
  const pan = v => { if (!ac.createStereoPanner) return gain(); const p = ac.createStereoPanner(); p.pan.value = v; return p; };
  const vol = gain(0.16);
  const soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 8500;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.3;
  vol.connect(soft); soft.connect(comp); comp.connect(ac.destination);
  const music = gain(); music.connect(vol); // dukkes når spørsmålet har egen lyd
  const verb = ac.createConvolver(); verb.buffer = impulse(ac, 3.4);
  const verbOut = gain(0.7); verb.connect(verbOut); verbOut.connect(music);
  // Ekko som spretter mellom venstre og høyre (dempet, som i snøvær).
  const echoIn = gain(), dL = ac.createDelay(2), dR = ac.createDelay(2), fb = gain(0.36), damp = filter0('lowpass', 2400), echoOut = gain(0.55);
  const panL = pan(-0.7), panR = pan(0.7);
  dL.delayTime.value = dR.delayTime.value = 0.45;
  echoIn.connect(dL); dL.connect(damp); damp.connect(panL); damp.connect(dR); dR.connect(panR); dR.connect(fb); fb.connect(dL);
  panL.connect(echoOut); panR.connect(echoOut); echoOut.connect(music);
  E.echoTime = sec => [dL, dR].forEach(d => d.delayTime.setTargetAtTime(sec, ac.currentTime, 0.05));
  const fx = { dry: gain(), wet: verb, echo: echoIn }; fx.dry.connect(vol);

  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
  const wave = (amps) => ac.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
  const FLUTE = wave([0, 1, 0.3, 0.12, 0.05, 0.025, 0.01]);
  const PLUCK = wave([0, ...Array.from({ length: 14 }, (_, i) => (i % 2 ? 0.7 : 1) / (i + 1) ** 1.35)]);

  function out(o, level, wet, echo = 0) {
    const g = gain(level);
    g.connect(o.dry);
    if (wet) { const s = gain(wet); g.connect(s); s.connect(o.wet); }
    if (echo && o.echo) { const e = gain(echo); g.connect(e); e.connect(o.echo); }
    return g;
  }
  function osc(type, fq, t, end) {
    const o = ac.createOscillator();
    if (type.constructor === String) o.type = type; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(fq, t);
    o.start(t); o.stop(end);
    return o;
  }
  function noiseSrc(t, end) {
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true;
    n.start(t, rnd() * 1.5); n.stop(end);
    return n;
  }
  function filter(type, fq, q = 0.7) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = fq; b.Q.value = q; return b; }

  // Bambusfløyte: myk tone med pust, lite «chiff» i starten og vibrato som kommer etter hvert.
  E.flute = (o, t, fq, dur, vel = 0.6) => {
    const end = t + dur + 0.7, att = Math.min(0.09, dur * 0.5), rel = t + Math.max(att, dur);
    const g = out(o, 0.25, 0.55);
    const a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att);
    a.gain.linearRampToValueAtTime(vel * 0.82, rel); a.gain.setTargetAtTime(0, rel, 0.08);
    const o1 = osc(FLUTE, fq * 0.985, t, end);
    o1.frequency.exponentialRampToValueAtTime(fq, t + 0.06);
    const lfo = osc('sine', 4.6 + rnd() * 0.8, t, end), depth = gain(0);
    const vs = t + Math.min(0.35, dur * 0.45);
    depth.gain.setValueAtTime(0, vs); depth.gain.linearRampToValueAtTime(16, vs + 0.45);
    lfo.connect(depth); depth.connect(o1.detune);
    o1.connect(a); a.connect(g);
    const n = noiseSrc(t, end), bp = filter('bandpass', Math.min(fq * 2.5, 5000), 0.9), ng = gain(0);
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(vel * 0.5, t + 0.03);
    ng.gain.setTargetAtTime(vel * 0.09, t + 0.035, 0.07); ng.gain.setTargetAtTime(0, rel, 0.06);
    n.connect(bp); bp.connect(ng); ng.connect(g);
  };
  // Klimpret streng.
  E.pluck = (o, t, fq, vel = 0.4, decay = 1.6) => {
    const g = out(o, 0.38, 0.35);
    const lp = filter('lowpass', Math.min(fq * 9, 7000), 0.8);
    lp.frequency.setValueAtTime(Math.min(fq * 9, 7000), t);
    lp.frequency.setTargetAtTime(fq * 1.6, t + 0.005, 0.12);
    const a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.004);
    a.gain.setTargetAtTime(0, t + 0.005, decay / 4.6);
    osc(PLUCK, fq, t, t + decay + 0.1).connect(lp); lp.connect(a); a.connect(g);
  };
  // Rammetromme / dyp tempeltromme.
  E.drum = (o, t, vel = 0.4, f0 = 70) => {
    const g = out(o, 0.6, 0.18);
    const o1 = osc('sine', f0 * 1.9, t, t + 0.9);
    o1.frequency.exponentialRampToValueAtTime(f0, t + 0.09);
    const a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.004); a.gain.setTargetAtTime(0, t + 0.006, 0.13);
    o1.connect(a); a.connect(g);
    const n = noiseSrc(t, t + 0.2), lp = filter('lowpass', 700), ng = gain(0);
    ng.gain.setValueAtTime(vel * 0.35, t); ng.gain.setTargetAtTime(0, t + 0.002, 0.025);
    n.connect(lp); lp.connect(ng); ng.connect(g);
  };
  // Trekloss (nedtelling).
  E.wood = (o, t, vel = 0.3, fq = 1300) => {
    const g = out(o, 1, 0.2), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.002); a.gain.setTargetAtTime(0, t + 0.003, 0.03);
    osc('sine', fq, t, t + 0.3).connect(a);
    const b = gain(0.35); osc('sine', fq * 2.71, t, t + 0.3).connect(b); b.connect(a);
    a.connect(g);
  };
  E.shaker = (o, t, vel = 0.15) => {
    const g = out(o, 0.6, 0.1), hp = filter('highpass', 6500), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.012); a.gain.setTargetAtTime(0, t + 0.014, 0.03);
    noiseSrc(t, t + 0.25).connect(hp); hp.connect(a); a.connect(g);
  };
  // Klokke / vindspill.
  E.bell = (o, t, fq, vel = 0.2, decay = 3) => {
    const g = out(o, 0.5, 0.6);
    [[1, 1, 1], [2.76, 0.4, 0.6], [5.4, 0.18, 0.3], [8.93, 0.08, 0.15]].forEach(([r, v, d]) => {
      const a = gain(0), end = t + decay * d;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel * v, t + 0.003); a.gain.setTargetAtTime(0, t + 0.004, decay * d / 4.6);
      osc('sine', fq * r, t, end + 0.1).connect(a); a.connect(g);
    });
  };
  E.chimes = (o, t, vel = 0.12) => {
    const n = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) E.bell(o, t + i * (0.07 + rnd() * 0.08), deg(D4, 10 + Math.floor(rnd() * 6)), vel * (1 - i * 0.15), 2.4);
  };
  // Syngeskål: lange, svevende deltoner.
  E.bowl = (o, t, fq, vel = 0.4) => {
    const g = out(o, 1, 0.5);
    [[1, 1, 5], [2.71, 0.45, 3.2], [5.15, 0.15, 1.6]].forEach(([r, v, d]) => [0, 1.3].forEach(dt => {
      const a = gain(0);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel * v * 0.5, t + 0.01); a.gain.setTargetAtTime(0, t + 0.012, d / 4.6);
      osc('sine', fq * r + dt, t, t + d + 0.1).connect(a); a.connect(g);
    }));
  };
  // Horn til fanfaren.
  E.horn = (o, t, fq, dur, vel = 0.3) => {
    const g = out(o, 0.22, 0.5), lp = filter('lowpass', fq, 1.2), a = gain(0), rel = t + dur;
    lp.frequency.setValueAtTime(fq * 1.2, t); lp.frequency.linearRampToValueAtTime(fq * 4, t + 0.12); lp.frequency.setTargetAtTime(fq * 2.4, t + 0.13, 0.3);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.07); a.gain.setTargetAtTime(vel * 0.7, t + 0.1, 0.4); a.gain.setTargetAtTime(0, rel, 0.12);
    [-6, 6].forEach(c => { const x = osc('sawtooth', fq, t, rel + 0.8); x.detune.value = c; x.connect(lp); });
    lp.connect(a); a.connect(g);
  };
  // Strykere: akkord som sveller inn (seksjon av lett forstemte sagtann-bølger med vibrato).
  E.strings = (o, t, freqs, dur, vel = 0.15, att = 0.4) => {
    const g = out(o, 0.17, 0.5), lp = filter('lowpass', 2200, 0.5), a = gain(0), rel = t + Math.max(dur, att), end = rel + 1.5;
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(0, rel, 0.25);
    const lfo = osc('sine', 5.2, t, end), lg = gain(7); lfo.connect(lg);
    freqs.forEach(fq => [-9, 9].forEach(c => { const x = osc('sawtooth', fq, t, end); x.detune.value = c; lg.connect(x.detune); x.connect(lp); }));
    lp.connect(a); a.connect(g);
  };
  // Fiolin/stryker-melodi: myk start og vibrato som kommer etter hvert.
  E.violin = (o, t, fq, dur, vel = 0.4) => {
    const att = Math.min(0.12, dur * 0.5), rel = t + Math.max(att, dur), end = rel + 0.8;
    const g = out(o, 0.2, 0.55), lp = filter('lowpass', Math.min(fq * 5, 6000), 0.6), hp = filter('highpass', 200), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.linearRampToValueAtTime(vel * 0.85, rel); a.gain.setTargetAtTime(0, rel, 0.12);
    const lfo = osc('sine', 5.5, t, end), depth = gain(0), vs = t + Math.min(0.25, dur * 0.4);
    depth.gain.setValueAtTime(0, vs); depth.gain.linearRampToValueAtTime(18, vs + 0.4); lfo.connect(depth);
    [-6, 0, 6].forEach(c => { const x = osc('sawtooth', fq, t, end); x.detune.value = c; depth.connect(x.detune); x.connect(lp); });
    lp.connect(hp); hp.connect(a); a.connect(g);
  };
  // Myke strykere (startskjerm, rolige skjermer og pallen): mykere klangfarge, mørkere filter, «kropp»,
  // og hver stemme har sin egen lille vibrato og stemming – mer som en seksjon av ekte musikere enn en synth.
  const BOWED = wave([0, ...Array.from({ length: 20 }, (_, i) => 1 / (i + 1) ** 1.7)]);
  const body = cut => { // strykerkropp: litt varme i mellomtonen, ingen skarp topp
    const lp = filter('lowpass', cut, 0.3), pk = filter('peaking', 420, 1); pk.gain.value = 3;
    const sh = filter('highshelf', 2600); sh.gain.value = -8;
    lp.connect(pk); pk.connect(sh);
    return [lp, sh];
  };
  const bowVoice = (fq, t, end, dest, cents, vib) => {
    const x = osc(BOWED, fq, t, end); x.detune.value = cents;
    const l = osc('sine', 4.6 + rnd() * 1.4, t + rnd() * 0.2, end), d = gain(0);
    d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(vib, t + 0.6 + rnd() * 0.4);
    l.connect(d); d.connect(x.detune); x.connect(dest);
  };
  E.warmStrings = (o, t, freqs, dur, vel = 0.15, att = 0.8) => {
    const rel = t + Math.max(dur, att), end = rel + 2.5;
    const g = out(o, 0.075, 0.75), [inp, outp] = body(1400), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(0, rel, 0.45);
    freqs.forEach(fq => [-11, -3, 7].forEach(c => bowVoice(fq, t, end, inp, c + (rnd() - 0.5) * 4, 5 + rnd() * 4)));
    outp.connect(a); a.connect(g);
  };
  E.warmViolin = (o, t, fq, dur, vel = 0.4) => {
    const att = Math.min(0.22, dur * 0.5), rel = t + Math.max(att, dur), end = rel + 1.4;
    const g = out(o, 0.13, 0.65), [inp, outp] = body(Math.min(fq * 3.2, 3200)), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.linearRampToValueAtTime(vel * 0.8, rel); a.gain.setTargetAtTime(0, rel, 0.22);
    const l = osc('sine', 5.2 + rnd() * 0.5, t, end), d = gain(0), vs = t + Math.min(0.3, dur * 0.4);
    d.gain.setValueAtTime(0, vs); d.gain.linearRampToValueAtTime(14, vs + 0.5);
    l.connect(d);
    [-4, 4].forEach(c => { const x = osc(BOWED, fq, t, end); x.detune.value = c; d.connect(x.detune); x.connect(inp); });
    outp.connect(a); a.connect(g);
  };
  // ---------- Synther (Nordlys over Barcode) ----------
  // El-piano (FM, som 80-tallets digitale pianoer): myk kjerne og en liten «tine» i anslaget.
  E.ep = (o, t, fq, dur, vel = 0.3) => {
    const end = t + dur + 1.8, g = out(o, 0.32, 0.35, 0.22), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.004);
    a.gain.setTargetAtTime(vel * 0.45, t + 0.005, 0.5); a.gain.setTargetAtTime(0, t + dur, 0.18);
    const mod = osc('sine', fq, t, end), mi = gain(0), tine = osc('sine', fq * 14, t, t + 0.3), ti = gain(0);
    mi.gain.setValueAtTime(fq * (0.9 + vel * 2), t); mi.gain.setTargetAtTime(fq * 0.25, t + 0.002, 0.3);
    ti.gain.setValueAtTime(fq * 0.9, t); ti.gain.setTargetAtTime(0, t + 0.001, 0.025);
    mod.connect(mi); tine.connect(ti);
    [0, 7].forEach(c => { const x = osc('sine', fq, t, end); x.detune.value = c; mi.connect(x.frequency); ti.connect(x.frequency); x.connect(a); });
    a.connect(g);
  };
  // Synthpute med sakte filterbølge – nordlyset.
  E.pad = (o, t, freqs, dur, vel = 0.12, att = 0.6) => {
    const rel = t + Math.max(dur, att), end = rel + 2;
    const g = out(o, 0.22, 0.6, 0.12), lp = filter('lowpass', 900, 2.5), a = gain(0);
    const lfo = osc('sine', 0.11 + rnd() * 0.05, t, end), lg = gain(420); lfo.connect(lg); lg.connect(lp.frequency);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(0, rel, 0.4);
    freqs.forEach(fq => [-10, 10].forEach(c => { const x = osc('sawtooth', fq, t, end); x.detune.value = c + (rnd() - 0.5) * 4; x.connect(lp); }));
    lp.connect(a); a.connect(g);
  };
  // Høye, svevende toner som skimrer (nordlys).
  E.shimmer = (o, t, freqs, dur, vel = 0.05) => {
    const g = out(o, 0.43, 0.9, 0.3), end = t + dur + 2.5;
    freqs.forEach(fq => {
      const x = osc('sine', fq, t, end), a = gain(0), tr = osc('sine', 4 + rnd() * 3, t, end), tg = gain(vel * 0.35);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + dur * 0.45); a.gain.setTargetAtTime(0, t + dur * 0.55, dur * 0.25);
      tr.connect(tg); tg.connect(a.gain); x.connect(a); a.connect(g);
    });
  };
  // Kort synthtone til den boblende figuren (arpeggio).
  E.arp = (o, t, fq, vel = 0.2, bright = 2500) => {
    const g = out(o, 0.6, 0.2, 0.4), lp = filter('lowpass', bright, 1.5), a = gain(0);
    lp.frequency.setValueAtTime(bright, t); lp.frequency.setTargetAtTime(Math.max(300, fq * 1.2), t + 0.003, 0.07);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.003); a.gain.setTargetAtTime(0, t + 0.004, 0.11);
    osc('square', fq, t, t + 0.7).connect(lp); lp.connect(a); a.connect(g);
  };
  E.bass = (o, t, fq, dur, vel = 0.35) => {
    const g = out(o, 0.29, 0.04), lp = filter('lowpass', 900, 1.2), a = gain(0);
    lp.frequency.setValueAtTime(900, t); lp.frequency.setTargetAtTime(260, t + 0.003, 0.08);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.005); a.gain.setTargetAtTime(vel * 0.6, t + 0.01, 0.12); a.gain.setTargetAtTime(0, t + dur, 0.03);
    osc('sawtooth', fq, t, t + dur + 0.3).connect(lp);
    const sub = gain(0.7); osc('sine', fq, t, t + dur + 0.3).connect(sub); sub.connect(a);
    lp.connect(a); a.connect(g);
  };
  // Myk sang-lead (glass).
  E.glass = (o, t, fq, dur, vel = 0.3) => {
    const att = Math.min(0.04, dur * 0.3), rel = t + Math.max(att, dur), end = rel + 1;
    const g = out(o, 0.42, 0.5, 0.35), lp = filter('lowpass', Math.min(fq * 4, 5000), 0.7), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(vel * 0.7, t + att, 0.3); a.gain.setTargetAtTime(0, rel, 0.12);
    const l = osc('sine', 5.4, t, end), d = gain(0), vs = t + Math.min(0.25, dur * 0.5);
    d.gain.setValueAtTime(0, vs); d.gain.linearRampToValueAtTime(12, vs + 0.35); l.connect(d);
    [['triangle', 1, 1], ['sine', 2, 0.25]].forEach(([w, r, v]) => { const x = osc(w, fq * r, t, end), xv = gain(v); d.connect(x.detune); x.connect(xv); xv.connect(lp); });
    lp.connect(a); a.connect(g);
  };
  // Trommemaskin, dempet som i snø.
  E.kick = (o, t, vel = 0.5) => {
    const g = out(o, 0.6, 0.05), x = osc('sine', 150, t, t + 0.5), a = gain(0);
    x.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.003); a.gain.setTargetAtTime(0, t + 0.01, 0.12);
    x.connect(a); a.connect(g);
  };
  E.clap = (o, t, vel = 0.3) => {
    const g = out(o, 1.35, 0.45), bp = filter('bandpass', 1500, 0.8), a = gain(0);
    a.gain.setValueAtTime(0, t);
    [0, 0.011, 0.022].forEach(d => { a.gain.setValueAtTime(vel, t + d); a.gain.setTargetAtTime(vel * 0.15, t + d + 0.001, 0.004); });
    a.gain.setValueAtTime(vel * 0.8, t + 0.033); a.gain.setTargetAtTime(0, t + 0.034, 0.07);
    noiseSrc(t, t + 0.5).connect(bp); bp.connect(a); a.connect(g);
  };
  E.hat = (o, t, vel = 0.12, open = false) => {
    const g = out(o, 0.64, 0.12), hp = filter('highpass', 7000), lp = filter('lowpass', 10500), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.002); a.gain.setTargetAtTime(0, t + 0.003, open ? 0.11 : 0.022);
    noiseSrc(t, t + (open ? 0.8 : 0.2)).connect(hp); hp.connect(lp); lp.connect(a); a.connect(g);
  };
  E.crash = (o, t, vel = 0.3) => {
    const g = out(o, 0.3, 0.5), hp = filter('highpass', 3500), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.003); a.gain.setTargetAtTime(0, t + 0.005, 0.55);
    noiseSrc(t, t + 3).connect(hp); hp.connect(a); a.connect(g);
  };
  // Stigende sus (bygger spenning) frem til tiden t + dur.
  E.riser = (o, t, dur, vel = 0.25) => {
    const g = out(o, 0.35, 0.5, 0.2), bp = filter('bandpass', 300, 2.2), a = gain(0), end = t + dur;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(6000, end);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, end); a.gain.setTargetAtTime(0, end, 0.04);
    noiseSrc(t, end + 0.4).connect(bp); bp.connect(a); a.connect(g);
  };
  // Heisklokke: en myk «ding».
  E.ding = (o, t, fq, vel = 0.2) => {
    const g = out(o, 0.72, 0.5, 0.15);
    [[1, 1], [2, 0.18], [3, 0.06]].forEach(([r, v]) => {
      const a = gain(0);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel * v, t + 0.006); a.gain.setTargetAtTime(0, t + 0.008, 0.38 / r);
      osc('sine', fq * r, t, t + 2.2).connect(a); a.connect(g);
    });
  };
  E.blip = (o, t, fq = 1500, vel = 0.2) => {
    const g = out(o, 0.4, 0.2, 0.2), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.003); a.gain.setTargetAtTime(0, t + 0.004, 0.035);
    osc('sine', fq, t, t + 0.3).connect(a); a.connect(g);
  };
  // Snøfall: et svakt sus som pulserer sakte. Returnerer en «stopp»-knapp.
  E.snow = (o, t, vel = 0.1) => {
    const g = out(o, 0.32, 0.3), lp = filter('lowpass', 1300), hp = filter('highpass', 280), a = gain(0), end = t + 3600;
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 3);
    const lfo = osc('sine', 0.09, t, end), lg = gain(vel * 0.4); lfo.connect(lg); lg.connect(a.gain);
    const n = noiseSrc(t, end); n.connect(lp); lp.connect(hp); hp.connect(a); a.connect(g);
    return { stop(at) { [n, lfo].forEach(x => { try { x.stop(at); } catch { /* allerede stoppet */ } }); } };
  };
  // ---------- Julekos (Julekos på Karl Johan) ----------
  // Bjelleklang: mange små, høye metalltoner som ringer kort.
  E.sleigh = (o, t, vel = 0.1) => {
    const g = out(o, 0.8, 0.4);
    for (let i = 0; i < 5; i++) {
      const at = t + rnd() * 0.025, a = gain(0), fq = 2600 + rnd() * 4200, d = 0.05 + rnd() * 0.1;
      a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(vel * (0.5 + rnd() * 0.5), at + 0.002); a.gain.setTargetAtTime(0, at + 0.003, d / 3);
      osc('sine', fq, at, at + d + 0.1).connect(a); a.connect(g);
    }
    const hp = filter('highpass', 6000), n = gain(0);
    n.gain.setValueAtTime(vel * 0.5, t); n.gain.setTargetAtTime(0, t + 0.002, 0.025);
    noiseSrc(t, t + 0.2).connect(hp); hp.connect(n); n.connect(g);
  };
  // Celesta: myk, nesten ren tone med et lite, lyst anslag (som en spilledåse).
  E.celesta = (o, t, fq, vel = 0.25) => {
    const g = out(o, 0.68, 0.55);
    [[1, 1, 1.6], [2, 0.12, 0.5], [4, 0.1, 0.12]].forEach(([r, v, d]) => {
      const a = gain(0);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel * v, t + 0.003); a.gain.setTargetAtTime(0, t + 0.004, d / 4.6);
      osc('sine', fq * r, t, t + d + 0.1).connect(a); a.connect(g);
    });
  };
  // Piano: myk klang som blir mørkere etter anslaget.
  const PIANO = wave([0, 1, 0.55, 0.3, 0.22, 0.12, 0.09, 0.05, 0.04, 0.02]);
  E.piano = (o, t, fq, dur, vel = 0.2) => {
    const g = out(o, 0.4, 0.35), lp = filter('lowpass', Math.min(fq * 8, 7000), 0.5), a = gain(0), end = t + dur + 1.2;
    lp.frequency.setValueAtTime(Math.min(fq * 8, 7000), t); lp.frequency.setTargetAtTime(Math.min(fq * 3, 3000), t + 0.005, 0.3);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.004); a.gain.setTargetAtTime(vel * 0.3, t + 0.005, 0.6); a.gain.setTargetAtTime(0, t + dur, 0.15);
    [-3, 3].forEach(c => { const x = osc(PIANO, fq, t, end); x.detune.value = c; x.connect(lp); });
    lp.connect(a); a.connect(g);
  };
  // Kontrabass (klimpret).
  E.upright = (o, t, fq, dur, vel = 0.4) => {
    const g = out(o, 0.3, 0.1), lp = filter('lowpass', fq * 5, 0.8), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.008); a.gain.setTargetAtTime(vel * 0.4, t + 0.01, 0.12); a.gain.setTargetAtTime(0, t + dur, 0.06);
    osc('triangle', fq, t, t + dur + 0.4).connect(lp);
    const s2 = gain(0.6); osc('sine', fq, t, t + dur + 0.4).connect(s2); s2.connect(a);
    lp.connect(a); a.connect(g);
  };
  // Visper på skarptromma: kort slag eller langt «sweep».
  E.brush = (o, t, vel = 0.1, long = false) => {
    const g = out(o, 1, 0.25), bp = filter('bandpass', 3200, 0.6), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + (long ? 0.08 : 0.004)); a.gain.setTargetAtTime(0, t + (long ? 0.1 : 0.006), long ? 0.12 : 0.04);
    noiseSrc(t, t + (long ? 0.8 : 0.3)).connect(bp); bp.connect(a); a.connect(g);
  };
  E.snare = (o, t, vel = 0.2) => {
    const g = out(o, 0.88, 0.3), bp = filter('bandpass', 2600, 0.7), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 0.002); a.gain.setTargetAtTime(0, t + 0.003, 0.05);
    noiseSrc(t, t + 0.3).connect(bp); bp.connect(a);
    const b = gain(0); b.gain.setValueAtTime(vel * 0.5, t); b.gain.setTargetAtTime(0, t + 0.002, 0.03);
    osc('triangle', 190, t, t + 0.2).connect(b); b.connect(a);
    a.connect(g);
  };
  // Trompet med demper: nasal og myk.
  E.mute = (o, t, fq, dur, vel = 0.25) => {
    const att = Math.min(0.05, dur * 0.3), rel = t + Math.max(att, dur), end = rel + 0.8;
    const g = out(o, 1.4, 0.45), bp = filter('bandpass', Math.min(fq * 2.2, 3500), 2.5), lp = filter('lowpass', 3000), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(vel * 0.75, t + att, 0.2); a.gain.setTargetAtTime(0, rel, 0.08);
    const l = osc('sine', 5.3, t, end), d = gain(0), vs = t + Math.min(0.25, dur * 0.5);
    d.gain.setValueAtTime(0, vs); d.gain.linearRampToValueAtTime(14, vs + 0.3); l.connect(d);
    const x = osc('sawtooth', fq, t, end); d.connect(x.detune); x.connect(bp); bp.connect(lp); lp.connect(a); a.connect(g);
  };
  // Kor («aah»): sagtann gjennom to stemmeformanter.
  E.choir = (o, t, freqs, dur, vel = 0.1, att = 0.6) => {
    const rel = t + Math.max(dur, att), end = rel + 2;
    const g = out(o, 0.6, 0.7), f1 = filter('bandpass', 750, 4), f2 = filter('bandpass', 1150, 5), a = gain(0), mix = gain(1);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + att); a.gain.setTargetAtTime(0, rel, 0.35);
    freqs.forEach(fq => [-8, 6].forEach(c => {
      const x = osc('sawtooth', fq, t, end), l = osc('sine', 4.8 + rnd(), t, end), d = gain(10);
      x.detune.value = c; l.connect(d); d.connect(x.detune); x.connect(f1); x.connect(f2);
    }));
    f1.connect(mix); f2.connect(mix); mix.connect(a); a.connect(g);
  };
  // Strykere i tremolo som vokser (crescendo) frem til t + dur.
  E.tremolo = (o, t, freqs, dur, vel = 0.15) => {
    const end = t + dur, g = out(o, 0.22, 0.5), lp = filter('lowpass', 2400, 0.5), a = gain(0), tr = gain(0.6);
    a.gain.setValueAtTime(vel * 0.08, t); a.gain.linearRampToValueAtTime(vel, end); a.gain.setTargetAtTime(0, end, 0.05);
    const l = osc('square', 11, t, end + 0.3), ld = gain(0.4); l.connect(ld); ld.connect(tr.gain);
    freqs.forEach(fq => [-8, 8].forEach(c => { const x = osc('sawtooth', fq, t, end + 0.3); x.detune.value = c; x.connect(lp); }));
    lp.connect(tr); tr.connect(a); a.connect(g);
  };
  // Pauker.
  E.timpani = (o, t, fq, vel = 0.4) => {
    const g = out(o, 0.5, 0.3);
    [[1, 1, 1.4], [1.5, 0.45, 0.9], [2, 0.25, 0.5]].forEach(([r, v, d]) => {
      const x = osc('sine', fq * r * 1.04, t, t + d + 0.2), a = gain(0);
      x.frequency.exponentialRampToValueAtTime(fq * r, t + 0.06);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel * v, t + 0.005); a.gain.setTargetAtTime(0, t + 0.006, d / 4.6);
      x.connect(a); a.connect(g);
    });
    const n = noiseSrc(t, t + 0.15), lp = filter('lowpass', 900), ng = gain(0);
    ng.gain.setValueAtTime(vel * 0.25, t); ng.gain.setTargetAtTime(0, t + 0.002, 0.02);
    n.connect(lp); lp.connect(ng); ng.connect(g);
  };
  E.fx = fx;
  // Dyp bordun som ligger under alt; åpner seg (lysere) når spenningen stiger.
  E.drone = (o, t, freqs, vel = 0.4) => {
    const g = out(o, 0.125, 0.4), lp = filter('lowpass', 320, 0.6), a = gain(0);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vel, t + 3);
    const lfo = osc('sine', 0.07, t, t + 3600), lg = gain(90); lfo.connect(lg); lg.connect(lp.frequency);
    const oscs = [lfo];
    freqs.forEach(fq => [-7, 7].forEach(c => { const x = osc('sawtooth', fq, t, t + 3600); x.detune.value = c; x.connect(lp); oscs.push(x); }));
    lp.connect(a); a.connect(g);
    return {
      stop(at) { oscs.forEach(x => { try { x.stop(at); } catch { /* allerede stoppet */ } }); },
      bright(fq, at) { lp.frequency.setTargetAtTime(fq, at, 0.6); },
    };
  };

  let SCENES = {};

  // ---------- Effekter ----------
  let joinAt = 0, joinN = 0;
  const SFX = {
    join(at) { // en elev kom inn: små toner som klatrer oppover
      if (at - joinAt < 0.12) return;
      joinN = at - joinAt > 3 ? 0 : joinN + 1; joinAt = at;
      E.pluck(fx, at, deg(D4, 5 + (joinN % 8)), 0.32, 0.9);
    },
    go(at) { E.bowl(fx, at, f('D5'), 0.35); }, // spørsmålet starter
    tick(at, o) { E.wood(fx, at, 0.28, o?.last ? 1700 : 1300); }, // siste sekunder
    reveal(at) { // fasit
      E.bowl(fx, at, f('D4'), 0.45);
      ['D5', 'F5', 'A5', 'D6'].forEach((x, i) => E.pluck(fx, at + 0.08 * i, f(x), 0.3, 1.6));
    },
  };

  // ---------- Avspilling ----------
  const FADE = 1.4;
  let cur = null;
  const gone = []; // utfasede stemninger kobles fra når etterklangen har dødd ut
  const retire = (old, at, tau = FADE / 3) => {
    [old.out.dry.gain, old.out.wet.gain, old.out.echo.gain].forEach(p => {
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(at); else p.cancelScheduledValues(at);
      p.setTargetAtTime(0, at, tau);
    });
    old.drone?.stop(at + tau * 3 + 0.2);
    if (cleanup) gone.push([at + tau * 3 + 4, old.out]);
  };
  // «end»: spørsmålsmusikken spiller litt over et sekund til i samme tempo, avslutter med et slag, og så blir det stille.
  E.setScene = (name, opts = {}, at = ac.currentTime) => {
    if (cur && cur.name === name) { Object.assign(cur.opts, opts); return; }
    if (name === 'end' && cur?.def.outro) { cur.name = 'end'; cur.endAt = at + (cur.def.outroDelay ?? 1.1); return; }
    if (cur) retire(cur, at);
    cur = null;
    const def = SCENES[name];
    if (!def) return;
    const dry = gain(0), wet = gain(0), echo = gain(0);
    dry.connect(music); wet.connect(verb); echo.connect(echoIn);
    const fadeIn = name === 'podium' ? 0.05 : 1.2;
    [dry.gain, wet.gain, echo.gain].forEach(p => { p.setValueAtTime(0, at); p.linearRampToValueAtTime(1, at + fadeIn); });
    const s = { name, def, opts: { ...opts }, out: { dry, wet, echo }, n: 0, t: at + 0.05, q: new Map() };
    s.at = (n, fn) => { if (!s.q.has(n)) s.q.set(n, []); s.q.get(n).push(fn); };
    def.setup(s, s.t);
    cur = s;
  };
  // Bytt lydspor: det som spiller tones ut, og neste skjerm bruker det nye.
  E.useSoundtrack = id => { SCENES = (SOUNDTRACKS[id] || SOUNDTRACKS.jotunheimen)(E); if (cur) { retire(cur, ac.currentTime); cur = null; } };
  E.tension = (p, left) => { if (cur?.name === 'question') { cur.opts.p = p; cur.opts.left = left; } }; // left: sekunder igjen
  E.pump = (until, now = until - 1) => {
    while (gone.length && gone[0][0] < now) { const o = gone.shift()[1]; o.dry.disconnect(); o.wet.disconnect(); o.echo.disconnect(); }
    const s = cur;
    if (!s) return;
    if (s.t < now) s.t = now + 0.05; // fanen har sovet: hopp over i stedet for å spille alt på en gang
    while (s.t < until) {
      const sd = 30 / s.def.bpm(s);
      if (s.endAt && s.t >= s.endAt && (s.n % 2 === 0 || s.def.outroDelay === 0)) { s.def.outro(s, s.t); retire(s, s.t + 0.3, 0.35); cur = null; return; }
      (s.q.get(s.n) || []).forEach(fn => fn(s.t, sd));
      s.q.delete(s.n);
      s.def.step(s, s.n, s.t, sd);
      s.n++; s.t += sd;
    }
  };
  E.sfx = (name, opts, at = ac.currentTime + 0.02) => (SCENES.sfx?.[name] || SFX[name])?.(at, opts); // lydsporet kan ha egne effekter
  E.duck = on => music.gain.setTargetAtTime(on ? 0 : 1, ac.currentTime, on ? 0.12 : 0.6);
  E.volume = v => vol.gain.setTargetAtTime(v * v, ac.currentTime, 0.05);
  E.scene = () => cur?.name || null;
  E.useSoundtrack(soundtrack);
  return E;
}

// ---------- Lydspor ----------
// Hvert lydspor lager sine egne stemninger (lobby, question, calm, scoreboard, podium) av instrumentene i motoren.
// Nye lydspor legges til her og i SOUNDTRACKS i game.js (og får et navn i i18n.js).
const SOUNDTRACKS = {
  temple: whiteTiger, // Tempelet til den hvite tigeren: bambusfløyte, klimpret streng, tempeltromme og vindspill i D-moll-pentaton
  jotunheimen, // Jotunheimen: strykere, horn, harpe og pauker i romantisk, Grieg-aktig stil
  julekos, // Julekos på Karl Johan: jazzvals, bjelleklang, celesta, piano, kontrabass, messing og kor
  nordlys, // Nordlys over Barcode: lys synthwave/city-pop – el-piano, synthpute, ekko, trommemaskin, snø og nordlys
  none: () => ({}), // ingen musikk, bare lydeffekter
};

function whiteTiger(E) {
// ---------- Stemningene ----------
const flutePhrase = (s, n, notes, vel) => {
  let pos = n;
  notes.forEach(([d, len]) => {
    if (d !== null) {
      const fq = typeof d === 'string' ? f(d) : deg(D4, d), v = vel * (0.9 + rnd() * 0.2), grace = len >= 3 && rnd() < 0.3;
      s.at(pos, (t, sd) => {
        if (grace) E.flute(s.out, t - 0.075, fq * 2 ** (2 / 12), 0.06, v * 0.7);
        E.flute(s.out, t, fq, len * sd * 0.94, v);
      });
    }
    pos += len;
  });
  return pos;
};
const melody = (s, n, list, vel) => flutePhrase(s, n, list.map(([x, l]) => [x === 'r' ? null : x, l]), vel);

const LOBBY_PHRASES = [ // trinn i D-moll-pentatonen (0 = D4), lengde i åttedeler
  [[3, 2], [5, 2], [4, 1], [3, 1], [2, 2], [3, 6]],
  [[5, 3], [6, 1], [7, 2], [6, 1], [5, 1], [4, 2], [5, 6]],
  [[2, 2], [3, 1], [4, 1], [3, 4], [1, 2], [0, 6]],
  [[7, 4], [8, 2], [7, 1], [6, 1], [5, 2], [3, 2], [5, 8]],
  [[3, 1], [4, 1], [5, 2], [4, 2], [3, 2], [2, 2], [3, 2], [1, 4], [2, 6]],
  [[5, 2], [3, 2], [4, 3], [5, 1], [2, 8]],
];
const ARP = [0, 7, 12, 7, 0, 7, 12, 7];
const CAMP = seq(`A4:2 C5:2 D5:3 C5:1 A4:2 G4:2 F4:4 G4:2 A4:2 C5:2 D5:1 F5:1 D5:6 r:2
  F5:2 D5:2 C5:3 A4:1 C5:2 D5:2 A4:4 G4:2 A4:1 G4:1 F4:2 D4:2 F4:6 r:2`);
const SUMMIT = seq(`F#5:2 A5:2 B5:2 A5:2 F#5:3 E5:1 D5:4 E5:2 F#5:2 A5:2 E5:2 D5:2 B4:2 A4:4
  B4:2 D5:2 E5:3 F#5:1 A5:4 F#5:2 E5:2 D5:2 E5:1 D5:1 B4:2 A4:2 D5:8`);
const OSTINATO = [[-5, 0, -2, 0, -5, 1, -2, 0], [-6, -1, -3, -1, -6, 0, -3, -1], [-5, 0, -2, 0, -5, 1, -2, 0], [-4, 1, -2, 1, -4, 2, -1, 1]];

return {
  // Tempelporten: bordun, rolig klimpring, fløytefraser som kommer og går, vindspill.
  lobby: {
    bpm: () => 66,
    setup(s, t) { s.drone = E.drone(s.out, t, [f('D2'), f('A2')], 0.5); s.next = 12; s.order = []; },
    step(s, n, t) {
      const k = n % 8, root = [0, -1, 1, -3][(n >> 3) % 4];
      if (k === 0) E.pluck(s.out, t, deg(D3, root), 0.5, 2.4);
      if (k === 3 && rnd() < 0.75) E.pluck(s.out, t, deg(D3, root + 3), 0.32, 2);
      if (k === 5 && rnd() < 0.5) E.pluck(s.out, t, deg(D3, root + 5), 0.26, 2);
      if (k === 6 && rnd() < 0.3) E.pluck(s.out, t, deg(D3, root + 4), 0.2, 2);
      if (k === 0 && (n >> 3) % 2 === 0) E.drum(s.out, t, 0.32, 60);
      if (rnd() < 0.03) E.chimes(s.out, t, 0.1);
      if (n >= s.next) {
        if (!s.order.length) s.order = [0, 1, 2, 3, 4, 5].sort(() => rnd() - 0.5);
        s.next = flutePhrase(s, n, LOBBY_PHRASES[s.order.pop()], 0.55) + 6 + Math.floor(rnd() * 10);
      }
    },
  },
  // Klatringen: jevn klimprefigur og tromme. Tempo og lag øker når tiden renner ut (opts.p 0→1).
  question: {
    bpm: s => 86 + 40 * (s.opts.pre ? 0 : s.opts.p || 0) ** 1.4,
    setup(s, t) { s.drone = E.drone(s.out, t, [f('D2'), f('A2')], 0.4); },
    step(s, n, t) {
      const pre = s.opts.pre, p = pre ? 0 : Math.min(1, s.opts.p || 0), k = n % 8;
      const d = OSTINATO[(n >> 3) % 4][k];
      E.pluck(s.out, t, deg(D4, d), (k === 0 ? 0.5 : k % 2 ? 0.28 : 0.38) * (pre ? 0.75 : 1) * (1 + p * 0.3), 1.1);
      if (pre) return;
      if (p > 0.6 && k % 2 === 0) E.pluck(s.out, t, deg(D4, d + 5), 0.16 + p * 0.1, 0.7);
      const hits = p < 0.5 ? [0, 5] : p < 0.8 ? [0, 4, 5] : [0, 2, 4, 6, 7];
      if (hits.includes(k)) E.drum(s.out, t, (k === 0 ? 0.48 : 0.32) * (1 + p * 0.3), 66);
      if (p >= 0.35 && (k % 2 || p >= 0.7)) E.shaker(s.out, t, 0.1 + 0.2 * p);
      if (k === 0) s.drone.bright(320 + 900 * p, t);
      if (n % 32 === 16) flutePhrase(s, n, p < 0.7 ? [[3, 6], [2, 2], [3, 8]] : [[5, 3], [6, 1], [5, 4]], 0.4);
    },
    outro(s, t) { // siste slag når fasiten vises
      E.drum(s.out, t, 0.65, 58);
      [[D3 - 12, 0.4], [D3, 0.45], [D3 + 7, 0.35], [D4, 0.3]].forEach(([m, v]) => E.pluck(s.out, t, hz(m), v, 1.6));
    },
  },
  // Fasit og diskusjon: bare bordun og spredte toner.
  calm: {
    bpm: () => 60,
    setup(s, t) { s.drone = E.drone(s.out, t, [f('D2'), f('A2')], 0.35); },
    step(s, n, t) {
      const k = n % 8, root = [0, -1][(n >> 3) % 2];
      if (k === 0) E.pluck(s.out, t, deg(D3, root), 0.34, 2.6);
      if ((k === 3 || k === 6) && rnd() < 0.45) E.pluck(s.out, t, deg(D4, Math.floor(rnd() * 6)), 0.2, 2.2);
      if (rnd() < 0.02) E.chimes(s.out, t, 0.08);
    },
  },
  // Leirbålet: lysere (F-dur-pentaton), galopperende tromme og en fløytemelodi.
  scoreboard: {
    bpm: () => 92,
    setup(s) { s.next = 8; s.cycle = 0; },
    step(s, n, t) {
      const k = n % 8, root = ['F3', 'D3', 'G3', 'D3', 'F3', 'D3', 'C3', 'F3'][(n >> 3) % 8];
      E.pluck(s.out, t, hz(midi(root) + ARP[k]), k === 0 ? 0.42 : 0.26, 1.2);
      if (k === 0 || k === 3 || k === 4) E.drum(s.out, t, k === 0 ? 0.42 : 0.26, 72);
      if (k % 2) E.shaker(s.out, t, 0.1);
      if (n === s.next) {
        if (s.cycle < 2 || s.cycle % 2 === 0) melody(s, n, CAMP, 0.55);
        s.cycle++; s.next += 64;
      }
    },
  },
  // Toppen: trommevirvel mens fjellene reiser seg, fanfare når gullet er på plass, så en rolig seiersmelodi.
  podium: {
    bpm: () => 84,
    setup(s, t) {
      for (let x = 0.15; x < 2.75; x += 0.055) E.drum(s.out, t + x, 0.06 + 0.32 * (x / 2.75) ** 1.5, (x * 18) % 2 < 1 ? 74 : 82);
      s.drone = E.drone(s.out, t + 2.8, [f('D2'), f('A2')], 0.35);
      s.next = 32; s.cycle = 0;
    },
    step(s, n, t, sd) {
      if (n === 4) melody(s, n, seq('A4:1 D5:1 E5:1 F#5:1 A5:5 F#5:1 E5:1 F#5:1 D5:8'), 0.7);
      if (n === 8) {
        E.drum(s.out, t, 0.7, 60); E.bell(s.out, t, f('D6'), 0.25, 4);
        ['D3', 'A3', 'D4', 'F#4'].forEach(x => E.horn(s.out, t, f(x), sd * 8, 0.3));
      }
      if (n === 16) { E.drum(s.out, t, 0.5, 64); ['G2', 'D3', 'B3'].forEach(x => E.horn(s.out, t, f(x), sd * 4, 0.26)); }
      if (n === 20) { E.drum(s.out, t, 0.45, 64); ['A2', 'E3', 'C#4'].forEach(x => E.horn(s.out, t, f(x), sd * 4, 0.26)); }
      if (n === 24) { E.drum(s.out, t, 0.55, 60); ['D3', 'A3', 'D4'].forEach(x => E.horn(s.out, t, f(x), sd * 8, 0.24)); E.chimes(s.out, t, 0.12); }
      if (n < 32) return;
      const k = n % 8, root = ['D3', 'D3', 'A2', 'G2', 'G2', 'D3', 'A2', 'D3'][((n - 32) >> 3) % 8];
      E.pluck(s.out, t, hz(midi(root) + ARP[k]), k === 0 ? 0.36 : 0.22, 1.4);
      if (k === 0) E.drum(s.out, t, 0.3, 64);
      if (k === 4) E.drum(s.out, t, 0.18, 70);
      if (rnd() < 0.025) E.chimes(s.out, t, 0.1);
      if (n === s.next) {
        if (s.cycle < 2 || s.cycle % 2 === 0) melody(s, n, SUMMIT, 0.5);
        s.cycle++; s.next += 64;
      }
    },
  },
};
}

function jotunheimen(E) {
  const ch = str => str.split(' ').map(midi);
  const F = m => hz(m);
  // Spiller en melodi med valgt instrument; shift flytter den i halvtoner.
  const line = (s, n, list, play, vel, shift = 0) => {
    let pos = n;
    list.forEach(([x, l]) => {
      if (x !== 'r') { const fq = F(midi(x) + shift); s.at(pos, (t, sd) => play(s.out, t, fq, l * sd * 0.95, vel * (0.92 + rnd() * 0.16))); }
      pos += l;
    });
    return pos;
  };
  const violin = (o, t, fq, d, v) => E.violin(o, t, fq, d, v);
  const warm = (o, t, fq, d, v) => E.warmViolin(o, t, fq, d, v);
  const horn = (o, t, fq, d, v) => E.horn(o, t, fq, d, v);
  const flute = (o, t, fq, d, v) => E.flute(o, t, fq, d, v);
  const harp = (o, t, m, v = 0.24) => E.pluck(o, t, F(m), v, 2.6);
  const pizz = (o, t, m, v = 0.3) => E.pluck(o, t, F(m), v, 0.45);

  // Morgen over vidda (6/8): harpe, strykerakkorder og en melodi som går på omgang mellom fiolin, horn og fløyte.
  const DAWN_CH = ['E2 B2 E3 G#3 B3', 'C#3 G#3 C#4 E4', 'A2 E3 A3 C#4 E4', 'A2 E3 A3 C4 E4', 'G#2 E3 G#3 B3 E4', 'F#2 F#3 A3 C#4 E4', 'B2 F#3 A3 B3 D#4', 'E2 B2 E3 G#3 B3'].map(ch);
  const DAWN = seq(`G#4:2 B4:1 E5:3 D#5:1 E5:1 C#5:1 B4:3 A4:2 C#5:1 E5:3 E5:2 D5:1 C5:3
    B4:2 G#4:1 E4:3 F#4:1 G#4:1 A4:1 C#5:3 B4:3 A4:1 G#4:1 F#4:1 E4:6`);
  // Klatringen (e-moll): pizzicato som går fortere, pauker og hornrop.
  const CLIMB = [['E3', 'B3', 'G3', 'B3', 'E3', 'B3', 'G3', 'B3'], ['E3', 'B3', 'G3', 'B3', 'E3', 'C4', 'G3', 'B3'],
    ['C3', 'G3', 'E3', 'G3', 'C3', 'G3', 'E3', 'G3'], ['B2', 'F#3', 'D#3', 'F#3', 'B2', 'A3', 'F#3', 'D#3']].map(b => b.map(midi));
  const CLIMB_CH = ['E3 B3 G4', 'E3 B3 G4', 'C3 G3 E4', 'B2 F#3 D#4 A4'].map(ch);
  // Leirplassen (G-dur): spenstig pizzicato og en folketoneaktig melodi.
  const CAMP_CH = ['G2 D3 G3 B3', 'F#2 D3 A3 D4', 'E2 B2 G3 B3', 'C3 G3 C4 E4', 'G2 D3 G3 B3', 'A2 E3 A3 C4', 'D3 A3 D4 F#4', 'G2 D3 G3 B3'].map(ch);
  const CAMP = seq(`G4:2 B4:2 D5:3 B4:1 A4:2 F#4:2 D4:4 E4:2 G4:2 B4:2 A4:1 G4:1 E4:6 r:2
    D5:2 B4:2 G4:3 B4:1 A4:2 C5:2 E5:4 D5:2 C5:1 B4:1 A4:2 F#4:2 G4:6 r:2`);
  // Toppen (D-dur): fanfare og en bred hymne.
  const HYMN_CH = ['D3 A3 D4 F#4', 'B2 F#3 B3 D4', 'G2 D3 G3 B3', 'A2 E3 A3 C#4', 'F#2 D3 A3 D4', 'G2 D3 B3 E4', 'A2 E3 G3 C#4', 'D3 A3 D4 F#4'].map(ch);
  const HYMN = seq(`F#5:4 E5:2 D5:2 D5:3 C#5:1 B4:4 B4:2 D5:2 G5:3 F#5:1 E5:8
    F#5:3 E5:1 D5:2 A4:2 B4:2 D5:2 G5:4 F#5:2 E5:2 D5:2 C#5:2 D5:8`);
  const ARP6 = [1, 2, 3, 4, 3, 2];

  let joinAt = 0, joinN = 0;
  const JOIN = ch('E5 F#5 G#5 B5 C#6 E6 F#6 G#6');
  return {
    lobby: {
      bpm: () => 69,
      setup(s) { s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 6, bar = Math.floor(n / 6), c = DAWN_CH[bar < 2 ? 0 : (bar - 2) % 8];
        if (k === 0) { E.warmStrings(s.out, t, c.map(F), sd * 6, 0.13, 0.9); if (bar % 4 === 0) E.timpani(s.out, t, F(40), 0.22); }
        harp(s.out, t, c[ARP6[k] % c.length] + 12, k === 0 ? 0.26 : 0.18);
        if (bar >= 2 && (bar - 2) % 8 === 0 && k === 0) {
          const lead = [[warm, 0, 0.42], [horn, -12, 0.3], null, [flute, 12, 0.45], null][s.cycle++ % 5];
          if (lead) line(s, n, DAWN, lead[0], lead[2], lead[1]);
        }
      },
    },
    question: {
      bpm: s => 84 + 42 * (s.opts.pre ? 0 : s.opts.p || 0) ** 1.4,
      setup() {},
      step(s, n, t, sd) {
        const pre = s.opts.pre, p = pre ? 0 : Math.min(1, s.opts.p || 0), k = n % 8, b = (n >> 3) % 4;
        const m = CLIMB[b][k];
        pizz(s.out, t, m, (k === 0 ? 0.42 : k % 2 ? 0.24 : 0.32) * (pre ? 0.75 : 1) * (1 + p * 0.3));
        if (k === 0) E.strings(s.out, t, CLIMB_CH[b].map(F), sd * 8, 0.08 + p * 0.08, 0.5);
        if (pre) return;
        if (p > 0.6 && k % 2 === 0) pizz(s.out, t, m + 12, 0.14 + p * 0.1);
        const hits = p < 0.5 ? [0] : p < 0.8 ? [0, 4] : [0, 2, 4, 6, 7];
        if (hits.includes(k)) E.timpani(s.out, t, F(b === 3 ? 35 : 40), (k === 0 ? 0.42 : 0.28) * (1 + p * 0.3));
        if (n % 32 === 16) line(s, n, p < 0.7 ? seq('B3:3 E4:5') : seq('E4:2 G4:2 B4:4'), horn, 0.28);
      },
      outro(s, t) { // siste slag når fasiten vises
        E.timpani(s.out, t, F(40), 0.6);
        E.strings(s.out, t, ch('E2 E3 B3 E4 G4').map(F), 0.35, 0.22, 0.02);
      },
    },
    calm: {
      bpm: () => 54,
      setup() {},
      step(s, n, t, sd) {
        const k = n % 8, c = ['E3 B3 E4 G#4', 'A2 E3 A3 C#4 E4', 'C#3 G#3 C#4 E4', 'B2 F#3 B3 D#4'].map(ch)[(n >> 4) % 4];
        if (n % 16 === 0) E.warmStrings(s.out, t, c.map(F), sd * 16, 0.1, 1.5);
        if ((k === 3 || k === 6) && rnd() < 0.4) harp(s.out, t, c[1 + Math.floor(rnd() * (c.length - 1))] + 12, 0.16);
      },
    },
    scoreboard: {
      bpm: () => 96,
      setup(s) { s.next = 8; s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 8, bar = n >> 3, c = CAMP_CH[bar < 1 ? 0 : (bar - 1) % 8];
        pizz(s.out, t, k === 0 ? c[0] : c[[0, 2, 1, 3, 0, 2, 1, 3][k]] + 12, k === 0 ? 0.4 : 0.24);
        if (k === 0) { E.strings(s.out, t, c.slice(1).map(F), sd * 8, 0.08, 0.3); E.timpani(s.out, t, F(c[0] < 43 ? c[0] + 12 : c[0]), 0.28); }
        if (k === 4) E.timpani(s.out, t, F(38), 0.16);
        if (n === s.next) {
          if (s.cycle < 2 || s.cycle % 2 === 0) line(s, n, CAMP, s.cycle % 2 ? violin : horn, s.cycle % 2 ? 0.4 : 0.3);
          s.cycle++; s.next += 64;
        }
      },
    },
    podium: {
      bpm: () => 84,
      setup(s, t) {
        for (let x = 0.15; x < 2.75; x += 0.06) E.timpani(s.out, t + x, F(38), 0.05 + 0.3 * (x / 2.75) ** 1.5);
        E.warmStrings(s.out, t, ch('A2 E3 A3 C#4').map(F), 2.8, 0.12, 2.6);
        s.next = 32; s.cycle = 0;
      },
      step(s, n, t, sd) {
        if (n === 4) line(s, n, seq('A3:1 D4:1 F#4:1 A4:1'), horn, 0.34);
        if (n === 8) line(s, n, seq('D5:5 C#5:1 B4:1 C#5:1 D5:4 E5:4 F#5:8'), warm, 0.45);
        const fan = { 8: ['D3 A3 D4 F#4 A4', 'D4 F#4 A4', 38, 8], 16: ['G2 D3 B3 G4', 'G3 B3 D4', 0, 4], 20: ['A2 E3 C#4 A4', 'A3 C#4 E4', 33, 4], 24: ['D3 A3 D4 F#4', 'D4 F#4 A4', 38, 8] }[n];
        if (fan) {
          E.warmStrings(s.out, t, ch(fan[0]).map(F), sd * fan[3], 0.16, 0.12);
          ch(fan[1]).forEach(m => E.horn(s.out, t, F(m), sd * fan[3], 0.24));
          if (fan[2]) E.timpani(s.out, t, F(fan[2]), n === 8 ? 0.7 : 0.5);
          if (n === 8) E.bell(s.out, t, F(86), 0.22, 4);
        }
        if (n < 32) return;
        const k = n % 8, c = HYMN_CH[((n - 32) >> 3) % 8];
        if (k === 0) { E.warmStrings(s.out, t, c.map(F), sd * 8, 0.12, 0.7); E.timpani(s.out, t, F(c[0] < 43 ? c[0] + 12 : c[0]), 0.22); pizz(s.out, t, c[0], 0.32); }
        harp(s.out, t, c[[1, 2, 3, 2, 1, 2, 3, 2][k]] + 12, 0.16);
        if (n === s.next) {
          if (s.cycle < 2 || s.cycle % 2 === 0) line(s, n, HYMN, s.cycle % 2 ? horn : warm, s.cycle % 2 ? 0.3 : 0.42, s.cycle % 2 ? -12 : 0);
          s.cycle++; s.next += 64;
        }
      },
    },
    // Egne lydeffekter: harpe og klokkespill i stedet for tempelklokker.
    sfx: {
      join(at) {
        if (at - joinAt < 0.12) return;
        joinN = at - joinAt > 3 ? 0 : joinN + 1; joinAt = at;
        harp(E.fx, at, JOIN[joinN % JOIN.length], 0.3);
      },
      go(at) { E.bell(E.fx, at, F(76), 0.3, 3); E.strings(E.fx, at, ch('E3 B3 E4').map(F), 1.2, 0.08, 0.5); },
      reveal(at) {
        E.bell(E.fx, at, F(88), 0.25, 3.5);
        ch('E5 G#5 B5 E6').forEach((m, i) => harp(E.fx, at + 0.08 * i, m, 0.3));
      },
    },
  };
}

function julekos(E) {
  const ch = str => str.split(' ').map(midi);
  const F = m => hz(m);
  // Spiller en melodi; swing > 0 forsinker annenhver åttedel (jazzfølelse).
  const line = (s, n, list, play, vel, shift = 0, swing = 0) => {
    let pos = n;
    list.forEach(([x, l]) => {
      if (x !== 'r') {
        const fq = F(midi(x) + shift), odd = (pos - n) % 2;
        s.at(pos, (t, sd) => play(s.out, t + (odd ? sd * swing : 0), fq, l * sd * 0.92, vel * (0.92 + rnd() * 0.16)));
      }
      pos += l;
    });
    return pos;
  };
  const celesta = (o, t, fq, d, v) => E.celesta(o, t, fq, v);
  const piano = (o, t, fq, d, v) => E.piano(o, t, fq, d, v);
  const pianoCel = (o, t, fq, d, v) => { E.piano(o, t, fq, d, v); E.celesta(o, t, fq * 2, v * 0.5); };
  const mute = (o, t, fq, d, v) => E.mute(o, t, fq, d, v);
  const horn = (o, t, fq, d, v) => E.horn(o, t, fq, d, v);
  const hornCel = (o, t, fq, d, v) => { E.horn(o, t, fq, d, v); E.celesta(o, t, fq * 2, v * 0.6); };
  const pizz = (o, t, m, v = 0.3) => E.pluck(o, t, F(m), v, 0.45);
  const chord = (fn, o, t, notes, ...rest) => notes.forEach(m => fn(o, t, F(m), ...rest));

  // Tittelskjermen: jazzvals (3/4) i F-dur. Av og til spiller trompeten (med demper) første linje av «We Wish You a Merry Christmas».
  const WALTZ_CH = ['F2 A3 C4 E4', 'D2 F3 A3 C4', 'G2 F3 Bb3 D4', 'C2 E3 Bb3 D4', 'A2 G3 C4 E4', 'D2 F#3 C4 E4', 'G2 F3 Bb3 D4', 'C2 E3 Bb3 D4'].map(ch);
  const WALTZ_A = seq('A4:2 C5:2 E5:2 D5:4 C5:2 Bb4:2 D5:2 F5:2 E5:6 G5:2 E5:2 C5:2 F#5:3 E5:1 D5:2 D5:2 Bb4:2 G4:2 A4:2 G4:2 E4:2');
  const WALTZ_B = seq('F5:3 E5:1 C5:2 D5:3 C5:1 A4:2 Bb4:2 C5:2 D5:2 E5:3 D5:1 C5:2 E5:2 G5:2 E5:2 F#5:2 A5:2 F#5:2 G5:3 F5:1 D5:2 C5:6');
  const WISH = seq('r:4 C5:2 F5:2 F5:1 G5:1 F5:1 E5:1 D5:2 D5:2 D5:2 G5:2 G5:1 A5:1 G5:1 F5:1 E5:2 C5:2 C5:2 r:18');
  // Julehandelen (G-dur): sleden galopperer – pizzicato, bjeller og hovslag.
  const SHOP_CH = ['G2 B3 D4 G4', 'E2 B3 E4 G4', 'A2 C4 E4 G4', 'D2 C4 F#4 A4'].map(ch);
  // Gaveinnpakning (C-dur, swing): pianotrio med celesta og bjeller.
  const GIFT_CH = ['E3 G3 B3', 'G3 C#4 E4', 'F3 A3 C4', 'F3 B3 D4', 'G3 B3 D4', 'G3 C#4 E4', 'F3 A3 C4', 'E3 A3 C4'].map(ch);
  const WALK = [['C2', 'E2', 'G2', 'A2'], ['A2', 'G2', 'E2', 'C#2'], ['D2', 'F2', 'A2', 'C3'], ['G2', 'F2', 'D2', 'B1'],
    ['E2', 'G2', 'B2', 'D3'], ['A2', 'C#3', 'E3', 'G2'], ['D2', 'F2', 'G2', 'B1'], ['C2', 'G2', 'C3', 'G2']].map(b => b.map(midi));
  const GIFT = seq(`E5:1 G5:1 A5:1 G5:1 E5:2 C5:2 C#5:1 E5:1 G5:1 E5:1 A5:4 F5:1 E5:1 D5:1 C5:1 A4:2 D5:2 B4:2 D5:2 F5:2 G5:2
    E5:1 G5:1 B5:1 G5:1 E5:2 D5:2 C#5:2 E5:1 G5:1 A5:4 F5:2 A5:2 G5:2 F5:2 E5:2 D5:1 C5:1 C5:4`);
  // Julekvelden (D-dur): fanfaren åpner med første linje av «Joy to the World», så en varm, salmeaktig melodi.
  const JOY = seq('D5:3 C#5:1 B4:2 A4:3 G4:1 F#4:2 E4:2 D4:4');
  const EVE_CH = ['D3 A3 D4 F#4', 'B2 F#3 B3 D4', 'G2 D3 G3 B3', 'A2 E3 A3 C#4', 'F#2 D3 A3 D4', 'G2 D3 B3 D4', 'E2 G3 B3 D4', 'D3 A3 D4 F#4'].map(ch);
  const EVE = seq(`A4:2 D5:2 F#5:3 E5:1 D5:2 B4:2 F#5:4 G5:2 F#5:2 E5:2 D5:2 E5:6 r:2
    F#5:2 A5:2 B5:3 A5:1 G5:2 B5:2 D6:4 E5:2 G5:2 F#5:2 E5:2 D5:6 r:2`);
  let joinAt = 0, joinN = 0, tickN = 0;
  const JOIN = ch('G5 A5 B5 D6 E6 G6 A6 B6');

  return {
    lobby: {
      bpm: () => 132,
      setup(s) { s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 6, bar = Math.floor(n / 6), c = WALTZ_CH[bar < 2 ? 0 : (bar - 2) % 8];
        if (k === 0) E.upright(s.out, t, F(c[0]), sd * 3.6, 0.38);
        if (k === 4) E.upright(s.out, t, F(c[0] + 7), sd * 1.8, 0.3);
        if (k === 2 || k === 4) chord(E.piano, s.out, t, c.slice(1), sd * 1.4, 0.08);
        if (k === 0) { E.brush(s.out, t, 0.07, true); E.kick(s.out, t, 0.16); }
        if (k === 2 || k === 4) E.brush(s.out, t, 0.06);
        if (k === 5) E.brush(s.out, t, 0.03);
        if (k % 2 === 0) E.sleigh(s.out, t, 0.035);
        if (rnd() < 0.02) E.celesta(s.out, t, F(pick(ch('C6 D6 F6 G6 A6 C7'))), 0.08);
        if (bar >= 2 && (bar - 2) % 8 === 0 && k === 0) {
          const lead = [[WALTZ_A, celesta, 0.28, 12], [WALTZ_B, piano, 0.22, 0], [WISH, mute, 0.22, 0], null][s.cycle++ % 4];
          if (lead) line(s, n, lead[0], lead[1], lead[2], lead[3]);
        }
      },
    },
    question: {
      bpm: s => 118 + 48 * (s.opts.pre ? 0 : s.opts.p || 0) ** 1.3,
      outroDelay: 0, // «ta-da» med en gang fasiten vises
      setup() {},
      step(s, n, t, sd) {
        const pre = s.opts.pre, p = pre ? 0 : Math.min(1, s.opts.p || 0), left = pre ? 99 : s.opts.left ?? 99;
        const k = n % 8, c = SHOP_CH[(n >> 3) % 4], f = pre ? 0.75 : 1;
        if (k === 0) pizz(s.out, t, c[0], 0.55 * f);
        if (k === 4) pizz(s.out, t, c[0] + 7, 0.48 * f);
        if (k === 2 || k === 6) c.slice(1).forEach(m => pizz(s.out, t, m, 0.2 * f));
        if (k % 4 === 0) E.sleigh(s.out, t, 0.05);
        if (pre) return;
        if (k % 2 === 0) E.wood(s.out, t, 0.16, k % 4 ? 1050 : 820); // hovslag
        E.sleigh(s.out, t, 0.06 + 0.06 * p);
        if (p >= 0.5) E.sleigh(s.out, t + sd / 2, 0.04 + 0.04 * p);
        if ((p >= 0.4 && k === 6) || (p >= 0.7 && k === 3)) chord(E.horn, s.out, t, c.slice(1), sd * 0.5, 0.08 + 0.08 * p);
        if (p >= 0.6 && (k === 2 || k === 6)) E.snare(s.out, t, 0.1 + 0.08 * p);
        if (n % 32 === 16 && p < 0.8) line(s, n, seq('D6:1 B5:1 G5:2'), celesta, 0.22);
        // Crescendo de siste sekundene: strykere i tremolo, trommevirvel og et glissando på celesta.
        if (left <= 4 && !s.rose) { s.rose = true; E.tremolo(s.out, t, ch('D3 A3 C4 F#4 A4').map(F), Math.max(0.5, left), 0.22); }
        if (left <= 2) [0, sd / 2].forEach(d => E.snare(s.out, t + d, 0.08 + 0.3 * Math.min(1, 1 - left / 2)));
        if (left <= 0.9 && !s.gliss) { s.gliss = true; ch('G5 A5 B5 C6 D6 E6 F#6 G6').forEach((m, i) => E.celesta(s.out, t + i * 0.07, F(m), 0.18)); }
      },
      outro(s, t) { // «ta-da»: messing, pauke, cymbal og bjeller
        chord(E.horn, s.out, t, ch('G3 B3 D4 G4'), 1.2, 0.3);
        E.timpani(s.out, t, F(43), 0.5); E.crash(s.out, t, 0.22); E.sleigh(s.out, t, 0.2);
        E.celesta(s.out, t, F(91), 0.3);
      },
    },
    calm: {
      bpm: () => 66,
      setup() {},
      step(s, n, t, sd) {
        const k = n % 8, c = ['F3 A3 C4 E4', 'Bb2 F3 A3 D4'].map(ch)[(n >> 4) % 2];
        if (n % 16 === 0) E.choir(s.out, t, c.map(F), sd * 16, 0.06, 1.5);
        if ((k === 3 || k === 6) && rnd() < 0.35) E.celesta(s.out, t, F(pick(c) + 24), 0.14);
        if (rnd() < 0.02) E.sleigh(s.out, t, 0.04);
      },
    },
    scoreboard: {
      bpm: () => 132,
      setup(s) { s.next = 8; s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 8, bar = n >> 3, b = bar < 1 ? 0 : (bar - 1) % 8, c = GIFT_CH[b], sw = k % 2 ? sd * 0.33 : 0;
        if (k % 2 === 0) E.upright(s.out, t, F(WALK[b][k / 2]), sd * 1.7, 0.36);
        if (k === 0) chord(E.piano, s.out, t, c, sd * 1.2, 0.1);
        if (k === 3) chord(E.piano, s.out, t + sw, c, sd * 0.8, 0.09);
        if (k % 2 === 0) E.brush(s.out, t, 0.06);
        if (k === 3 || k === 7) E.brush(s.out, t + sw, 0.04);
        if (k === 0) E.kick(s.out, t, 0.16);
        if (k === 2 || k === 6) E.sleigh(s.out, t, 0.05);
        if (n === s.next) {
          if (s.cycle < 2 || s.cycle % 2 === 0) line(s, n, GIFT, s.cycle % 2 ? celesta : pianoCel, s.cycle % 2 ? 0.28 : 0.2, s.cycle % 2 ? 12 : 0, 0.33);
          s.cycle++; s.next += 64;
        }
      },
    },
    podium: {
      bpm: () => 84,
      setup(s, t) {
        for (let x = 0.2; x < 2.8; x += 0.06) E.snare(s.out, t + x, 0.03 + 0.22 * ((x - 0.2) / 2.6) ** 1.5);
        E.tremolo(s.out, t, ch('A2 E3 A3 C#4 G4').map(F), 2.8, 0.18);
        s.cycle = 0;
      },
      step(s, n, t, sd) {
        if (n === 8) {
          line(s, n, JOY, hornCel, 0.34);
          chord(E.horn, s.out, t, ch('D3 A3 F#4'), sd * 6, 0.16);
          E.choir(s.out, t, ch('D3 A3 D4 F#4').map(F), sd * 6, 0.1, 0.1);
          E.timpani(s.out, t, F(38), 0.6); E.crash(s.out, t, 0.22); E.sleigh(s.out, t, 0.2);
          E.bell(s.out, t, F(74), 0.22, 6); E.bell(s.out, t, F(62), 0.18, 7); // kirkeklokker
        }
        if (n === 14) { chord(E.horn, s.out, t, ch('G3 B3 D4'), sd * 4, 0.14); E.choir(s.out, t, ch('G2 D3 G3 B3').map(F), sd * 4, 0.09, 0.1); }
        if (n === 18) { chord(E.horn, s.out, t, ch('A2 E3 G3 C#4'), sd * 4, 0.14); E.choir(s.out, t, ch('A2 E3 G3 C#4').map(F), sd * 4, 0.09, 0.1); }
        if (n === 22) {
          chord(E.horn, s.out, t, ch('D3 A3 D4 F#4'), sd * 10, 0.16);
          E.choir(s.out, t, ch('D3 A3 D4 F#4').map(F), sd * 10, 0.1, 0.2);
          E.timpani(s.out, t, F(38), 0.5); E.bell(s.out, t, F(74), 0.2, 6); E.sleigh(s.out, t, 0.15);
        }
        if (n < 32) return;
        const m = n - 32, k = m % 8, bar = m >> 3, cyc = bar >> 3, full = cyc < 2;
        const c = bar % 8 === 6 && k >= 4 ? ch('A2 E3 G3 C#4') : EVE_CH[bar % 8];
        if (k === 0 || (bar % 8 === 6 && k === 4)) E.choir(s.out, t, c.slice(1).map(F), sd * (bar % 8 === 6 ? 4 : 8), full ? 0.09 : 0.06, 0.4);
        if (k === 0) E.upright(s.out, t, F(c[0]), sd * 3.6, 0.36);
        if (k === 4) E.upright(s.out, t, F(c[0] + 7), sd * 3.6, 0.3);
        if (full) E.celesta(s.out, t, F(c[[1, 2, 3, 2][k % 4]] + 12), 0.07);
        if (k === 0 || k === 4) E.sleigh(s.out, t, full ? 0.04 : 0.025);
        if (k === 0 && bar % 4 === 0) E.bell(s.out, t, F(62), 0.1, 6);
        if (k === 0 && bar % 8 === 0) {
          const lead = cyc === 0 ? [pianoCel, 0.22, 0] : cyc === 1 ? [horn, 0.26, -12] : cyc % 2 === 0 ? [celesta, 0.25, 12] : null;
          if (lead) line(s, n, EVE, lead[0], lead[1], lead[2]);
        }
      },
    },
    sfx: {
      join(at) { // bjelleklang og en liten celestatone som klatrer for hver ny elev
        if (at - joinAt < 0.15) return;
        joinN = at - joinAt > 3 ? 0 : joinN + 1; joinAt = at;
        E.sleigh(E.fx, at, 0.1);
        E.celesta(E.fx, at, F(JOIN[joinN % JOIN.length]), 0.16);
      },
      go(at) { E.celesta(E.fx, at, F(79), 0.2); E.celesta(E.fx, at + 0.09, F(86), 0.2); },
      tick(at) { E.wood(E.fx, at, 0.22, tickN++ % 2 ? 1500 : 1900); }, // tikk-takk
      reveal(at) {
        ch('G5 B5 D6 G6').forEach((m, i) => E.celesta(E.fx, at + 0.07 * i, F(m), 0.25));
        E.bell(E.fx, at, F(91), 0.12, 3); E.sleigh(E.fx, at, 0.12);
      },
    },
  };
}

function nordlys(E) {
  const ch = str => str.split(' ').map(midi);
  const F = m => hz(m);
  const line = (s, n, list, play, vel, shift = 0) => {
    let pos = n;
    list.forEach(([x, l]) => {
      if (x !== 'r') { const fq = F(midi(x) + shift); s.at(pos, (t, sd) => play(s.out, t, fq, l * sd * 0.92, vel * (0.92 + rnd() * 0.16))); }
      pos += l;
    });
    return pos;
  };
  const ep = (o, t, fq, d, v) => E.ep(o, t, fq, d, v);
  const glass = (o, t, fq, d, v) => E.glass(o, t, fq, d, v);
  const both = (o, t, fq, d, v) => { E.ep(o, t, fq, d, v); E.glass(o, t, fq * 2, d, v * 0.45); };
  const upper = c => c.slice(1).map(m => m + 12);
  const flake = (s, t) => E.bell(s.out, t, F(pick(ch('C6 D6 F6 G6 A6 C7'))), 0.05, 2.2); // snøfnugg

  // Tittelskjermen: Bjørvika en vinterkveld. «Royal road»-akkorder (IV–V–iii–vi) i F-dur, som i japansk city-pop.
  const EVE_CH = ['Bb2 F3 A3 D4', 'C3 G3 Bb3 E4', 'A2 G3 C4 E4', 'D3 F3 A3 C4', 'Bb2 F3 A3 D4', 'C3 G3 Bb3 E4', 'F2 E3 A3 C4 G4', 'F2 C4 F4 A4'].map(ch);
  const EVE = seq(`r:1 A4:1 C5:1 D5:1 F5:2 E5:1 D5:1 E5:3 D5:1 C5:2 G4:2 r:1 E5:1 G5:1 E5:1 D5:2 C5:2 D5:2 C5:1 A4:1 C5:4
    r:1 A4:1 C5:1 D5:1 F5:2 A5:2 G5:3 F5:1 E5:2 C5:2 E5:2 F5:2 G5:1 A5:1 G5:2 F5:6 r:2`);
  // Rushtid (d-moll, i–VI–III–VII): går fortere og bygger seg opp mot slutten.
  const RUSH_CH = ['D2 A3 D4 F4', 'Bb1 F3 Bb3 D4', 'F2 A3 C4 F4', 'C2 G3 C4 E4'].map(ch);
  // Heisene (G-dur): akkordene klatrer trinnvis oppover, som en heis.
  const LIFT_CH = ['G2 F#3 B3 D4', 'A2 G3 C4 E4', 'B2 A3 D4 F#4', 'C3 B3 E4 G4', 'A2 G3 C4 E4', 'B2 A3 D4 F#4', 'C3 B3 E4 G4', 'D3 C4 F#4 A4'].map(ch);
  const LIFT = seq(`r:1 B4:1 D5:1 F#5:1 A5:2 G5:2 r:1 C5:1 E5:1 G5:1 B5:2 A5:2 r:1 D5:1 F#5:1 A5:1 B5:4 C6:2 B5:1 G5:1 E5:4
    r:1 A4:1 C5:1 E5:1 G5:2 E5:2 r:1 B4:1 D5:1 F#5:1 A5:2 F#5:2 G5:2 E5:1 G5:1 B5:2 C6:2 D6:6 r:2`);
  // Skylinen (C-dur): stor, lys hymne når gulltårnet er oppe.
  const SKY_CH = ['F2 E3 A3 C4', 'G2 D3 G3 B3', 'E2 D3 G3 B3', 'A2 E3 A3 C4', 'F2 E3 A3 C4', 'G2 D3 G3 B3', 'C3 G3 C4 E4', 'C3 G3 C4 E4'].map(ch);
  const SKY = seq(`E5:2 F5:1 G5:1 A5:2 G5:2 G5:2 F5:1 E5:1 D5:4 E5:2 G5:1 B5:1 B5:2 A5:2 A5:3 G5:1 E5:4
    F5:1 G5:1 A5:2 C6:2 B5:1 A5:1 B5:3 A5:1 G5:2 D5:2 E5:2 G5:2 C6:4 C6:6 r:2`);
  const SKY_AT = 10; // første slag kommer når gulltårnet er nesten oppe
  let joinAt = 0, joinN = 0;
  const JOIN = ch('C5 D5 F5 G5 A5 C6 D6 F6');

  return {
    lobby: {
      bpm: () => 100,
      setup(s, t) { E.echoTime(0.45); s.drone = E.snow(s.out, t, 0.12); s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 8, bar = n >> 3, c = EVE_CH[bar < 2 ? 7 : (bar - 2) % 8], up = upper(c);
        if (k === 0) {
          E.pad(s.out, t, c.slice(1).map(F), sd * 8, 0.1, 0.9);
          if (bar % 2 === 0) E.shimmer(s.out, t, c.slice(1).map(m => F(m + 24)), sd * 14, 0.04);
        }
        if (k % 2 === 0) E.bass(s.out, t, F(c[0] + (k % 4 ? 12 : 0)), sd * 1.6, 0.24);
        E.arp(s.out, t, F(up[[0, 1, 2, 3, 2, 1, 0, 1][k] % up.length]), 0.13, 1800);
        if (k === 0 || k === 4) E.kick(s.out, t, 0.3);
        if (k % 2) E.hat(s.out, t, 0.06);
        if (rnd() < 0.03) flake(s, t);
        if (bar >= 2 && (bar - 2) % 8 === 0 && k === 0) {
          const lead = [ep, null, glass, null][s.cycle++ % 4];
          if (lead) line(s, n, EVE, lead, lead === ep ? 0.32 : 0.26);
        }
      },
    },
    question: {
      bpm: s => 104 + 40 * (s.opts.pre ? 0 : s.opts.p || 0) ** 1.3,
      outroDelay: 0, // det store slaget kommer med en gang fasiten vises
      setup(s, t) { E.echoTime(0.43); s.drone = E.snow(s.out, t, 0.07); },
      step(s, n, t, sd) {
        const pre = s.opts.pre, p = pre ? 0 : Math.min(1, s.opts.p || 0), left = pre ? 99 : s.opts.left ?? 99;
        const k = n % 8, c = RUSH_CH[(n >> 3) % 4], up = upper(c);
        if (k === 0) E.pad(s.out, t, c.slice(1).map(F), sd * 8, 0.06 + p * 0.1, 0.3);
        const bright = 1400 + 3600 * p, av = 0.12 + 0.1 * p;
        E.arp(s.out, t, F(up[(2 * k) % up.length]), av, bright);
        if (!pre) E.arp(s.out, t + sd / 2, F(up[(2 * k + 1) % up.length] + (p > 0.75 ? 12 : 0)), av * 0.85, bright);
        if (pre) return;
        E.bass(s.out, t, F(c[0] + (k % 2 ? 12 : 0)), sd * 0.8, 0.3);
        if (p < 0.3 ? k % 4 === 0 : k % 2 === 0) E.kick(s.out, t, 0.42);
        if (k % 2) E.hat(s.out, t, 0.06 + 0.08 * p, p >= 0.75);
        if (p >= 0.5) E.hat(s.out, t + sd / 2, 0.035 + 0.04 * p);
        if (p >= 0.5 && (k === 2 || k === 6)) E.clap(s.out, t, 0.2 + 0.1 * p);
        if (n % 32 === 16 && p < 0.8) line(s, n, seq('A4:2 D5:2 F5:4'), glass, 0.2);
        // De siste sekundene: et stigende sus og en trommevirvel som bygger seg opp.
        if (left <= 4 && !s.rose) { s.rose = true; E.riser(s.out, t, Math.max(0.5, left), 0.5); }
        if (left <= 2) [0, sd / 2].forEach(d => E.clap(s.out, t + d, 0.12 + 0.35 * Math.min(1, 1 - left / 2)));
      },
      outro(s, t) { // det store slaget: tromme, cymbal og en lys akkord
        E.kick(s.out, t, 0.8); E.crash(s.out, t, 0.45);
        E.bass(s.out, t, F(38), 1.2, 0.4);
        ch('F4 A4 C5 E5').forEach(m => E.ep(s.out, t, F(m), 1.4, 0.28));
        E.pad(s.out, t, ch('F3 C4 A4').map(F), 0.6, 0.12, 0.02);
      },
    },
    calm: {
      bpm: () => 70,
      setup(s, t) { E.echoTime(0.64); s.drone = E.snow(s.out, t, 0.1); },
      step(s, n, t, sd) {
        const k = n % 8, c = ['F2 E3 A3 C4 G4', 'Bb2 F3 A3 D4'].map(ch)[(n >> 4) % 2];
        if (n % 16 === 0) { E.pad(s.out, t, c.slice(1).map(F), sd * 16, 0.09, 1.5); E.shimmer(s.out, t, c.slice(1).map(m => F(m + 24)), sd * 16, 0.035); }
        if ((k === 3 || k === 6) && rnd() < 0.35) E.ep(s.out, t, F(pick(upper(c))), 1.5, 0.12);
        if (rnd() < 0.025) flake(s, t);
      },
    },
    scoreboard: {
      bpm: () => 112,
      setup(s, t) { E.echoTime(0.4); s.next = 8; s.cycle = 0; },
      step(s, n, t, sd) {
        const k = n % 8, bar = n >> 3, c = LIFT_CH[bar < 1 ? 0 : (bar - 1) % 8], up = upper(c);
        if (k === 0 || k === 3 || k === 4) E.kick(s.out, t, k === 0 ? 0.4 : 0.28);
        if (k === 2 || k === 6) E.clap(s.out, t, 0.18);
        if (k % 2) E.hat(s.out, t, 0.07);
        E.hat(s.out, t + sd / 2, 0.03);
        const b = { 0: 0, 3: 12, 4: 0, 6: 7, 7: 12 }[k];
        if (b !== undefined) E.bass(s.out, t, F(c[0] + b), sd * 0.7, 0.28);
        if (k === 1 || k === 5) c.slice(1).forEach(m => E.ep(s.out, t, F(m + 12), sd * 0.7, 0.1));
        if (k === 0) E.pad(s.out, t, c.slice(1).map(F), sd * 8, 0.05, 0.2);
        if (n === s.next) {
          if (s.cycle < 2 || s.cycle % 2 === 0) { line(s, n, LIFT, ep, 0.3); s.at(n + 56, tt => E.ding(s.out, tt, F(86), 0.14)); }
          s.cycle++; s.next += 64;
        }
      },
    },
    podium: {
      bpm: () => 104,
      setup(s, t) {
        E.echoTime(0.43);
        s.drone = E.snow(s.out, t, 0.08);
        E.riser(s.out, t + 0.1, 2.78, 0.3);
        E.pad(s.out, t, ch('G2 D3 G3 C4').map(F), 2.8, 0.1, 2.4);
        for (let x = 1.2; x < 2.86; x += 0.072) E.clap(s.out, t + x, 0.05 + 0.22 * ((x - 1.2) / 1.66) ** 1.5);
      },
      step(s, n, t, sd) {
        if (n < SKY_AT) return;
        const m = n - SKY_AT, k = m % 8, bar = m >> 3, cyc = Math.floor(bar / 8), full = cyc < 2, c = SKY_CH[bar % 8], up = upper(c);
        if (m === 0) { E.crash(s.out, t, 0.35); E.bell(s.out, t, F(84), 0.18, 4); }
        if (k === 0) {
          E.pad(s.out, t, c.slice(1).map(F), sd * 8, full ? 0.12 : 0.08, 0.2);
          if (bar % 2 === 0) E.shimmer(s.out, t, c.slice(1).map(x => F(x + 24)), sd * 14, 0.04);
        }
        E.bass(s.out, t, F(c[0] + (k % 2 ? 12 : 0)), sd * 0.8, full ? 0.3 : 0.2);
        E.arp(s.out, t, F(up[(2 * k) % up.length]), 0.12, full ? 3000 : 1800);
        if (full) E.arp(s.out, t + sd / 2, F(up[(2 * k + 1) % up.length]), 0.1, 3000);
        if (full ? k % 2 === 0 : k % 4 === 0) E.kick(s.out, t, 0.42);
        if (full && (k === 2 || k === 6)) E.clap(s.out, t, 0.2);
        if (k % 2) E.hat(s.out, t, 0.07);
        if (rnd() < 0.02) flake(s, t);
        if (k === 0 && bar % 8 === 0) {
          const lead = cyc === 0 ? both : cyc === 1 ? glass : cyc % 2 === 0 ? ep : null;
          if (lead) line(s, n, SKY, lead, lead === glass ? 0.26 : 0.3);
        }
      },
    },
    sfx: {
      join(at) { // heisklokke: en myk «ding», tonen klatrer for hver ny elev
        if (at - joinAt < 0.15) return;
        joinN = at - joinAt > 3 ? 0 : joinN + 1; joinAt = at;
        E.ding(E.fx, at, F(JOIN[joinN % JOIN.length]), 0.18);
      },
      go(at) { E.shimmer(E.fx, at, ch('F5 A5 C6 E6').map(F), 1.4, 0.035); E.ding(E.fx, at, F(77), 0.14); },
      tick(at, o) { E.blip(E.fx, at, o?.last ? 1760 : 1320, 0.18); },
      reveal(at) {
        E.bell(E.fx, at, F(89), 0.2, 3);
        ch('F5 A5 C6 E6').forEach((m, i) => E.ep(E.fx, at + 0.07 * i, F(m), 0.8, 0.22));
      },
    },
  };
}

function impulse(ac, sec) { // etterklang som i en steinhall
  const sr = ac.sampleRate, len = Math.floor(sr * sec), b = ac.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / sr;
      lp += (rnd() * 2 - 1 - lp) * 0.35;
      d[i] = lp * Math.exp(-x * 2.2) * Math.min(1, x / 0.015);
    }
  }
  return b;
}

// ---------- Storskjermen: på som standard, lavt volum, husker valget ----------
const KEY = 'kwest-sound';
const DEFAULT_VOL = 0.5;
let cfg = { muted: false, vol: DEFAULT_VOL };
try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* ingen lagring */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ingen lagring */ } };

let ac = null, eng = null, timer = null, track = 'jotunheimen';
let want = { name: null, opts: {} };
const playing = new Set();
const running = () => ac && ac.state === 'running';

function boot() {
  if (ac) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { ac = new AC({ latencyHint: 'playback' }); } catch { return; }
  eng = createEngine(ac, { soundtrack: track });
  eng.volume(cfg.vol);
  ac.onstatechange = () => { if (running()) { eng.setScene(want.name, want.opts); } refreshButton(); };
  timer = setInterval(() => { if (running()) eng.pump(ac.currentTime + 0.35, ac.currentTime); }, 60);
  if (cfg.muted) ac.suspend().catch(() => {}); else ac.resume().catch(() => {});
  // Nettlesere slipper ikke lyd ut før noen har klikket på siden.
  const unlock = () => { if (!cfg.muted && ac.state !== 'running') ac.resume().catch(() => {}); };
  ['pointerdown', 'keydown'].forEach(e => document.addEventListener(e, unlock, true));
  // Spørsmålets egen lyd/video får plassen: musikken trekker seg unna mens den spiller.
  document.addEventListener('play', e => { if (e.target instanceof HTMLMediaElement) { playing.add(e.target); eng.duck(true); } }, true);
  ['pause', 'ended', 'emptied'].forEach(ev => document.addEventListener(ev, e => {
    if (!playing.delete(e.target)) return;
    if (![...playing].some(m => !m.paused && m.isConnected)) { playing.clear(); eng.duck(false); }
  }, true));
}

export const sound = {
  // Velg lydspor (fra kwestets innstillinger).
  use(id) { if (id === track) return; track = id; eng?.useSoundtrack(id); },
  scene(name, opts = {}) {
    if (want.name === name) Object.assign(want.opts, opts); else want = { name, opts: { ...opts } };
    boot();
    if (running()) eng.setScene(want.name, want.opts);
  },
  tension(p, left) { want.opts.p = p; want.opts.left = left; if (running()) eng.tension(p, left); },
  sfx(name, opts) { if (running()) eng.sfx(name, opts); },
  // Knapp og volumglidebryter til topplinjen.
  controls() {
    boot();
    const btn = h('button', { class: 'icon-btn sound-btn', onclick: toggle });
    const range = h('input', { type: 'range', class: 'sound-vol', min: '0', max: '1', step: '0.05', value: String(cfg.vol), 'aria-label': t('host.volume'), title: t('host.volume') });
    range.addEventListener('input', () => {
      cfg.vol = +range.value; save();
      eng?.volume(cfg.vol);
      if (cfg.muted && cfg.vol > 0) toggle();
    });
    const wrap = h('span', { class: 'sound-ctl' }, btn, range);
    refreshButton(wrap);
    return wrap;
  },
};

function toggle() {
  if (!ac) return;
  if (ac.state !== 'running' && !cfg.muted) { ac.resume().catch(() => {}); return; } // første klikk: slå på
  cfg.muted = !cfg.muted; save();
  if (cfg.muted) ac.suspend().catch(() => {}); else ac.resume().catch(() => {});
  refreshButton();
}

function refreshButton(root = document) {
  const btn = root.querySelector?.('.sound-btn');
  if (!btn) return;
  const on = !cfg.muted, waiting = on && !running();
  btn.replaceChildren(icon(on ? 'sound' : 'mute', 20));
  btn.classList.toggle('off', !on);
  btn.classList.toggle('waiting', waiting);
  const label = waiting ? t('host.soundWaiting') : on ? t('host.soundOff') : t('host.soundOn');
  btn.title = label; btn.setAttribute('aria-label', label); btn.setAttribute('aria-pressed', String(on));
}
