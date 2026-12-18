// Alt som snakker med databasen og sanntidskanalen.
// To varianter med likt grensesnitt: Supabase (ekte) og demo (bare i denne nettleseren).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { uid } from './util.js';

const LIST_COLS = 'id,title,description,owner,question_count,created_at,updated_at,profiles(name,email)';

function supabaseBackend() {
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const ok = ({ data, error }) => { if (error) throw error; return data; };

  async function profile(userId) {
    return ok(await client.from('profiles').select('*').eq('id', userId).maybeSingle());
  }

  return {
    mode: 'supabase',
    async session() {
      const { data } = await client.auth.getSession();
      const user = data.session?.user;
      if (!user) return null;
      return { user: { id: user.id, email: user.email }, profile: await profile(user.id) };
    },
    async signIn(email, password) {
      ok(await client.auth.signInWithPassword({ email, password }));
    },
    async signUp(email, password, name) {
      const data = ok(await client.auth.signUp({ email, password, options: { data: { name } } }));
      // Hvis e-postbekreftelse er slått på i Supabase, finnes ingen innlogging ennå.
      return { needsConfirm: !data.session };
    },
    async signOut() { await client.auth.signOut(); },
    async resetPassword(email) {
      ok(await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
    },
    async updatePassword(password) { ok(await client.auth.updateUser({ password })); },
    onAuth(cb) { client.auth.onAuthStateChange((event) => cb(event)); },

    // «Privat» og «deling» krever nye kolonner i databasen. Finnes de ikke ennå, virker alt annet som før.
    hasPrivate: true,
    hasEditors: true,
    hasLabels: true,
    async listQuizzes() {
      const cols = () => (this.hasLabels ? LIST_COLS + ',labels:data->labels' : LIST_COLS) + (this.hasPrivate ? ',is_private' : '') + (this.hasEditors ? ',editors' : '');
      const get = () => client.from('quizzes').select(cols()).order('updated_at', { ascending: false });
      let res = await get();
      for (let i = 0; i < 3 && res.error; i++) {
        const msg = res.error.message || '';
        if (this.hasPrivate && /is_private/.test(msg)) this.hasPrivate = false;
        else if (this.hasEditors && /editors/.test(msg)) this.hasEditors = false;
        // Skulle etikettene ikke kunne hentes, virker listen likevel (bare uten etiketter).
        else if (this.hasLabels) this.hasLabels = false;
        else break;
        res = await get();
      }
      const rows = ok(res);
      return rows.map(r => ({ ...r, editors: r.editors || [], labels: Array.isArray(r.labels) ? r.labels : [], owner_name: r.profiles?.name || r.profiles?.email || '' }));
    },
    // Hvem (utenom eieren) som får redigere kwestet. Bare eieren eller en administrator kan endre dette.
    async setEditors(id, editors) {
      ok(await client.from('quizzes').update({ editors }).eq('id', id).select('id').single());
    },
    // Alle kwest med spørsmål (til spørsmålsbanken).
    async listBank() {
      const rows = ok(await client.from('quizzes').select('id,title,owner,data,updated_at,profiles(name,email)').order('updated_at', { ascending: false }));
      return rows.map(r => ({ ...r, owner_name: r.profiles?.name || r.profiles?.email || '' }));
    },
    async getQuiz(id) {
      return ok(await client.from('quizzes').select('*').eq('id', id).single());
    },
    async saveQuiz(q) {
      const row = { title: q.title, description: q.description, data: q.data, question_count: q.data.questions.length, updated_at: new Date().toISOString() };
      if (this.hasPrivate && q.is_private !== undefined) row.is_private = !!q.is_private;
      const send = r => (q.id
        ? client.from('quizzes').update(r).eq('id', q.id).select('id,owner,updated_at').single()
        : client.from('quizzes').insert(r).select('id,owner,updated_at').single());
      let res = await send(row);
      if (res.error && 'is_private' in row && /is_private/.test(res.error.message || '')) {
        this.hasPrivate = false;
        delete row.is_private;
        res = await send(row);
      }
      return ok(res);
    },
    async deleteQuiz(id) { ok(await client.from('quizzes').delete().eq('id', id)); },
    async listProfiles() {
      return ok(await client.from('profiles').select('*').order('created_at', { ascending: true }));
    },
    async sendFeedback(f) { ok(await client.from('feedback').insert(f)); },
    async listFeedback() { return ok(await client.from('feedback').select('*').order('created_at', { ascending: false })); },
    async updateFeedback(id, patch) { ok(await client.from('feedback').update(patch).eq('id', id)); },
    async deleteFeedback(id) { ok(await client.from('feedback').delete().eq('id', id)); },
    async updateProfile(id, patch) { ok(await client.from('profiles').update(patch).eq('id', id)); },
    // Sender e-post til læreren om at de er godkjent / har mistet tilgangen (se api/varsle.js).
    async notifyTeacher(id) {
      const { data } = await client.auth.getSession();
      const res = await fetch('/api/varsle', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data.session?.access_token || '') },
        body: JSON.stringify({ id }) });
      const body = await res.json().catch(() => ({}));
      return { sent: !!body.sent, reason: body.reason || body.error || res.status };
    },

    // Kobling til Claude: læreren godkjenner (eller avviser) at Claude får bruke kontoen.
    async oauthDetails(authorizationId) { return ok(await client.auth.oauth.getAuthorizationDetails(authorizationId)); },
    async oauthDecide(authorizationId, approve) {
      const fn = approve ? client.auth.oauth.approveAuthorization : client.auth.oauth.denyAuthorization;
      return ok(await fn.call(client.auth.oauth, authorizationId, { skipBrowserRedirect: true }));
    },

    // Hjemmelekse
    async createAssignment(a) {
      return ok(await client.from('assignments').insert({ code: uid(8), quiz_id: a.quiz_id, title: a.title, data: a.data }).select('*').single());
    },
    async listAssignments(quizId) {
      return ok(await client.from('assignments').select('id,code,title,data,is_open,created_at,assignment_results(score,answers)').eq('quiz_id', quizId).order('created_at', { ascending: false }))
        .map(({ assignment_results, ...a }) => ({ ...a, results: assignment_results || [] }));
    },
    async updateAssignment(id, patch) { ok(await client.from('assignments').update(patch).eq('id', id)); },
    async deleteAssignment(id) { ok(await client.from('assignments').delete().eq('id', id)); },
    async getAssignment(code) { return ok(await client.rpc('get_assignment', { p_code: code })); },
    async submitAssignment(code, score, answers) { return ok(await client.rpc('submit_assignment', { p_code: code, p_score: score, p_answers: answers })); },

    // Anonyme oppsummeringer etter spill (bare samlede tall, ingen navn).
    async saveSession(s) {
      ok(await client.from('sessions').insert({ ...(s.id ? { id: s.id, played_at: s.played_at } : {}), quiz_id: s.quiz_id, title: s.title, players: s.players, summary: s.summary }));
    },
    async listSessions() {
      return ok(await client.from('sessions').select('id,quiz_id,title,played_at,players,summary').order('played_at', { ascending: false }).limit(500));
    },
    async deleteSession(id) { ok(await client.from('sessions').delete().eq('id', id)); },
    // Sletter gamle personopplysninger (navn/e-post i tilbakemeldinger). Gjør ingenting hvis funksjonen mangler.
    async cleanup() { await client.rpc('cleanup_personal_data'); },

    channel(pin) {
      const ch = client.channel('kwest-' + pin, { config: { broadcast: { self: false, ack: false } } });
      return {
        on(event, cb) { ch.on('broadcast', { event }, msg => cb(msg.payload || {})); },
        subscribe(onStatus) {
          return new Promise(resolve => {
            ch.subscribe(status => {
              onStatus?.(status);
              if (status === 'SUBSCRIBED') resolve();
            });
          });
        },
        send(event, payload) { return ch.send({ type: 'broadcast', event, payload }); },
        close() { client.removeChannel(ch); },
      };
    },
    // Sender til en kanal uten å lytte på den (elevene sender svar rett til læreren).
    // Da går ikke svarene ut til alle de andre elevene, og vi holder oss godt innenfor gratisgrensene.
    inbox(topic) {
      const ch = client.channel('kwest-' + topic, { config: { broadcast: { self: false, ack: false } } });
      return { send(event, payload) { return ch.httpSend(event, payload).catch(() => null); } };
    },
    // Laster opp bilde/lyd til fillageret og gir tilbake en offentlig lenke.
    async uploadMedia(blob, ext) {
      const path = `${new Date().toISOString().slice(0, 7)}/${uid(16)}.${ext}`;
      ok(await client.storage.from('media').upload(path, blob, { contentType: blob.type || undefined, cacheControl: '31536000' }));
      return client.storage.from('media').getPublicUrl(path).data.publicUrl;
    },
  };
}

