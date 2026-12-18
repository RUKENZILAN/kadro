'use strict';
const SKILL = { python: 'Python', donanim: 'Donanım', tasarim: 'Tasarım', sunum: 'Sunum' };
const LEVEL = ['Yok', 'Başlangıç', 'Orta', 'İleri'];
const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
let me = null;
let filter = 'all';

// Kullanıcıdan gelen her metin HTML'e girmeden önce kaçırılır.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tag = (s, l) => `<span class="tag sk-${s}">${SKILL[s]}${l ? ', ' + LEVEL[l].toLocaleLowerCase('tr') : ''}</span>`;
const tags = (skills) => `<span class="row">${Object.entries(skills).map(([s, l]) => tag(s, l)).join('') || '<span class="muted">Henüz yetenek eklemedi</span>'}</span>`;

async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}
let toastTimer;
function toast(msg, isError) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = isError ? 'err' : '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.textContent = ''), 4000);
}

const pendingText = (p) => (p.pending.kind === 'apply' ? 'Başvurun bekliyor' : 'Davet edildin');
function seats(p, youId) {
  const waitingId = p.pending ? p.pending.slotId : null;
  const isWaiting = (s) => waitingId !== null && s.id === waitingId;
  return `<ul class="kadro" aria-label="Kadro">${p.slots.map((s) => `
    <li class="seat sk-${s.skill} ${s.member ? 'full' : s.id === youId || isWaiting(s) ? 'you' : ''}">
      <b>${SKILL[s.skill]}</b>${s.member ? esc(s.member.name) : isWaiting(s) ? pendingText(p) : s.id === youId ? 'Senin yerin olabilir' : 'Boş koltuk'}
    </li>`).join('')}</ul>`;
}
function projectCard(p) {
  return `<li class="panel project">
    <div class="row between">
      <h3><a href="#/proje/${p.id}">${esc(p.title)}</a></h3>
      ${p.inTeam ? '<span class="fit">Ekibindesin</span>' : p.pending ? `<span class="fit">${pendingText(p)}</span>` : p.match ? `<span class="fit">%${p.match.score} uyum</span>` : ''}
    </div>
    <p>${esc(p.summary)}</p>
    ${seats(p, p.match?.slotId)}
    <p class="muted">${esc(p.owner.name)} yürütüyor. Haftada ${p.hours} saat.${p.beginner ? ' Yeni başlayanlara açık.' : ''}${p.status === 'closed' ? ' Alım kapalı.' : ''}</p>
  </li>`;
}

function header() {
  const here = location.hash.split('/')[1] || '';
  const link = (key, label, extra = '') => `<a href="#/${key}" ${here === key ? 'aria-current="page"' : ''}>${label}${extra}</a>`;
  $('#top').innerHTML = `<a class="brand" href="#/">Kadro</a>${me ? `<nav aria-label="Ana menü">
    ${link('', 'Projeler')}${link('yeni', 'Proje aç')}
    ${link('gelen', 'Gelen kutusu', me.unread ? `<span class="count">${me.unread}</span>` : '')}
    ${link('profil', 'Profilim')}
    ${me.role === 'coordinator' ? link('takip', 'Yeni üyeler') : ''}
    <button class="quiet" data-act="logout">Çıkış</button></nav>` : ''}`;
}

function onSubmit(selector, fn) {
  $(selector).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('[type=submit]', e.target);
    btn.disabled = true;
    try { await fn(new FormData(e.target)); }
    catch (err) { toast(err.message, true); }
    finally { btn.disabled = false; }
  });
}
const go = (hash) => (location.hash === hash ? render() : (location.hash = hash));

