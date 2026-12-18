'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb, SKILLS } = require('./db');
const { scoreSlot, bestSlot } = require('./match');

const DAY = 86400000;
const NEWCOMER_DAYS = 60;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}
function checkPassword(pw, stored) {
  const [salt] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hashPassword(pw, salt)), Buffer.from(stored));
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function text(v, label, min, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(400, `${label} en az ${min} karakter olmalı.`);
  if (s.length > max) fail(400, `${label} en fazla ${max} karakter olabilir.`);
  return s;
}
function int(v, label, min, max) {
  if (!Number.isInteger(v) || v < min || v > max) fail(400, `${label} ${min} ile ${max} arasında olmalı.`);
  return v;
}

function createApp(db) {
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const attempts = new Map(); // giriş denemesi sınırlama (bellekte, en çok 15 dakika tutulur)
  const pruneAttempts = () => { for (const [k, v] of attempts) if (Date.now() - v.at >= 15 * 60000) attempts.delete(k); };
  setInterval(pruneAttempts, 60000).unref();

  const skillsOf = (id) => Object.fromEntries(all('SELECT skill, level FROM skills WHERE user_id=?', id).map((r) => [r.skill, r.level]));
  const withSkills = (u) => u && { ...u, skills: skillsOf(u.id) };
  const publicUser = (u) => ({ id: u.id, name: u.name, bio: u.bio, hours: u.hours, skills: u.skills || skillsOf(u.id) });
  // actorId: metinde adı geçen kişi. Hesabı silinirse bildirim de silinir.
  const note = (userId, msg, projectId = null, actorId = null) =>
    run('INSERT INTO notes (user_id,text,project_id,actor_id,created_at) VALUES (?,?,?,?,?)', userId, msg, projectId, actorId, Date.now());

  const slotsOf = (pid) => all(
    `SELECT s.id, s.skill, s.min_level, s.task, u.id AS member_id, u.name AS member_name, u.contact AS member_contact
     FROM slots s
     LEFT JOIN requests r ON r.slot_id=s.id AND r.status='accepted'
     LEFT JOIN users u ON u.id=r.user_id
     WHERE s.project_id=? ORDER BY s.id`, pid);

  const inTeam = (pid, uid) => !!get(
    `SELECT 1 FROM projects WHERE id=? AND owner_id=?
     UNION SELECT 1 FROM requests r JOIN slots s ON s.id=r.slot_id
     WHERE s.project_id=? AND r.user_id=? AND r.status='accepted'`, pid, uid, pid, uid);

  function projectView(p, me) {
    const slots = slotsOf(p.id);
    const team = inTeam(p.id, me.id);
    const seeContacts = team || me.role === 'coordinator';
    const owner = get('SELECT id,name,contact FROM users WHERE id=?', p.owner_id);
    const open = p.status === 'open' ? slots.filter((s) => !s.member_id) : [];
    const pending = get(`SELECT r.slot_id AS slotId, r.kind FROM requests r JOIN slots s ON s.id=r.slot_id
      WHERE s.project_id=? AND r.user_id=? AND r.status='pending'`, p.id, me.id);
    return {
      pending: pending ? { ...pending } : null,
      id: p.id, title: p.title, summary: p.summary, hours: p.hours, beginner: !!p.beginner, status: p.status,
      owner: { id: owner.id, name: owner.name, contact: seeContacts ? owner.contact : undefined },
      slots: slots.map((s) => ({
        id: s.id, skill: s.skill, minLevel: s.min_level, task: s.task,
        member: s.member_id ? { id: s.member_id, name: s.member_name, contact: seeContacts ? s.member_contact : undefined } : null,
      })),
      inTeam: team,
      match: team || pending ? null : bestSlot(me, p, open),
    };
  }
  const listProjects = (me) => all('SELECT * FROM projects ORDER BY created_at DESC')
    .map((p) => projectView(p, me))
    .filter((p) => p.status === 'open' || p.inTeam);

  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    run('DELETE FROM sessions WHERE expires_at<?', Date.now());
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + 14 * DAY);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${14 * 86400}${secure}`);
  }
  const tokenOf = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  function currentUser(req) {
    const t = tokenOf(req);
    if (!t) return null;
    return withSkills(get(
      'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?', sha(t), Date.now()));
  }
  const meView = (u) => ({ ...publicUser(u), email: u.email, contact: u.contact, role: u.role,
    unread: get('SELECT COUNT(*) n FROM notes WHERE user_id=? AND read=0', u.id).n
      + get(`SELECT COUNT(*) n FROM requests r JOIN slots s ON s.id=r.slot_id JOIN projects p ON p.id=s.project_id
             WHERE r.status='pending' AND ((r.kind='apply' AND p.owner_id=?) OR (r.kind='invite' AND r.user_id=?))`, u.id, u.id).n,
    steps: {
      skills: Object.keys(u.skills).length > 0,
      contact: !!u.contact,
      reached: !!get('SELECT 1 FROM requests WHERE user_id=? UNION SELECT 1 FROM projects WHERE owner_id=?', u.id, u.id),
    } });

  const slotWithProject = (id) => get(
    `SELECT s.*, p.owner_id, p.status AS project_status, p.title, p.id AS pid FROM slots s
     JOIN projects p ON p.id=s.project_id WHERE s.id=?`, id) || fail(404, 'Koltuk bulunamadı.');

  function assertSlotOpen(slot, userId) {
    if (slot.project_status !== 'open') fail(409, 'Bu proje yeni üye almıyor.');
    if (get("SELECT 1 FROM requests WHERE slot_id=? AND status='accepted'", slot.id)) fail(409, 'Bu koltuk dolmuş.');
    if (inTeam(slot.pid, userId)) fail(409, 'Bu kişi zaten ekipte.');
    if (get("SELECT 1 FROM requests r JOIN slots s ON s.id=r.slot_id WHERE s.project_id=? AND r.user_id=? AND r.status='pending'", slot.pid, userId))
      fail(409, 'Bu proje için bekleyen bir başvuru ya da davet zaten var.');
  }

  const routes = [];
  const route = (method, pattern, handler, opts = {}) =>
    routes.push({ method, re: new RegExp('^' + pattern.replace(/:id/g, '(\\d+)') + '$'), handler, ...opts });

  route('POST', '/api/register', ({ body, res }) => {
    const name = text(body.name, 'Ad soyad', 2, 60);
    const email = text(body.email, 'E-posta', 5, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Geçerli bir e-posta yaz.');
    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 200) fail(400, 'Parola en az 8 karakter olmalı.');
    if (get('SELECT 1 FROM users WHERE email=?', email)) fail(409, 'Bu e-posta ile hesap var. Giriş yapmayı dene.');
    // Boş kurulumda ilk kayıt olan koordinatör olur.
    const role = get('SELECT COUNT(*) n FROM users').n ? 'member' : 'coordinator';
    const id = Number(run('INSERT INTO users (name,email,pass,role,created_at) VALUES (?,?,?,?,?)',
      name, email, hashPassword(body.password), role, Date.now()).lastInsertRowid);
    startSession(res, id);
    return { ok: true };
  }, { public: true });

  route('POST', '/api/login', ({ body, res, req }) => {
    const email = String(body.email || '').trim().toLowerCase();
    const key = req.socket.remoteAddress + '|' + email;
    const a = attempts.get(key);
    if (a && a.n >= 8 && Date.now() - a.at < 15 * 60000) fail(429, 'Çok fazla deneme. 15 dakika sonra tekrar dene.');
    const u = get('SELECT * FROM users WHERE email=?', email);
    if (!u || !checkPassword(String(body.password || '').slice(0, 200), u.pass)) {
      attempts.set(key, { n: a && Date.now() - a.at < 15 * 60000 ? a.n + 1 : 1, at: Date.now() });
      fail(401, 'E-posta ya da parola hatalı.');
    }
    attempts.delete(key);
    startSession(res, u.id);
    return { ok: true };
  }, { public: true });

  route('POST', '/api/logout', ({ req, res }) => {
    const t = tokenOf(req);
    if (t) run('DELETE FROM sessions WHERE token=?', sha(t));
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return { ok: true };
  }, { public: true });

  route('GET', '/api/me', ({ me }) => meView(me));

  route('PUT', '/api/me', ({ me, body }) => {
    const name = text(body.name, 'Ad soyad', 2, 60);
    const bio = text(body.bio ?? '', 'Tanıtım', 0, 280);
    const contact = text(body.contact ?? '', 'İletişim', 0, 100);
    const hours = int(body.hours, 'Haftalık saat', 1, 40);
    const skills = Object.entries(body.skills || {});
    for (const [s, l] of skills) {
      if (!SKILLS.includes(s)) fail(400, 'Bilinmeyen yetenek.');
      int(l, 'Seviye', 1, 3);
    }
    tx(() => {
      run('UPDATE users SET name=?,bio=?,contact=?,hours=? WHERE id=?', name, bio, contact, hours, me.id);
      run('DELETE FROM skills WHERE user_id=?', me.id);
      for (const [s, l] of skills) run('INSERT INTO skills VALUES (?,?,?)', me.id, s, l);
    });
    return meView(withSkills(get('SELECT * FROM users WHERE id=?', me.id)));
  });

  // KVKK md. 11: kişinin kendi verisine erişmesi.
  route('GET', '/api/me/export', ({ me, res }) => {
    res.setHeader('Content-Disposition', 'attachment; filename="kadro-verilerim.json"');
    return {
      olusturulma: new Date().toISOString(),
      hesap: { ad: me.name, eposta: me.email, rol: me.role, tanitim: me.bio, iletisim: me.contact, haftalikSaat: me.hours, kayit: new Date(me.created_at).toISOString() },
      yetenekler: me.skills,
      projelerim: all('SELECT id,title,summary,hours,beginner,status,created_at FROM projects WHERE owner_id=?', me.id)
        .map((p) => ({ ...p, koltuklar: all('SELECT skill,min_level,task FROM slots WHERE project_id=?', p.id) })),
      basvuruVeDavetlerim: all(`SELECT r.kind,r.status,r.message,r.created_at,s.skill,s.task,p.title FROM requests r
        JOIN slots s ON s.id=r.slot_id JOIN projects p ON p.id=s.project_id WHERE r.user_id=?`, me.id),
      bildirimlerim: all('SELECT text,read,created_at FROM notes WHERE user_id=?', me.id),
      oturumlar: all('SELECT expires_at FROM sessions WHERE user_id=?', me.id),
    };
  });

  // KVKK md. 7: hesap ve bağlı kayıtlar kalıcı olarak silinir.
  route('POST', '/api/me/delete', ({ me, body, res }) => {
    if (!checkPassword(String(body.password || '').slice(0, 200), me.pass)) fail(403, 'Parola hatalı.');
    if (me.role === 'coordinator' && get('SELECT COUNT(*) n FROM users').n > 1
      && get("SELECT COUNT(*) n FROM users WHERE role='coordinator'").n === 1)
      fail(409, 'Tek koordinatör sensin. Önce başka birini koordinatör yap (README).');
    tx(() => {
      const members = all(`SELECT r.user_id, p.title FROM requests r JOIN slots s ON s.id=r.slot_id
        JOIN projects p ON p.id=s.project_id WHERE p.owner_id=? AND r.status IN ('accepted','pending')`, me.id);
      for (const m of members) note(m.user_id, `"${m.title}" projesi kaldırıldı.`);
      run('DELETE FROM notes WHERE project_id IN (SELECT id FROM projects WHERE owner_id=?)', me.id);
      // actor_id alanı olmayan eski bildirimlerde ada göre temizlik.
      run('DELETE FROM notes WHERE actor_id IS NULL AND (instr(text, ?)=1 OR instr(text, ?)=1)', me.name + ', ', me.name + ' sana ');
      run('DELETE FROM projects WHERE owner_id=?', me.id);
      run('DELETE FROM users WHERE id=?', me.id); // yetenek, oturum, başvuru, bildirim zincirleme silinir
    });
    for (const k of attempts.keys()) if (k.endsWith('|' + me.email)) attempts.delete(k);
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return { ok: true };
  });

  route('GET', '/api/projects', ({ me }) => listProjects(me));

  route('POST', '/api/projects', ({ me, body }) => {
    const title = text(body.title, 'Proje adı', 4, 80);
    const summary = text(body.summary, 'Açıklama', 20, 600);
    const hours = int(body.hours, 'Haftalık saat', 1, 40);
    const slots = Array.isArray(body.slots) ? body.slots : [];
    if (!slots.length || slots.length > 8) fail(400, '1 ile 8 arasında koltuk ekle.');
    const clean = slots.map((s) => {
      if (!SKILLS.includes(s.skill)) fail(400, 'Her koltuk için bir yetenek seç.');
      return [s.skill, int(s.minLevel, 'Seviye', 1, 3), text(s.task, 'Görev', 3, 100)];
    });
    return tx(() => {
      const id = Number(run('INSERT INTO projects (owner_id,title,summary,hours,beginner,created_at) VALUES (?,?,?,?,?,?)',
        me.id, title, summary, hours, body.beginner ? 1 : 0, Date.now()).lastInsertRowid);
      for (const s of clean) run('INSERT INTO slots (project_id,skill,min_level,task) VALUES (?,?,?,?)', id, ...s);
      return { id };
    });
  });

  route('GET', '/api/projects/:id', ({ me, id }) => {
    const p = get('SELECT * FROM projects WHERE id=?', id) || fail(404, 'Proje bulunamadı.');
    const view = projectView(p, me);
    if (p.owner_id === me.id && p.status === 'open') {
      const members = all('SELECT * FROM users WHERE id<>?', me.id).map(withSkills).filter((u) => !inTeam(p.id, u.id));
      const busy = new Set(all("SELECT r.user_id FROM requests r JOIN slots s ON s.id=r.slot_id WHERE s.project_id=? AND r.status='pending'", p.id).map((r) => r.user_id));
      view.candidates = {};
      for (const s of view.slots.filter((x) => !x.member)) {
        view.candidates[s.id] = members
          .map((u) => ({ u, ...scoreSlot(u, p, { skill: s.skill, min_level: s.minLevel }),
            isNew: Date.now() - u.created_at < NEWCOMER_DAYS * DAY }))
          .filter((c) => c.score)
          // Eşit puanda yeni üye öne geçer.
          .sort((a, b) => b.score - a.score || b.isNew - a.isNew)
          .slice(0, 4)
          .map((c) => ({ ...publicUser(c.u), score: c.score, isNew: c.isNew, pending: busy.has(c.u.id) }));
      }
    }
    return view;
  });

  route('PATCH', '/api/projects/:id', ({ me, id, body }) => {
    const p = get('SELECT * FROM projects WHERE id=?', id) || fail(404, 'Proje bulunamadı.');
    if (p.owner_id !== me.id) fail(403, 'Bunu yalnızca proje sahibi yapabilir.');
    if (!['open', 'closed'].includes(body.status)) fail(400, 'Geçersiz durum.');
    run('UPDATE projects SET status=? WHERE id=?', body.status, id);
    return { ok: true };
  });

  route('POST', '/api/projects/:id/leave', ({ me, id }) => {
    const r = run(`UPDATE requests SET status='left' WHERE user_id=? AND status='accepted'
      AND slot_id IN (SELECT id FROM slots WHERE project_id=?)`, me.id, id);
    if (!r.changes) fail(409, 'Bu ekipte değilsin.');
    const p = get('SELECT * FROM projects WHERE id=?', id);
    note(p.owner_id, `${me.name}, "${p.title}" ekibinden ayrıldı.`, p.id, me.id);
    return { ok: true };
  });

  route('POST', '/api/slots/:id/apply', ({ me, id, body }) => {
    const slot = slotWithProject(id);
    assertSlotOpen(slot, me.id);
    const message = text(body.message ?? '', 'Mesaj', 0, 300);
    run("INSERT INTO requests (slot_id,user_id,kind,message,created_at) VALUES (?,?,'apply',?,?)", id, me.id, message, Date.now());
    return { ok: true };
  });

  route('POST', '/api/slots/:id/invite', ({ me, id, body }) => {
    const slot = slotWithProject(id);
    if (slot.owner_id !== me.id) fail(403, 'Davet yalnızca proje sahibinden gelir.');
    const userId = int(body.userId, 'Üye', 1, 1e12);
    if (!get('SELECT 1 FROM users WHERE id=?', userId)) fail(404, 'Üye bulunamadı.');
    assertSlotOpen(slot, userId);
    run("INSERT INTO requests (slot_id,user_id,kind,created_at) VALUES (?,?,'invite',?)", id, userId, Date.now());
    return { ok: true };
  });

  // Başvuruyu proje sahibi, daveti davet edilen yanıtlar. Geri çekme gönderene aittir.
  route('POST', '/api/requests/:id', ({ me, id, body }) => tx(() => {
    const r = get(`SELECT r.*, p.owner_id, p.id AS pid, p.title, p.status AS project_status FROM requests r
      JOIN slots s ON s.id=r.slot_id JOIN projects p ON p.id=s.project_id WHERE r.id=?`, id) || fail(404, 'İstek bulunamadı.');
    if (r.status !== 'pending') fail(409, 'Bu istek zaten sonuçlanmış.');
    const sender = r.kind === 'apply' ? r.user_id : r.owner_id;
    const receiver = r.kind === 'apply' ? r.owner_id : r.user_id;
    const action = body.action;
    if (!['accept', 'reject', 'withdraw'].includes(action)) fail(400, 'Geçersiz işlem.');
    if (me.id !== (action === 'withdraw' ? sender : receiver)) fail(403, 'Bu istek için yetkin yok.');
    if (action === 'accept') {
      if (r.project_status !== 'open') fail(409, 'Bu proje yeni üye almıyor.');
      if (get("SELECT 1 FROM requests WHERE slot_id=? AND status='accepted'", r.slot_id)) fail(409, 'Bu koltuk dolmuş.');
      run("UPDATE requests SET status='accepted' WHERE id=?", id);
      const others = all("SELECT user_id FROM requests WHERE slot_id=? AND status='pending'", r.slot_id);
      run("UPDATE requests SET status='rejected' WHERE slot_id=? AND status='pending'", r.slot_id);
      for (const o of others) note(o.user_id, `"${r.title}" projesindeki koltuk doldu. Sana uyan diğer projelere bak.`);
    } else {
      run('UPDATE requests SET status=? WHERE id=?', action === 'reject' ? 'rejected' : 'withdrawn', id);
    }
    if (action !== 'withdraw') {
      const verb = action === 'accept' ? 'kabul etti' : 'reddetti';
      note(sender, `${me.name}, "${r.title}" için ${r.kind === 'apply' ? 'başvurunu' : 'davetini'} ${verb}.`, r.pid, me.id);
    }
    return { ok: true };
  }));

  route('GET', '/api/inbox', ({ me }) => {
    const rows = all(`SELECT r.id, r.kind, r.status, r.message, r.user_id, u.name AS user_name,
        s.skill, s.task, p.id AS project_id, p.title, p.owner_id, o.name AS owner_name
      FROM requests r JOIN slots s ON s.id=r.slot_id JOIN projects p ON p.id=s.project_id
      JOIN users u ON u.id=r.user_id JOIN users o ON o.id=p.owner_id
      WHERE r.user_id=? OR p.owner_id=? ORDER BY r.created_at DESC`, me.id, me.id);
    const incoming = [], sent = [];
    for (const r of rows) {
      const mineToAnswer = r.kind === 'apply' ? r.owner_id === me.id : r.user_id === me.id;
      const item = { ...r, skills: r.kind === 'apply' && mineToAnswer ? skillsOf(r.user_id) : undefined };
      if (mineToAnswer) { if (r.status === 'pending') incoming.push(item); }
      else sent.push(item);
    }
    const notes = all('SELECT id,text,project_id,read,created_at FROM notes WHERE user_id=? ORDER BY id DESC LIMIT 20', me.id);
    run('UPDATE notes SET read=1 WHERE user_id=?', me.id);
    return { incoming, sent, notes };
  });

  const requireCoordinator = (me) => me.role === 'coordinator' || fail(403, 'Bu sayfa koordinatöre özel.');

  route('GET', '/api/coordinator', ({ me }) => {
    requireCoordinator(me);
    const now = Date.now();
    const fresh = all("SELECT * FROM users WHERE role='member' AND created_at>?", now - NEWCOMER_DAYS * DAY).map(withSkills);
    const engaged = (u) => !!get(`SELECT 1 FROM projects WHERE owner_id=? AND status='open'
      UNION SELECT 1 FROM requests WHERE user_id=? AND status='accepted'`, u.id, u.id);
    const open = listProjects(me).filter((p) => p.status === 'open');
    const waiting = fresh.filter((u) => !engaged(u)
      && !get("SELECT 1 FROM requests WHERE user_id=? AND (status='pending' OR (kind='apply' AND created_at>?))", u.id, now - 7 * DAY))
      .map((u) => {
        const suggestions = open
          .map((p) => ({ p, m: bestSlot(u, { hours: p.hours, beginner: p.beginner },
            p.slots.filter((s) => !s.member).map((s) => ({ id: s.id, skill: s.skill, min_level: s.minLevel }))) }))
          .filter((x) => x.m && x.p.owner.id !== u.id)
          .sort((a, b) => b.m.score - a.m.score).slice(0, 2)
          .map((x) => ({ id: x.p.id, title: x.p.title, score: x.m.score }));
        return { ...publicUser(u), contact: u.contact, days: Math.floor((now - u.created_at) / DAY), suggestions };
      })
      .sort((a, b) => b.days - a.days);
    const supply = SKILLS.map((s) => ({
      skill: s,
      members: get('SELECT COUNT(*) n FROM skills WHERE skill=?', s).n,
      openSlots: open.reduce((n, p) => n + p.slots.filter((x) => x.skill === s && !x.member).length, 0),
    }));
    return { newcomers: fresh.length, engaged: fresh.filter(engaged).length, waiting, supply };
  });

  route('POST', '/api/coordinator/nudge', ({ me, body }) => {
    requireCoordinator(me);
    const userId = int(body.userId, 'Üye', 1, 1e12);
    const p = get("SELECT * FROM projects WHERE id=? AND status='open'", int(body.projectId, 'Proje', 1, 1e12)) || fail(404, 'Proje bulunamadı.');
    if (!get('SELECT 1 FROM users WHERE id=?', userId)) fail(404, 'Üye bulunamadı.');
    const msg = `${me.name} sana bir proje önerdi: "${p.title}". Bir göz at.`;
    if (get('SELECT 1 FROM notes WHERE user_id=? AND text=?', userId, msg)) fail(409, 'Bu projeyi ona daha önce önerdin.');
    note(userId, msg, p.id, me.id);
    return { ok: true };
  });

  const PUBLIC = path.join(__dirname, 'public');
  const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/styles.css': ['styles.css', 'text/css'],
    '/kvkk.js': ['kvkk.js', 'text/javascript'] };
  for (const n of fs.readdirSync(path.join(PUBLIC, 'fonts')).filter((x) => x.endsWith('.woff2'))) FILES['/fonts/' + n] = ['fonts/' + n, 'font/woff2'];

  async function readJson(req) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) fail(415, 'JSON bekleniyor.');
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 32768) fail(413, 'İstek çok büyük.');
      chunks.push(c);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { fail(400, 'Bozuk JSON.'); }
    if (!body || typeof body !== 'object') fail(400, 'Bozuk JSON.');
    return body;
  }

  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'");
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
      const { pathname } = new URL(req.url, 'http://x');
      if (req.method === 'GET' && Object.hasOwn(FILES, pathname)) {
        const [file, type] = FILES[pathname];
        res.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type });
        return res.end(fs.readFileSync(path.join(PUBLIC, file)));
      }
      for (const r of routes) {
        const m = req.method === r.method && r.re.exec(pathname);
        if (!m) continue;
        const me = r.public ? null : currentUser(req);
        if (!r.public && !me) fail(401, 'Devam etmek için giriş yap.');
        const body = req.method === 'GET' ? {} : await readJson(req);
        return send(200, r.handler({ req, res, body, me, id: m[1] && Number(m[1]) }));
      }
      fail(404, 'Bulunamadı.');
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      send(e.status || 500, { error: e.status ? e.message : 'Sunucuda bir hata oldu. Tekrar dene.' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp(openDb(process.env.DB_PATH || path.join(__dirname, 'kadro.db')))
    .listen(port, () => console.log(`Kadro çalışıyor: http://localhost:${port}`));
}

module.exports = { createApp, hashPassword };