// ---------- Demo: lagrer i nettleseren og bruker BroadcastChannel mellom faner ----------
function demoBackend() {
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const users = () => read('kwest-demo-users', []);
  const quizzes = () => read('kwest-demo-quizzes', []);
  const current = () => read('kwest-demo-session', null);
  const listeners = [];
  const fire = e => listeners.forEach(cb => cb(e));
  const me = () => users().find(u => u.id === current());
  // Samme regler som i databasen: private kwest ses bare av eieren og de det er delt med.
  const visible = (q, meId) => !q.is_private || q.owner === meId || (q.editors || []).includes(meId);
  const prof = u => u && ({ id: u.id, email: u.email, name: u.name, is_admin: u.is_admin, approved: u.approved, created_at: u.created_at });

  return {
    mode: 'demo',
    async session() {
      const u = me();
      return u ? { user: { id: u.id, email: u.email }, profile: prof(u) } : null;
    },
    async signIn(email, password) {
      const u = users().find(x => x.email === email.toLowerCase() && x.password === password);
      if (!u) throw new Error('Invalid login credentials');
      write('kwest-demo-session', u.id);
      fire('SIGNED_IN');
    },
    async signUp(email, password, name) {
      const list = users();
      if (list.some(x => x.email === email.toLowerCase())) throw new Error('User already registered');
      const first = list.length === 0;
      const u = { id: uid(), email: email.toLowerCase(), password, name, is_admin: first, approved: first, created_at: new Date().toISOString() };
      list.push(u);
      write('kwest-demo-users', list);
      write('kwest-demo-session', u.id);
      fire('SIGNED_IN');
      return { needsConfirm: false };
    },
    async signOut() { localStorage.removeItem('kwest-demo-session'); fire('SIGNED_OUT'); },
    async resetPassword() { throw new Error('Ikke tilgjengelig i demo-modus'); },
    async updatePassword() {},
    onAuth(cb) { listeners.push(cb); },

    hasPrivate: true,
    hasEditors: true,
    async listQuizzes() {
      const us = users();
      const meId = current();
      return quizzes().filter(q => visible(q, meId)).map(({ data, ...q }) => {
        const o = us.find(u => u.id === q.owner);
        return { ...q, editors: q.editors || [], labels: Array.isArray(data?.labels) ? data.labels : [], owner_name: o?.name || o?.email || '' };
      }).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    async listBank() {
      const us = users();
      const meId = current();
      return quizzes().filter(q => visible(q, meId)).map(q => {
        const o = us.find(u => u.id === q.owner);
        return { ...q, owner_name: o?.name || o?.email || '' };
      }).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    async getQuiz(id) {
      const q = quizzes().find(x => x.id === id);
      if (!q) throw new Error('not-found');
      return q;
    },
    async saveQuiz(q) {
      const list = quizzes();
      const now = new Date().toISOString();
      const u = me();
      if (q.id) {
        const row = list.find(x => x.id === q.id);
        if (!row) throw new Error('not-found');
        const manager = row.owner === u.id || u.is_admin;
        if (!manager && !(row.editors || []).includes(u.id)) throw new Error('permission denied');
        if (!manager && q.is_private !== undefined && !!q.is_private !== !!row.is_private) throw new Error('permission denied');
        Object.assign(row, { title: q.title, description: q.description, data: q.data, question_count: q.data.questions.length, updated_at: now });
        if (q.is_private !== undefined) row.is_private = !!q.is_private;
        write('kwest-demo-quizzes', list);
        return { id: row.id, owner: row.owner, updated_at: now };
      }
      const row = { id: uid(), owner: u.id, title: q.title, description: q.description, data: q.data, question_count: q.data.questions.length, is_private: !!q.is_private, editors: [], created_at: now, updated_at: now };
      list.push(row);
      write('kwest-demo-quizzes', list);
      return { id: row.id, owner: row.owner, updated_at: now };
    },
    async setEditors(id, editors) {
      const list = quizzes();
      const row = list.find(x => x.id === id);
      const u = me();
      if (!row || (row.owner !== u.id && !u.is_admin)) throw new Error('permission denied');
      row.editors = [...new Set(editors)];
      write('kwest-demo-quizzes', list);
    },
    async deleteQuiz(id) {
      write('kwest-demo-quizzes', quizzes().filter(x => x.id !== id));
      write('kwest-demo-sessions', read('kwest-demo-sessions', []).filter(x => x.quiz_id !== id));
    },
    async listProfiles() { return users().map(prof); },
    async notifyTeacher() { return { sent: false, reason: 'demo' }; },
    async sendFeedback(f) {
      const u = me();
      write('kwest-demo-feedback', [{ id: uid(), created_at: new Date().toISOString(), handled: false, user_id: u?.id || null, ...f }, ...read('kwest-demo-feedback', [])]);
    },
    async listFeedback() { return read('kwest-demo-feedback', []); },
    async updateFeedback(id, patch) { write('kwest-demo-feedback', read('kwest-demo-feedback', []).map(f => (f.id === id ? { ...f, ...patch } : f))); },
    async deleteFeedback(id) { write('kwest-demo-feedback', read('kwest-demo-feedback', []).filter(f => f.id !== id)); },
    async updateProfile(id, patch) {
      const list = users();
      Object.assign(list.find(u => u.id === id), patch);
      write('kwest-demo-users', list);
    },

    async createAssignment(a) {
      const row = { id: uid(), code: uid(8), owner: current(), quiz_id: a.quiz_id, title: a.title, data: a.data, is_open: true, created_at: new Date().toISOString() };
      write('kwest-demo-assignments', [row, ...read('kwest-demo-assignments', [])]);
      return row;
    },
    async listAssignments(quizId) {
      const results = read('kwest-demo-results', []);
      return read('kwest-demo-assignments', []).filter(a => a.quiz_id === quizId && a.owner === current())
        .map(a => ({ ...a, results: results.filter(r => r.assignment_id === a.id) }));
    },
    async updateAssignment(id, patch) { write('kwest-demo-assignments', read('kwest-demo-assignments', []).map(a => (a.id === id ? { ...a, ...patch } : a))); },
    async deleteAssignment(id) {
      write('kwest-demo-assignments', read('kwest-demo-assignments', []).filter(a => a.id !== id));
      write('kwest-demo-results', read('kwest-demo-results', []).filter(r => r.assignment_id !== id));
    },
    async getAssignment(code) {
      const a = read('kwest-demo-assignments', []).find(x => x.code === code);
      return a ? { title: a.title, data: a.data, open: a.is_open } : null;
    },
    async submitAssignment(code, score, answers) {
      const a = read('kwest-demo-assignments', []).find(x => x.code === code && x.is_open);
      if (!a) return false;
      write('kwest-demo-results', [...read('kwest-demo-results', []), { id: uid(), assignment_id: a.id, created_at: new Date().toISOString(), score, answers }]);
      return true;
    },

    async saveSession(s) {
      const list = read('kwest-demo-sessions', []);
      if (s.id && list.some(x => x.id === s.id)) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      write('kwest-demo-sessions', [{ id: s.id || uid(), owner: current(), quiz_id: s.quiz_id, title: s.title, players: s.players, summary: s.summary, played_at: s.played_at || new Date().toISOString() }, ...list]);
    },
    async listSessions() { return read('kwest-demo-sessions', []).filter(x => x.owner === current()); },
    async deleteSession(id) { write('kwest-demo-sessions', read('kwest-demo-sessions', []).filter(x => x.id !== id)); },
    async cleanup() {},

    channel(pin) {
      const bc = new BroadcastChannel('kwest-' + pin);
      const handlers = {};
      bc.onmessage = e => { const { event, payload } = e.data || {}; handlers[event]?.forEach(cb => cb(payload || {})); };
      return {
        on(event, cb) { (handlers[event] ||= []).push(cb); },
        async subscribe(onStatus) { onStatus?.('SUBSCRIBED'); },
        async send(event, payload) { bc.postMessage({ event, payload }); },
        close() { bc.close(); },
      };
    },
    inbox(topic) {
      const bc = new BroadcastChannel('kwest-' + topic);
      return { async send(event, payload) { bc.postMessage({ event, payload }); } };
    },
    // Demo: filen lagres rett i kwestet (bare små filer, nettleseren har lite plass).
    async uploadMedia(blob) {
      if (blob.size > 2_000_000) throw new Error('Filen er for stor for demo-modus (maks 2 MB)');
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
      });
    },
  };
}