function authView(register) {
  const demo = { slots: [{ skill: 'python', member: { name: 'Mert' } }, { skill: 'donanim', member: { name: 'Elif' } }, { id: 1, skill: 'tasarim' }, { skill: 'sunum' }] };
  main.innerHTML = `
    <section class="stack"><h1>Projelerde boş bir koltuk seni bekliyor.</h1>
      <p class="muted">Ne bildiğini söyle, sana ihtiyacı olan ekipleri gösterelim. Başlangıç seviyesi de sayılır.</p>
      ${seats(demo, 1)}</section>
    <section class="panel narrow">
      <form id="auth">
        <h2>${register ? 'Hesap aç' : 'Giriş yap'}</h2>
        ${register ? '<label>Ad soyad<input name="name" autocomplete="name" required minlength="2" maxlength="60"></label>' : ''}
        <label>E-posta<input type="email" name="email" autocomplete="email" required></label>
        <label>Parola<input type="password" name="password" autocomplete="${register ? 'new-password' : 'current-password'}" required minlength="8"></label>
        ${register ? '<p class="muted">Verilerinin nasıl işlendiğini <a href="#/aydinlatma" target="_blank">aydınlatma metninde</a> okuyabilirsin.</p>' : ''}
        <div class="row"><button type="submit">${register ? 'Hesap aç' : 'Giriş yap'}</button>
          <a href="#/${register ? 'giris' : 'kayit'}">${register ? 'Hesabım var' : 'Hesabım yok'}</a></div>
      </form></section>`;
  onSubmit('#auth', async (f) => {
    await api(register ? '/register' : '/login', 'POST', Object.fromEntries(f));
    me = await api('/me');
    go(register ? '#/profil' : '#/');
  });
}

async function homeView() {
  const projects = await api('/projects');
  const done = me.steps;
  const starter = done.skills && done.contact && done.reached ? '' : `<section class="panel stack" aria-label="İlk adımlar">
    <h2>İlk ekibine üç adım</h2><ul class="steps">
      <li class="${done.skills ? 'done' : ''}"><a href="#/profil">Yeteneklerini ekle</a></li>
      <li class="${done.contact ? 'done' : ''}"><a href="#/profil">Ekip arkadaşların için iletişim bilgisi yaz</a></li>
      <li class="${done.reached ? 'done' : ''}">Bir koltuğa başvur ya da kendi projeni aç</li></ul></section>`;
  const shown = projects
    .filter((p) => filter === 'all' || p.slots.some((s) => !s.member && s.skill === filter))
    .sort((a, b) => (b.match?.score || 0) - (a.match?.score || 0));
  main.innerHTML = `<h1>Merhaba ${esc(me.name.split(' ')[0])}, sırada hangi ekip?</h1>${starter}
    <section class="stack">
      <div class="row filters" role="group" aria-label="Boş koltuğa göre süz">
        ${[['all', 'Tümü'], ...Object.entries(SKILL)].map(([k, v]) => `<button data-act="filter" data-id="${k}" aria-pressed="${filter === k}">${v}</button>`).join('')}
      </div>
      <ul class="list">${shown.map(projectCard).join('') || `<li class="panel">Bu süzgeçte proje yok. <a href="#/yeni">İlkini sen aç</a>.</li>`}</ul>
    </section>`;
}

