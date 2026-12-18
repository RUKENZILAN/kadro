'use strict';
// Kullanım: node coordinator.js uye@ornek.com
const path = require('node:path');
const { openDb } = require('./db');
const db = openDb(process.env.DB_PATH || path.join(__dirname, 'kadro.db'));
const r = db.prepare("UPDATE users SET role='coordinator' WHERE email=?").run(String(process.argv[2] || '').toLowerCase());
console.log(r.changes ? 'Koordinatör yapıldı.' : 'Bu e-posta ile hesap yok.');
