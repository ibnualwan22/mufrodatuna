const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const materi = require('../lib/materi');

// Never open the repository database; preserve isolated fixtures for inspection.
const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'materi-'));
process.env.DB_PATH = join(dir, 'materi.db');
const db = require('../lib/db');

test('Seed materi: 50 bait, 52 mauzun, 16 kaidah, 4 bentuk belum pasti', () => {
  const chapters = db.listNadzomChapters();
  assert.equal(chapters.length, 7);
  assert.equal(chapters.reduce((n, c) => n + c.count, 0), 50);
  for (const c of chapters) {
    const full = db.getNadzomChapter(c.id);
    for (const v of full.verses) {
      assert.equal(v.lines.length, 2, `Bait ${v.id} harus dua baris`);
      assert.ok(v.lines.every((l) => l.trim()));
      assert.equal(v.arabic, v.lines.join(' *** '));
    }
  }
  const babs = db.listShorofChapters();
  assert.equal(babs.length, 6);
  assert.equal(babs.reduce((n, c) => n + c.count, 0), 52);
  let uncertain = 0;
  for (const b of babs) {
    const full = db.getShorofChapter(b.id);
    assert.ok(full.shighat.length > 0);
    assert.ok(full.columnHeaders.length === full.shighat.length);
    for (const m of full.mauzuns) {
      assert.ok(m.forms.madhi && m.forms.madhi.arabic, `Mauzun ${m.id} wajib punya madhi`);
      for (const f of Object.values(m.forms)) if (f.uncertain) { uncertain++; assert.ok(f.reason); }
    }
  }
  assert.equal(uncertain, 4);
  assert.equal(db.listIlalGroups().length, 4);
  assert.equal(db.listIlalRules().length, 16);
  for (const r of db.listIlalRules()) {
    const full = db.getIlalRule(r.id);
    assert.ok(full.process.every((p) => materi.PROCESSES.includes(p)));
    assert.ok(full.simulation.examples.length >= 1);
    for (const ex of full.simulation.examples) {
      assert.ok(ex.steps.length >= 1);
      for (const s of ex.steps) assert.ok(s.before || s.after);
    }
  }
  // Marker seed tercatat; seed ulang tidak menggandakan.
  const raw = new DatabaseSync(join(dir, 'materi.db'));
  assert.equal(raw.prepare("SELECT COUNT(*) AS c FROM materi_seed_state WHERE name='imrithi-tasrif-ilal-v1'").get().c, 1);
  raw.close();
});

test('Validasi materi menolak bait satu baris, mauzun tanpa madhi, kaidah tanpa proses', () => {
  assert.throws(() => materi.validateNadzomVerse({ chapterId: 'muqoddimah', number: 99, arabic: 'كَلِمَةٌ وَاحِدَةٌ', translation: 'x' }), /dua baris/);
  assert.throws(() => materi.validateShorofMauzun({ chapterId: 'bab-1', title: 'x', base: 'x', forms: { mudhari: { arabic: 'يَفْعَلُ' } } }), /māḍī/);
  assert.throws(() => materi.validateIlalRule({ group: 'huruf-illat', title: 'x', summary: 'x', condition: 'x', change: 'x', outcome: 'x', process: ['tidak-ada'], diagram: { from: 'و', to: 'ا' }, notes: [], sourcePages: [], simulation: { arabic: 'x', indonesian: 'x', examples: [{ label: 'x', text: 'x', steps: [{ before: 'a', after: 'b', arabic: 'x', indonesian: 'x' }] }] } }), /proses/);
});

test('CRUD Nadzom: tambah, nomor ganda ditolak, ubah, hapus', () => {
  const verse = db.saveNadzomVerse({ chapterId: 'muqoddimah', number: 6, arabic: 'بَيْتٌ جَدِيدٌ *** سَطْرٌ ثَانٍ', translation: 'Bait baru.' });
  assert.equal(verse.id, 'muqoddimah-6');
  assert.deepEqual(verse.lines, ['بَيْتٌ جَدِيدٌ', 'سَطْرٌ ثَانٍ']);
  assert.throws(() => db.saveNadzomVerse({ chapterId: 'muqoddimah', number: 6, arabic: 'بَيْتٌ آخَرُ *** سَطْرٌ ثَانٍ', translation: 'x' }), /sudah dipakai/);
  const updated = db.saveNadzomVerse({ id: 'muqoddimah-6', chapterId: 'muqoddimah', number: 6, arabic: 'بَيْتٌ جَدِيدٌ *** سَطْرٌ ثَانٍ جَدِيدٌ', translation: 'Bait baru diubah.' });
  assert.equal(updated.translation, 'Bait baru diubah.');
  assert.equal(db.deleteNadzomVerse('muqoddimah-6'), 1);
  assert.throws(() => db.getNadzomVerse('muqoddimah-6'), /tidak ditemukan/);
});

test('CRUD Shorof: tambah (id otomatis), ubah, hapus', () => {
  const mauzun = db.saveShorofMauzun({ chapterId: 'bab-6', title: 'Uji', base: 'فَعَلَ يَفْعَلُ', forms: { madhi: { arabic: 'فَعَلَ' }, mudhari: { arabic: 'يَفْعَلُ' } } });
  assert.equal(mauzun.id, 'bab-6-m03');
  const updated = db.saveShorofMauzun({ id: 'bab-6-m03', chapterId: 'bab-6', title: 'Uji diubah', base: 'فَعَلَ يَفْعَلُ', forms: { madhi: { arabic: 'فَعَلَ' }, mudhari: { arabic: 'يَفْعَلُ' }, masdar: { arabic: 'فَعْلًا' } } });
  assert.equal(updated.forms.masdar.arabic, 'فَعْلًا');
  assert.equal(db.deleteShorofMauzun('bab-6-m03'), 1);
  assert.throws(() => db.getShorofMauzun('bab-6-m03'), /tidak ditemukan/);
});

test('CRUD Ilal: tambah (id otomatis), ubah, hapus', () => {
  const base = { group: 'huruf-illat', title: 'Kaidah uji', summary: 'Ringkasan.', condition: 'Syarat.', change: 'Perubahan.', outcome: 'Hasil.', process: ['qalb'], diagram: { from: 'و', fromLabel: 'waw', to: 'ا', toLabel: 'alif' }, notes: ['Catatan.'], sourcePages: [115], simulation: { arabic: 'Rumusan.', indonesian: 'Terjemah.', examples: [{ label: 'أ → ب', text: 'ب أَصْلُهُ أ', steps: [{ before: 'أ', after: 'ب', arabic: 'شرح.', indonesian: 'Penjelasan.' }] }] } };
  const rule = db.saveIlalRule(base);
  assert.equal(rule.id, 17);
  const updated = db.saveIlalRule({ ...base, id: 17, title: 'Kaidah uji diubah' });
  assert.equal(updated.title, 'Kaidah uji diubah');
  assert.equal(db.deleteIlalRule(17), 1);
  assert.throws(() => db.getIlalRule(17), /tidak ditemukan/);
});
