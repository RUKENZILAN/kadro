'use strict';
// Örnek veri. Yalnızca boş veritabanına yazar.
const path = require('node:path');
const { openDb } = require('./db');
const { hashPassword } = require('./server');

const db = openDb(process.env.DB_PATH || path.join(__dirname, 'kadro.db'));
if (db.prepare('SELECT COUNT(*) n FROM users').get().n) {
  console.log('Veritabanı dolu, örnek veri eklenmedi.');
} else {
  const DAY = 86400000, now = Date.now(), pass = hashPassword('demo1234');
  const user = (name, email, role, days, hours, bio, skills) => {
    const id = Number(db.prepare('INSERT INTO users (name,email,pass,role,bio,contact,hours,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(name, email, pass, role, bio, email, hours, now - days * DAY).lastInsertRowid);
    for (const [s, l] of Object.entries(skills)) db.prepare('INSERT INTO skills VALUES (?,?,?)').run(id, s, l);
    return id;
  };
  user('Deniz Aydın', 'koordinator@demo.local', 'coordinator', 400, 5, 'Topluluk koordinatörü.', { sunum: 3 });
  const elif = user('Elif Kaya', 'elif@demo.local', 'member', 200, 8, 'Gömülü sistemlerle uğraşıyorum.', { donanim: 3, python: 2 });
  const mert = user('Mert Demir', 'mert@demo.local', 'member', 150, 6, 'Arka uç ve veri.', { python: 3 });
  const zeynep = user('Zeynep Arslan', 'zeynep@demo.local', 'member', 12, 6, 'Bölüme yeni başladım, arayüz tasarlamayı seviyorum.', { tasarim: 2, sunum: 1 });
  user('Can Yıldız', 'can@demo.local', 'member', 20, 4, 'İlk projemi arıyorum.', { python: 1 });
  user('Ayşe Çelik', 'ayse@demo.local', 'member', 9, 5, 'Münazara kulübünden geliyorum.', { sunum: 3 });
  const project = (owner, title, summary, hours, beginner, slots) => {
    const id = Number(db.prepare('INSERT INTO projects (owner_id,title,summary,hours,beginner,created_at) VALUES (?,?,?,?,?,?)')
      .run(owner, title, summary, hours, beginner, now - 3 * DAY).lastInsertRowid);
    return slots.map(([skill, level, task]) => Number(db.prepare('INSERT INTO slots (project_id,skill,min_level,task) VALUES (?,?,?,?)')
      .run(id, skill, level, task).lastInsertRowid));
  };
  const sera = project(elif, 'Akıllı sera izleme', 'Toprak nemi ve sıcaklığı ölçüp sulamayı otomatik yöneten küçük bir sistem. Bahar şenliğinde sergilenecek.', 5, 1, [
    ['python', 1, 'Sensör verisini kaydetmek'], ['donanim', 2, 'Devre ve kablolama'], ['tasarim', 1, 'İzleme ekranını çizmek'], ['sunum', 2, 'Şenlik standını anlatmak']]);
  project(mert, 'Kampüs etkinlik botu', 'Kulüp duyurularını toplayıp her sabah tek mesajda gönderen bir bot. İlk sürüm üç haftada çıkacak.', 4, 1, [
    ['python', 2, 'Duyuru toplayıcıyı yazmak'], ['tasarim', 1, 'Mesaj şablonu ve logo']]);
  project(mert, 'Robot kol yarışma takımı', 'Ulusal yarışma için görüntü işlemeyle parça ayıran dört eksenli robot kol geliştiriyoruz.', 10, 0, [
    ['donanim', 3, 'Motor sürücü ve güç'], ['python', 3, 'Görüntü işleme'], ['sunum', 2, 'Teknik rapor ve jüri sunumu']]);
  db.prepare("INSERT INTO requests (slot_id,user_id,kind,status,created_at) VALUES (?,?,'apply','accepted',?)").run(sera[1], mert, now);
  db.prepare("INSERT INTO requests (slot_id,user_id,kind,message,created_at) VALUES (?,?,'apply',?,?)")
    .run(sera[2], zeynep, 'İzleme ekranını Figma ile çizebilirim.', now);
  console.log('Örnek veri hazır. Parola: demo1234');
}