async function projectDetail(id) {
  const p = await api('/projects/' + id);
  const owner = p.owner.id === me.id;
  const slotBlock = (s) => {
    let action = '';
    if (s.member) {
      action = `<p>${esc(s.member.name)}${s.member.contact ? ', ' + esc(s.member.contact) : ''}</p>`;
    } else if (owner) {
      const c = p.candidates?.[s.id] || [];
      action = c.length ? `<p class="muted">Önerilen kişiler</p>${c.map((u) => `<div class="row between">
        <span><strong>${esc(u.name)}</strong> %${u.score}${u.isNew ? ', yeni üye' : ''}</span>
        <button class="ghost" data-act="invite" data-id="${s.id}" data-user="${u.id}" ${u.pending ? 'disabled' : ''}>${u.pending ? 'Bekliyor' : 'Davet et'}</button></div>`).join('')}`
        : '<p class="muted">Bu koltuğa uyan üye henüz yok.</p>';
    } else if (p.pending) {
      if (p.pending.slotId === s.id) action = `<p>${pendingText(p)}. <a href="#/gelen">Gelen kutusunda gör</a></p>`;
    } else if (!p.inTeam && p.status === 'open') {
      action = `<form class="apply" data-slot="${s.id}">
        <label>Kısa bir not <small>İsteğe bağlı</small><input name="message" maxlength="300" placeholder="Neyle katkı verebilirsin?"></label>
        <div><button type="submit">Bu koltuğa başvur</button></div></form>`;
    }
    return `<div class="item"><div class="row">${tag(s.skill, s.minLevel)}<strong>${esc(s.task)}</strong></div>${action}</div>`;
  };
  main.innerHTML = `<section class="stack">
      <h1>${esc(p.title)}</h1><p>${esc(p.summary)}</p>
      <p class="muted">${esc(p.owner.name)} yürütüyor${p.owner.contact ? ' (' + esc(p.owner.contact) + ')' : ''}. Haftada ${p.hours} saat.${p.beginner ? ' Yeni başlayanlara açık.' : ''}</p>
      ${seats(p, p.match?.slotId)}
    </section>
    <section class="panel"><h2>Koltuklar</h2>${p.slots.map(slotBlock).join('')}</section>
    <div class="row">
      ${owner ? `<button class="quiet" data-act="status" data-id="${p.id}" data-status="${p.status === 'open' ? 'closed' : 'open'}">${p.status === 'open' ? 'Alımı kapat' : 'Alımı yeniden aç'}</button>` : ''}
      ${!owner && p.inTeam ? `<button class="quiet" data-act="leave" data-id="${p.id}">Ekipten ayrıl</button>` : ''}
    </div>`;
  main.querySelectorAll('form.apply').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/slots/${form.dataset.slot}/apply`, 'POST', { message: form.message.value });
        await render();
        toast('Başvurun gönderildi');
      } catch (err) { toast(err.message, true); }
    });
  });
}

function profileView() {
  const first = !Object.keys(me.skills).length;
  main.innerHTML = `<h1>${first ? 'Neler yapabiliyorsun?' : 'Profilim'}</h1>
    <section class="panel narrow"><form id="profile">
      <fieldset><legend>Yeteneklerin</legend>
        ${Object.entries(SKILL).map(([k, v]) => `<div class="skill-row sk-${k}" role="radiogroup" aria-label="${v}"><strong>${v}</strong><div class="levels">
          ${LEVEL.map((l, i) => `<label><input type="radio" name="${k}" value="${i}" ${(me.skills[k] || 0) === i ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div></div>`).join('')}
      </fieldset>
      <label>Haftada kaç saat ayırabilirsin?<input type="number" name="hours" min="1" max="40" required value="${me.hours}"></label>
      <label>İletişim <small>Yalnızca ekip arkadaşların ve koordinatör görür</small><input name="contact" maxlength="100" value="${esc(me.contact)}"></label>
      <label>Kendini tanıt<textarea name="bio" maxlength="280">${esc(me.bio)}</textarea></label>
      <label>Ad soyad<input name="name" required maxlength="60" value="${esc(me.name)}"></label>
      <div><button type="submit">Profili kaydet</button></div>
    </form></section>
    <section class="panel narrow stack"><h2>Verilerim</h2>
      <p><a href="#/aydinlatma">Aydınlatma metnini</a> okuyabilir, hakkında tutulan verileri indirebilirsin.</p>
      <div><a class="btn ghost" href="/api/me/export" download="kadro-verilerim.json">Verilerimi indir</a></div>
    </section>
    <section class="panel narrow stack"><h2>Hesabımı sil</h2>
      <p>Profilin, başvuruların ve açtığın projeler kalıcı olarak silinir. Bu işlem geri alınamaz.</p>
      <form id="remove"><label>Parolan<input type="password" name="password" autocomplete="current-password" required></label>
        <div><button type="submit" class="danger">Hesabımı sil</button></div></form>
    </section>`;
  onSubmit('#remove', async (f) => {
    if (!confirm('Hesabın ve açtığın projeler kalıcı olarak silinsin mi?')) return;
    await api('/me/delete', 'POST', { password: f.get('password') });
    me = null;
    go('#/giris');
    toast('Hesabın silindi');
  });
  onSubmit('#profile', async (f) => {
    const skills = {};
    for (const k of Object.keys(SKILL)) if (+f.get(k)) skills[k] = +f.get(k);
    me = await api('/me', 'PUT', { name: f.get('name'), bio: f.get('bio'), contact: f.get('contact'), hours: +f.get('hours'), skills });
    toast('Profil kaydedildi');
    if (first) go('#/'); else header();
  });
}

function newProjectView() {
  const slotRow = () => `<div class="slot-edit">
    <select name="skill" aria-label="Yetenek">${Object.entries(SKILL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <select name="level" aria-label="En düşük seviye">${[1, 2, 3].map((i) => `<option value="${i}">${LEVEL[i]}</option>`).join('')}</select>
    <input name="task" aria-label="Görev" placeholder="Ne yapacak?" required minlength="3" maxlength="100">
    <button type="button" class="quiet" data-act="remove-slot">Sil</button></div>`;
  main.innerHTML = `<h1>Proje aç</h1><section class="panel"><form id="new">
    <label>Proje adı<input name="title" required minlength="4" maxlength="80"></label>
    <label>Ne yapıyorsunuz?<textarea name="summary" required minlength="20" maxlength="600"></textarea></label>
    <label>Kişi başı haftalık saat<input type="number" name="hours" min="1" max="40" value="4" required></label>
    <label class="check"><input type="checkbox" name="beginner" checked> Yeni başlayanlara açık</label>
    <fieldset><legend>Aradığın koltuklar</legend><div class="stack" id="slots">${slotRow()}</div>
      <div><button type="button" class="ghost" id="add">Koltuk ekle</button></div></fieldset>
    <div><button type="submit">Projeyi yayınla</button></div></form></section>`;
  $('#add').onclick = () => {
    if ($('#slots').children.length < 8) $('#slots').insertAdjacentHTML('beforeend', slotRow());
    else toast('En fazla 8 koltuk eklenebilir', true);
  };
  onSubmit('#new', async (f) => {
    const levels = f.getAll('level'), tasks = f.getAll('task');
    const { id } = await api('/projects', 'POST', {
      title: f.get('title'), summary: f.get('summary'), hours: +f.get('hours'), beginner: f.has('beginner'),
      slots: f.getAll('skill').map((skill, i) => ({ skill, minLevel: +levels[i], task: tasks[i] })),
    });
    go('#/proje/' + id);
    toast('Proje yayınlandı');
  });
}

async function inboxView() {
  const { incoming, sent, notes } = await api('/inbox');
  me = await api('/me'); header();
  const STATUS = { pending: 'Bekliyor', accepted: 'Kabul edildi', rejected: 'Reddedildi', withdrawn: 'Geri çekildi', left: 'Ayrıldı' };
  const link = (r) => `<a href="#/proje/${r.project_id}">${esc(r.title)}</a>`;
  const respond = (r) => `<div class="row"><button data-act="answer" data-id="${r.id}" data-answer="accept">Kabul et</button>
    <button class="quiet" data-act="answer" data-id="${r.id}" data-answer="reject">Reddet</button></div>`;
  main.innerHTML = `<h1>Gelen kutusu</h1>
    <section class="panel"><h2>Yanıtını bekleyenler</h2>${incoming.map((r) => `<div class="item">
      <p>${r.kind === 'apply' ? `<strong>${esc(r.user_name)}</strong>, ${link(r)} için başvurdu.` : `<strong>${esc(r.owner_name)}</strong> seni ${link(r)} ekibine davet ediyor.`}</p>
      <div class="row">${tag(r.skill)}<span>${esc(r.task)}</span></div>
      ${r.skills ? tags(r.skills) : ''}${r.message ? `<p class="muted">“${esc(r.message)}”</p>` : ''}${respond(r)}</div>`).join('') || '<p class="muted item">Bekleyen başvuru ya da davet yok.</p>'}</section>
    <section class="panel"><h2>Gönderdiklerin</h2>${sent.map((r) => `<div class="item row between">
      <span>${link(r)}: ${r.kind === 'apply' ? SKILL[r.skill] + ' koltuğuna başvuru' : esc(r.user_name) + ' için davet'}. <span class="muted">${STATUS[r.status]}</span></span>
      ${r.status === 'pending' ? `<button class="quiet" data-act="answer" data-id="${r.id}" data-answer="withdraw">Geri çek</button>` : ''}</div>`).join('') || '<p class="muted item">Henüz bir şey göndermedin. <a href="#/">Projelere bak</a>.</p>'}</section>
    <section class="panel"><h2>Bildirimler</h2>${notes.map((n) => `<p class="item">${n.read ? '' : '<strong>Yeni. </strong>'}${esc(n.text)} ${n.project_id ? `<a href="#/proje/${n.project_id}">Projeyi aç</a>` : ''}</p>`).join('') || '<p class="muted item">Bildirim yok.</p>'}</section>`;
}

async function coordinatorView() {
  const d = await api('/coordinator');
  main.innerHTML = `<h1>Yeni üyeler</h1>
    <section class="panel stack"><div class="stat">${d.engaged}/${d.newcomers}</div>
      <p>Son 60 günde katılanların bu kadarı bir ekipte ya da proje yürütüyor.</p></section>
    <section class="panel"><h2>Elinden tutulması gerekenler</h2>
      <p class="muted">Ekibi ve bekleyen isteği olmayan, son 7 günde başvurmamış yeni üyeler.</p>
      ${d.waiting.map((u) => `<div class="item">
        <div class="row between"><strong>${esc(u.name)}</strong><span class="muted">${u.days} gündür üye${u.contact ? ', ' + esc(u.contact) : ''}</span></div>
        ${tags(u.skills)}
        ${u.suggestions.map((s) => `<div class="row between"><a href="#/proje/${s.id}">${esc(s.title)} (%${s.score})</a>
          <button class="ghost" data-act="nudge" data-id="${u.id}" data-project="${s.id}">Bu projeyi öner</button></div>`).join('') || '<p class="muted">Uygun koltuk yok. Yeteneklerini birlikte güncelleyin.</p>'}
      </div>`).join('') || '<p class="item">Herkes bir yere bağlanmış.</p>'}</section>
    <section class="panel"><h2>Yetenek dengesi</h2><table><thead><tr><th>Yetenek</th><th>Bilen üye</th><th>Boş koltuk</th></tr></thead>
      <tbody>${d.supply.map((s) => `<tr><td>${tag(s.skill)}</td><td>${s.members}</td><td>${s.openSlots}</td></tr>`).join('')}</tbody></table></section>`;
}

const ACTIONS = {
  logout: async () => { await api('/logout', 'POST', {}); me = null; go('#/giris'); },
  filter: async (d) => { filter = d.id; await render(); $(`[data-act=filter][data-id=${d.id}]`)?.focus(); },
  'remove-slot': (d, el) => { if ($('#slots').children.length > 1) el.parentElement.remove(); else toast('En az bir koltuk gerekli', true); },
  invite: async (d) => { await api(`/slots/${d.id}/invite`, 'POST', { userId: +d.user }); await render(); toast('Davet gönderildi'); },
  status: async (d) => { await api('/projects/' + d.id, 'PATCH', { status: d.status }); await render(); },
  leave: async (d) => { if (confirm('Ekipten ayrılmak istiyor musun?')) { await api(`/projects/${d.id}/leave`, 'POST', {}); await render(); } },
  answer: async (d) => {
    await api('/requests/' + d.id, 'POST', { action: d.answer });
    await render();
    toast({ accept: 'Kabul edildi', reject: 'Reddedildi', withdraw: 'Geri çekildi' }[d.answer]);
  },
  nudge: async (d, el) => { await api('/coordinator/nudge', 'POST', { userId: +d.id, projectId: +d.project }); el.disabled = true; el.textContent = 'Önerildi'; toast('Öneri gönderildi'); },
};
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  try { await ACTIONS[el.dataset.act](el.dataset, el); }
  catch (err) { toast(err.message, true); }
});

let renderId = 0;
async function render() {
  const mine = ++renderId;
  const [, page = '', id] = location.hash.split('/');
  try {
    try { me = await api('/me'); } catch (e) { if (e.status !== 401) throw e; me = null; }
    if (mine !== renderId) return; // daha yeni bir sayfa isteği geldi
    header();
    if (page === 'aydinlatma') return void (main.innerHTML = KVKK_HTML());
    if (!me) return authView(page === 'kayit');
    const views = { profil: profileView, yeni: newProjectView, gelen: inboxView, takip: coordinatorView, proje: () => projectDetail(Number(id)) };
    await (views[page] || homeView)();
  } catch (err) {
    main.innerHTML = `<p class="panel">${esc(err.message)} <a href="#/">Projelere dön</a></p>`;
  }
}
window.addEventListener('hashchange', () => { render().then(() => { scrollTo(0, 0); main.focus(); }); });
render();
