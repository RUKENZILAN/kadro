'use strict';
const { DatabaseSync } = require('node:sqlite');

const SKILLS = ['python', 'donanim', 'tasarim', 'sunum'];

function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      pass TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      bio TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      hours INTEGER NOT NULL DEFAULT 4,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS skills (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill TEXT NOT NULL,
      level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3),
      PRIMARY KEY (user_id, skill)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      hours INTEGER NOT NULL,
      beginner INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS slots (
      id INTEGER PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      skill TEXT NOT NULL,
      min_level INTEGER NOT NULL,
      task TEXT NOT NULL
    );
    -- Her koltukta tek kişi vardır. Ekip üyesi = status 'accepted' olan istek.
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY,
      slot_id INTEGER NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      message TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_per_slot ON requests(slot_id) WHERE status = 'accepted';
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON requests(slot_id, user_id) WHERE status = 'pending';
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      project_id INTEGER,
      actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);
  // Önceki sürümle oluşturulmuş veritabanını güncelle.
  if (!db.prepare('PRAGMA table_info(notes)').all().some((c) => c.name === 'actor_id'))
    db.exec('ALTER TABLE notes ADD COLUMN actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
  return db;
}

module.exports = { openDb, SKILLS };