export const backend = SUPABASE_URL && SUPABASE_KEY && window.supabase ? supabaseBackend() : demoBackend();

// ---------- Oppsummeringer som venter på å bli lagret ----------
// Oppsummeringen etter et spill legges først i nettleseren og sendes så til databasen.
// Mislykkes det (f.eks. dårlig nett i auditoriet), prøver Kwest igjen – også neste gang Kwest Studio åpnes.
// Den inneholder ingen navn (se buildSummary i host.js).
const PENDING = 'kwest-pending-summaries';
const MAX_AGE = 60 * 24 * 3600 * 1000; // eldre enn 60 dager gis det opp
function readPending() {
  try { return (JSON.parse(localStorage.getItem(PENDING)) || []).filter(x => x?.id && Date.now() - Date.parse(x.played_at) < MAX_AGE); } catch { return []; }
}
function writePending(list) {
  try { list.length ? localStorage.setItem(PENDING, JSON.stringify(list.slice(-20))) : localStorage.removeItem(PENDING); } catch { /* fullt */ }
}
export function queueSummary(s) { writePending([...readPending().filter(x => x.id !== s.id), s]); }
export function dropSummary(id) { writePending(readPending().filter(x => x.id !== id)); }
export function pendingSummaries(owner) { return readPending().filter(x => x.owner === owner); }

// Sender ventende oppsummeringer for denne læreren. tries = antall forsøk per oppsummering.
export async function sendSummaries(owner, { tries = 1 } = {}) {
  let sent = 0, error = null;
  for (const s of pendingSummaries(owner)) {
    for (let k = 0; k < tries; k++) {
      try {
        const { owner: _o, ...row } = s;
        await backend.saveSession(row);
        dropSummary(s.id); sent++; break;
      } catch (e) {
        // Allerede lagret (23505), eller kwestet er slettet (23503): ingenting mer å gjøre.
        if (e?.code === '23505' || e?.code === '23503') { dropSummary(s.id); break; }
        error = e;
        if (k < tries - 1) await new Promise(r => setTimeout(r, [1500, 4000, 8000][k] || 8000));
      }
    }
  }
  return { sent, error, left: pendingSummaries(owner).length };
}
