'use strict';
// Açıklanabilir eşleşme puanı (0-100):
//   70 puan: koltuğun istediği yetenek seviyesi
//   20 puan: haftalık zaman uyumu
//   10 puan: yeni başlayana açık proje, ve kişi bu yetenekte henüz başlangıç/orta
function scoreSlot(user, project, slot) {
  const level = user.skills[slot.skill] || 0;
  let skillPts = 0;
  if (level >= slot.min_level) skillPts = 70;
  else if (level > 0 && level === slot.min_level - 1) skillPts = 35;
  // Yetenek hiç yoksa öneri yapılmaz.
  if (!skillPts) return { score: 0, level };
  const timePts = Math.round(20 * Math.min(1, user.hours / project.hours));
  const growPts = project.beginner && level <= 2 ? 10 : 0;
  return { score: skillPts + timePts + growPts, level };
}

function bestSlot(user, project, openSlots) {
  let best = null;
  for (const slot of openSlots) {
    const r = scoreSlot(user, project, slot);
    if (r.score && (!best || r.score > best.score)) best = { ...r, slotId: slot.id, skill: slot.skill, minLevel: slot.min_level };
  }
  return best;
}

module.exports = { scoreSlot, bestSlot };
