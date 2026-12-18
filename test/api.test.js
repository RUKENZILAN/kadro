'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../db');
const { createApp } = require('../server');
const { scoreSlot } = require('../match');

test('puanlama', () => {
  const u = { skills: { python: 2 }, hours: 4 };
  const p = { hours: 4, beginner: 0 };
  assert.equal(scoreSlot(u, p, { skill: 'python', min_level: 2 }).score, 90);
  assert.equal(scoreSlot(u, p, { skill: 'python', min_level: 3 }).score, 55);
  assert.equal(scoreSlot(u, p, { skill: 'sunum', min_level: 1 }).score, 0);
});

test('kayıttan ekibe: uçtan uca akış ve yetkiler', async (t) => {
  const server = createApp(openDb(':memory:'));
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const client = () => {
    let cookie = '';
    return async (method, path, body, expected = 200) => {
      const res = await fetch(base + path, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const data = await res.json();
      assert.equal(res.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
      return data;
    };
  };
  const [admin, ali, veli] = [client(), client(), client()];
  await admin('GET', '/me', undefined, 401);
  for (const [c, n] of [[admin, 'admin'], [ali, 'ali'], [veli, 'veli']]) {
    await c('POST', '/register', { name: n, email: n + '@x.com', password: 'parola123' });
    await c('PUT', '/me', { name: n, hours: 5, contact: n + '-tel', skills: { python: 2 } });
  }
  assert.equal((await admin('GET', '/me')).role, 'coordinator');
  await ali('GET', '/coordinator', undefined, 403);
  const { id } = await admin('POST', '/projects', { title: 'Deneme projesi', summary: 'Yeterince uzun bir proje açıklaması.', hours: 4, slots: [{ skill: 'python', minLevel: 1, task: 'Kod yaz' }] });
  const slot = (await ali('GET', '/projects/' + id)).slots[0].id;
  assert.equal((await ali('GET', '/projects/' + id)).owner.contact, undefined);
  await ali('POST', `/slots/${slot}/apply`, {});
  assert.equal((await ali('GET', '/projects/' + id)).pending.slotId, slot);
  await ali('POST', `/slots/${slot}/apply`, {}, 409);
  await veli('POST', `/slots/${slot}/apply`, {});
  const [first] = (await admin('GET', '/inbox')).incoming.filter((r) => r.user_name === 'ali');
  await veli('POST', '/requests/' + first.id, { action: 'accept' }, 403);
  await ali('POST', '/requests/' + first.id, { action: 'accept' }, 403);
  await admin('POST', '/requests/' + first.id, { action: 'accept' });
  const after = await ali('GET', '/projects/' + id);
  assert.equal(after.inTeam, true);
  assert.equal(after.owner.contact, 'admin-tel');
  assert.equal((await veli('GET', '/inbox')).sent[0].status, 'rejected');
  await veli('POST', `/slots/${slot}/apply`, {}, 409);
  await veli('PATCH', '/projects/' + id, { status: 'closed' }, 403);
  await ali('POST', `/projects/${id}/leave`, {});
  await admin('POST', `/slots/${slot}/invite`, { userId: (await veli('GET', '/me')).id });
  const invite = (await veli('GET', '/inbox')).incoming[0];
  await veli('POST', '/requests/' + invite.id, { action: 'accept' });
  const panel = await admin('GET', '/coordinator');
  assert.equal(panel.newcomers, 2);
  assert.equal(panel.engaged, 1);
});

test('veri indirme ve hesap silme', async (t) => {
  const db = openDb(':memory:');
  const server = createApp(db);
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const client = () => {
    let cookie = '';
    return async (method, path, body, expected = 200) => {
      const res = await fetch(base + path, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      assert.equal(res.status, expected, `${method} ${path}`);
      return res.json();
    };
  };
  const [admin, ali] = [client(), client()];
  for (const [c, n] of [[admin, 'admin'], [ali, 'ali']]) await c('POST', '/register', { name: n, email: n + '@x.com', password: 'parola123' });
  const { id } = await ali('POST', '/projects', { title: 'Ali projesi', summary: 'Yeterince uzun bir proje açıklaması.', hours: 4, slots: [{ skill: 'python', minLevel: 1, task: 'Kod yaz' }] });
  const slot = (await admin('GET', '/projects/' + id)).slots[0].id;
  await admin('POST', `/slots/${slot}/apply`, {});
  const data = await ali('GET', '/me/export');
  assert.equal(data.hesap.eposta, 'ali@x.com');
  assert.ok(!JSON.stringify(data).includes('parola123') && !('pass' in data.hesap));
  await admin('POST', '/me/delete', { password: 'parola123' }, 409); // tek koordinatör
  await ali('POST', '/me/delete', { password: 'yanlis' }, 403);
  await ali('POST', '/me/delete', { password: 'parola123' });
  await ali('GET', '/me', undefined, 401);
  for (const table of ['projects', 'slots', 'requests']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0, table);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
});
