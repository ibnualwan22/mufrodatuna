/**
 * Database SQLite (node:sqlite bawaan Node 24 — tanpa dependensi tambahan).
 *
 * Skema dirancang menyerupai struktur Siakad agar migrasi mudah:
 *   Program (nanti: tabel program Siakad)
 *     └─ MufrodatBab  (judul bab, urutan)
 *          └─ Mufrodat (arab + harakat, indonesia)
 */
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");
const qiroah = require('./qiroah');
const reading = require('./qiroah-reading');
const materi = require('./materi');
const tasykil = require('./qiroah-tasykil');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "..", "data", "sprint.db");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS qiroah_texts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    judul TEXT NOT NULL,
    teks TEXT NOT NULL,
    bab TEXT NOT NULL DEFAULT 'Materi sebelumnya',
    urutan INTEGER NOT NULL DEFAULT 0,
    versi INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS qiroah_spans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text_id INTEGER NOT NULL REFERENCES qiroah_texts(id) ON DELETE CASCADE,
    start INTEGER NOT NULL CHECK(start >= 0),
    end INTEGER NOT NULL CHECK(end > start),
    jenis TEXT NOT NULL CHECK(jenis IN ('shigot', 'kalimat', 'irob', 'tanda_irob')),
    nilai TEXT NOT NULL,
    catatan TEXT NOT NULL DEFAULT '',
    detektif_salah TEXT NOT NULL DEFAULT '',
    detektif_koreksi TEXT NOT NULL DEFAULT '',
    CHECK(jenis != 'kalimat' OR nilai IN ('isim', 'fi''l', 'harf'))
  );
  CREATE INDEX IF NOT EXISTS qiroah_spans_text_id ON qiroah_spans(text_id);
  CREATE TABLE IF NOT EXISTS qiroah_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    span_id INTEGER NOT NULL REFERENCES qiroah_spans(id) ON DELETE CASCADE,
    urutan INTEGER NOT NULL DEFAULT 0,
    judul TEXT NOT NULL,
    isi TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS qiroah_relations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text_id INTEGER NOT NULL REFERENCES qiroah_texts(id) ON DELETE CASCADE,
    jenis TEXT NOT NULL,
    dari TEXT NOT NULL,
    ke TEXT NOT NULL,
    label TEXT NOT NULL,
    catatan TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS qiroah_reading_configs (
    text_id INTEGER PRIMARY KEY REFERENCES qiroah_texts(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    source_version INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS qiroah_reading_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text_id INTEGER NOT NULL REFERENCES qiroah_texts(id) ON DELETE CASCADE,
    start INTEGER NOT NULL,
    end INTEGER NOT NULL,
    expected TEXT NOT NULL CHECK(expected IN ('a','i','u')),
    note TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    UNIQUE(text_id,start,end)
  );
  CREATE INDEX IF NOT EXISTS qiroah_reading_targets_text ON qiroah_reading_targets(text_id,position);
  CREATE TABLE IF NOT EXISTS programs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS babs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    judul TEXT NOT NULL,
    urutan INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS words (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bab_id INTEGER NOT NULL REFERENCES babs(id) ON DELETE CASCADE,
    arab TEXT NOT NULL,
    indonesia TEXT NOT NULL
  );
`);

// Additive migration for databases created before chapter and revision support.
const textColumns = new Set(db.prepare('PRAGMA table_info(qiroah_texts)').all().map(c => c.name));
for (const [name, sql] of [['bab', "TEXT NOT NULL DEFAULT 'Materi sebelumnya'"], ['urutan', 'INTEGER NOT NULL DEFAULT 0'], ['versi', 'INTEGER NOT NULL DEFAULT 1']]) {
  if (!textColumns.has(name)) db.exec(`ALTER TABLE qiroah_texts ADD COLUMN ${name} ${sql}`);
}
const spanColumns = new Set(db.prepare('PRAGMA table_info(qiroah_spans)').all().map(c => c.name));
for (const [name, sql] of [['detektif_salah', "TEXT NOT NULL DEFAULT ''"], ['detektif_koreksi', "TEXT NOT NULL DEFAULT ''"]]) {
  if (!spanColumns.has(name)) db.exec(`ALTER TABLE qiroah_spans ADD COLUMN ${name} ${sql}`);
}
// Preserve legacy single notes as editable dynamic note records.
db.exec(`INSERT INTO qiroah_notes (span_id,urutan,judul,isi)
  SELECT s.id,0,CASE s.jenis WHEN 'shigot' THEN 'Shigot' WHEN 'kalimat' THEN 'Kalimat' WHEN 'irob' THEN 'I‘rob' ELSE 'Tanda i‘rob' END,s.catatan
  FROM qiroah_spans s WHERE TRIM(s.catatan)<>'' AND NOT EXISTS (SELECT 1 FROM qiroah_notes n WHERE n.span_id=s.id)`);

// ---------------- materi baru: Nadzom Imrithi, Shorof, Ilal ----------------
// Pola sama seperti Qiroah: tabel + seed sekali (marker) dari berkas ekspor.
db.exec(`
  CREATE TABLE IF NOT EXISTS materi_imrithi_chapters (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS materi_imrithi_verses (
    id TEXT PRIMARY KEY, chapter_id TEXT NOT NULL REFERENCES materi_imrithi_chapters(id),
    number INTEGER NOT NULL, arabic TEXT NOT NULL, translation TEXT NOT NULL DEFAULT '',
    lines TEXT NOT NULL DEFAULT '[]');
  CREATE INDEX IF NOT EXISTS materi_imrithi_verses_chapter ON materi_imrithi_verses(chapter_id, number);
  CREATE TABLE IF NOT EXISTS materi_tasrif_chapters (
    id TEXT PRIMARY KEY, number INTEGER NOT NULL, title TEXT NOT NULL,
    pattern TEXT NOT NULL DEFAULT '', representative TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '', shighat TEXT NOT NULL DEFAULT '[]',
    column_headers TEXT NOT NULL DEFAULT '[]');
  CREATE TABLE IF NOT EXISTS materi_tasrif_mauzuns (
    id TEXT PRIMARY KEY, chapter_id TEXT NOT NULL REFERENCES materi_tasrif_chapters(id),
    title TEXT NOT NULL, base TEXT NOT NULL DEFAULT '', forms TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS materi_tasrif_mauzuns_chapter ON materi_tasrif_mauzuns(chapter_id, position);
  CREATE TABLE IF NOT EXISTS materi_ilal_groups (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, range TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS materi_ilal_rules (
    id INTEGER PRIMARY KEY, group_id TEXT NOT NULL REFERENCES materi_ilal_groups(id),
    title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', condition TEXT NOT NULL DEFAULT '',
    change TEXT NOT NULL DEFAULT '', outcome TEXT NOT NULL DEFAULT '',
    process TEXT NOT NULL DEFAULT '[]', diagram TEXT NOT NULL DEFAULT '{}',
    notes TEXT NOT NULL DEFAULT '[]', source_pages TEXT NOT NULL DEFAULT '[]',
    simulation TEXT NOT NULL DEFAULT '{}');
  CREATE INDEX IF NOT EXISTS materi_ilal_rules_group ON materi_ilal_rules(group_id, id);
  CREATE TABLE IF NOT EXISTS materi_seed_state (name TEXT PRIMARY KEY);
`);

function seedMateri() {
  if (db.prepare('SELECT 1 FROM materi_seed_state WHERE name=?').get('imrithi-tasrif-ilal-v1')) return;
  const { imrithi, tasrif, ilal } = materi.loadSeedData();
  db.exec('BEGIN IMMEDIATE');
  try {
    imrithi.chapters.forEach((ch, ci) => {
      db.prepare('INSERT OR IGNORE INTO materi_imrithi_chapters (id,title,position) VALUES (?,?,?)').run(ch.id, ch.title, ci);
      ch.verses.forEach((v) => {
        const validated = materi.validateNadzomVerse({ id: v.id, chapterId: ch.id, number: v.number, arabic: v.arabic, translation: v.translation });
        db.prepare('INSERT OR REPLACE INTO materi_imrithi_verses (id,chapter_id,number,arabic,translation,lines) VALUES (?,?,?,?,?,?)')
          .run(validated.id, validated.chapterId, validated.number, validated.arabic, validated.translation, JSON.stringify(validated.lines));
      });
    });
    tasrif.chapters.forEach((ch) => {
      db.prepare('INSERT OR IGNORE INTO materi_tasrif_chapters (id,number,title,pattern,representative,source,shighat,column_headers) VALUES (?,?,?,?,?,?,?,?)')
        .run(ch.id, ch.number, ch.title, ch.pattern, ch.representative, ch.source || '', JSON.stringify(ch.shighat), JSON.stringify(ch.columnHeaders));
      ch.mauzuns.forEach((m, mi) => {
        const validated = materi.validateShorofMauzun({ id: m.id, chapterId: ch.id, title: m.title, base: m.base, forms: m.forms });
        db.prepare('INSERT OR REPLACE INTO materi_tasrif_mauzuns (id,chapter_id,title,base,forms,position) VALUES (?,?,?,?,?,?)')
          .run(validated.id, validated.chapterId, validated.title, validated.base, JSON.stringify(validated.forms), mi);
      });
    });
    ilal.groups.forEach((g, gi) => {
      db.prepare('INSERT OR IGNORE INTO materi_ilal_groups (id,title,range,description,position) VALUES (?,?,?,?,?)').run(g.id, g.title, g.range || '', g.description || '', gi);
    });
    ilal.rules.forEach((r) => {
      const validated = materi.validateIlalRule(r);
      db.prepare('INSERT OR REPLACE INTO materi_ilal_rules (id,group_id,title,summary,condition,change,outcome,process,diagram,notes,source_pages,simulation) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(validated.id, validated.group, validated.title, validated.summary, validated.condition, validated.change, validated.outcome, JSON.stringify(validated.process), JSON.stringify(validated.diagram), JSON.stringify(validated.notes), JSON.stringify(validated.sourcePages), JSON.stringify(validated.simulation));
    });
    db.prepare('INSERT INTO materi_seed_state (name) VALUES (?)').run('imrithi-tasrif-ilal-v1');
    db.exec('COMMIT');
    console.log('✅ Seed materi selesai: Nadzom Imrithi, Shorof Bab I–VI, Ilal 16 kaidah.');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
seedMateri();

/* ---------------- materi: Nadzom ---------------- */
function listNadzomChapters() {
  return db.prepare(`SELECT c.id, c.title, c.position, COUNT(v.id) AS count
    FROM materi_imrithi_chapters c LEFT JOIN materi_imrithi_verses v ON v.chapter_id=c.id
    GROUP BY c.id ORDER BY c.position, c.id`).all();
}
function getNadzomChapter(chapterId) {
  materi.textId(chapterId, 'Bab Nadzom');
  const chapter = db.prepare('SELECT id, title, position FROM materi_imrithi_chapters WHERE id=?').get(chapterId);
  if (!chapter) throw new Error('Bab Nadzom tidak ditemukan.');
  chapter.verses = db.prepare('SELECT id, chapter_id, number, arabic, translation, lines FROM materi_imrithi_verses WHERE chapter_id=? ORDER BY number, id').all(chapterId)
    .map((v) => ({ ...v, lines: JSON.parse(v.lines) }));
  return chapter;
}
function getNadzomVerse(id) {
  materi.textId(id, 'ID bait');
  const verse = db.prepare('SELECT id, chapter_id, number, arabic, translation, lines FROM materi_imrithi_verses WHERE id=?').get(id);
  if (!verse) throw new Error('Bait Nadzom tidak ditemukan.');
  return { ...verse, lines: JSON.parse(verse.lines) };
}
function saveNadzomVerse(payload) {
  const v = materi.validateNadzomVerse(payload);
  if (!db.prepare('SELECT 1 FROM materi_imrithi_chapters WHERE id=?').get(v.chapterId)) throw new Error('Bab Nadzom tidak ditemukan.');
  if (v.id) {
    const changed = db.prepare('UPDATE materi_imrithi_verses SET chapter_id=?, number=?, arabic=?, translation=?, lines=? WHERE id=?')
      .run(v.chapterId, v.number, v.arabic, v.translation, JSON.stringify(v.lines), v.id).changes;
    if (!changed) throw new Error('Bait Nadzom tidak ditemukan.');
    return getNadzomVerse(v.id);
  }
  const id = `${v.chapterId}-${v.number}`;
  if (db.prepare('SELECT 1 FROM materi_imrithi_verses WHERE id=?').get(id)) throw new Error('Nomor bait sudah dipakai di bab ini.');
  db.prepare('INSERT INTO materi_imrithi_verses (id,chapter_id,number,arabic,translation,lines) VALUES (?,?,?,?,?,?)')
    .run(id, v.chapterId, v.number, v.arabic, v.translation, JSON.stringify(v.lines));
  return getNadzomVerse(id);
}
function deleteNadzomVerse(id) {
  materi.textId(id, 'ID bait');
  const deleted = db.prepare('DELETE FROM materi_imrithi_verses WHERE id=?').run(id).changes;
  if (!deleted) throw new Error('Bait Nadzom tidak ditemukan.');
  return deleted;
}
/* ---------------- materi: Shorof ---------------- */
function listShorofChapters() {
  return db.prepare(`SELECT c.id, c.number, c.title, c.pattern, c.representative, c.source, c.shighat, c.column_headers, COUNT(m.id) AS count
    FROM materi_tasrif_chapters c LEFT JOIN materi_tasrif_mauzuns m ON m.chapter_id=c.id
    GROUP BY c.id ORDER BY c.number, c.id`).all()
    .map((c) => ({ ...c, shighat: JSON.parse(c.shighat), columnHeaders: JSON.parse(c.column_headers) }));
}
function getShorofChapter(chapterId) {
  materi.textId(chapterId, 'Bab Tasrif');
  const chapter = db.prepare('SELECT id, number, title, pattern, representative, source, shighat, column_headers FROM materi_tasrif_chapters WHERE id=?').get(chapterId);
  if (!chapter) throw new Error('Bab Tasrif tidak ditemukan.');
  chapter.shighat = JSON.parse(chapter.shighat);
  chapter.columnHeaders = JSON.parse(chapter.column_headers);
  chapter.mauzuns = db.prepare('SELECT id, chapter_id, title, base, forms, position FROM materi_tasrif_mauzuns WHERE chapter_id=? ORDER BY position, id').all(chapterId)
    .map((m) => ({ ...m, forms: JSON.parse(m.forms) }));
  return chapter;
}
function getShorofMauzun(id) {
  materi.textId(id, 'ID mauzun');
  const mauzun = db.prepare('SELECT id, chapter_id, title, base, forms, position FROM materi_tasrif_mauzuns WHERE id=?').get(id);
  if (!mauzun) throw new Error('Mauzun tidak ditemukan.');
  return { ...mauzun, forms: JSON.parse(mauzun.forms) };
}
function saveShorofMauzun(payload) {
  const m = materi.validateShorofMauzun(payload);
  if (!db.prepare('SELECT 1 FROM materi_tasrif_chapters WHERE id=?').get(m.chapterId)) throw new Error('Bab Tasrif tidak ditemukan.');
  if (m.id) {
    const changed = db.prepare('UPDATE materi_tasrif_mauzuns SET chapter_id=?, title=?, base=?, forms=? WHERE id=?')
      .run(m.chapterId, m.title, m.base, JSON.stringify(m.forms), m.id).changes;
    if (!changed) throw new Error('Mauzun tidak ditemukan.');
    return getShorofMauzun(m.id);
  }
  const last = db.prepare("SELECT id FROM materi_tasrif_mauzuns WHERE chapter_id=? AND id LIKE ? ORDER BY id DESC LIMIT 1").get(m.chapterId, `${m.chapterId}-m%`);
  const next = last ? Number(String(last.id).slice(-2)) + 1 : 1;
  const id = `${m.chapterId}-m${String(next).padStart(2, '0')}`;
  const position = db.prepare('SELECT COALESCE(MAX(position),-1)+1 AS p FROM materi_tasrif_mauzuns WHERE chapter_id=?').get(m.chapterId).p;
  db.prepare('INSERT INTO materi_tasrif_mauzuns (id,chapter_id,title,base,forms,position) VALUES (?,?,?,?,?,?)')
    .run(id, m.chapterId, m.title, m.base, JSON.stringify(m.forms), position);
  return getShorofMauzun(id);
}
function deleteShorofMauzun(id) {
  materi.textId(id, 'ID mauzun');
  const deleted = db.prepare('DELETE FROM materi_tasrif_mauzuns WHERE id=?').run(id).changes;
  if (!deleted) throw new Error('Mauzun tidak ditemukan.');
  return deleted;
}
/* ---------------- materi: Ilal ---------------- */
function listIlalGroups() {
  return db.prepare(`SELECT g.id, g.title, g.range, g.description, g.position, COUNT(r.id) AS count
    FROM materi_ilal_groups g LEFT JOIN materi_ilal_rules r ON r.group_id=g.id
    GROUP BY g.id ORDER BY g.position, g.id`).all();
}
function listIlalRules() {
  return db.prepare('SELECT id, group_id, title, summary, process FROM materi_ilal_rules ORDER BY id').all()
    .map((r) => ({ ...r, process: JSON.parse(r.process) }));
}
function getIlalRule(id) {
  materi.intId(id, 'ID kaidah');
  const rule = db.prepare('SELECT * FROM materi_ilal_rules WHERE id=?').get(id);
  if (!rule) throw new Error('Kaidah I‘lal tidak ditemukan.');
  return { ...rule, process: JSON.parse(rule.process), diagram: JSON.parse(rule.diagram), notes: JSON.parse(rule.notes), sourcePages: JSON.parse(rule.source_pages), simulation: JSON.parse(rule.simulation) };
}
function saveIlalRule(payload) {
  const r = materi.validateIlalRule(payload);
  if (!db.prepare('SELECT 1 FROM materi_ilal_groups WHERE id=?').get(r.group)) throw new Error('Kelompok I‘lal tidak ditemukan.');
  if (r.id) {
    const changed = db.prepare('UPDATE materi_ilal_rules SET group_id=?, title=?, summary=?, condition=?, change=?, outcome=?, process=?, diagram=?, notes=?, source_pages=?, simulation=? WHERE id=?')
      .run(r.group, r.title, r.summary, r.condition, r.change, r.outcome, JSON.stringify(r.process), JSON.stringify(r.diagram), JSON.stringify(r.notes), JSON.stringify(r.sourcePages), JSON.stringify(r.simulation), r.id).changes;
    if (!changed) throw new Error('Kaidah I‘lal tidak ditemukan.');
    return getIlalRule(r.id);
  }
  const id = Number(db.prepare('INSERT INTO materi_ilal_rules (group_id,title,summary,condition,change,outcome,process,diagram,notes,source_pages,simulation) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(r.group, r.title, r.summary, r.condition, r.change, r.outcome, JSON.stringify(r.process), JSON.stringify(r.diagram), JSON.stringify(r.notes), JSON.stringify(r.sourcePages), JSON.stringify(r.simulation)).lastInsertRowid);
  return getIlalRule(id);
}
function deleteIlalRule(id) {
  materi.intId(id, 'ID kaidah');
  const deleted = db.prepare('DELETE FROM materi_ilal_rules WHERE id=?').run(id).changes;
  if (!deleted) throw new Error('Kaidah I‘lal tidak ditemukan.');
  return deleted;
}

function seed() {
  const n = db.prepare("SELECT COUNT(*) AS c FROM programs").get().c;
  if (n > 0) return;
  console.log("🌱 Seed database mufrodat...");

  const { WORDS } = require("../data/words");
  // tema -> [program, bab]
  const MAP = {
    sekolah: ["I'dad Lughawi", "Bab 1 — Fi al-Madrasah (di Sekolah)"],
    rumah: ["I'dad Lughawi", "Bab 2 — Fi al-Bait (di Rumah)"],
    keluarga: ["Mutawassith", "Bab 1 — al-Usrah (Keluarga)"],
    alam: ["Mutawassith", "Bab 2 — al-Alam wa al-Waqt (Alam & Waktu)"],
    ibadah: ["Mutawassith", "Bab 3 — al-Masjid wa al-Ibadah"],
  };
  const progIds = {}, babIds = {};
  const insP = db.prepare("INSERT INTO programs (nama) VALUES (?)");
  const insB = db.prepare("INSERT INTO babs (program_id, judul, urutan) VALUES (?, ?, ?)");
  const insW = db.prepare("INSERT INTO words (bab_id, arab, indonesia) VALUES (?, ?, ?)");

  let urutan = 0;
  for (const w of WORDS) {
    const [prog, bab] = MAP[w.tema] || MAP.sekolah;
    if (!progIds[prog]) progIds[prog] = Number(insP.run(prog).lastInsertRowid);
    const bk = prog + "|" + bab;
    if (!babIds[bk]) babIds[bk] = Number(insB.run(progIds[prog], bab, urutan++).lastInsertRowid);
    insW.run(babIds[bk], w.ar, w.id);
  }
  console.log(`✅ Seed selesai: ${Object.keys(progIds).length} program, ${Object.keys(babIds).length} bab, ${WORDS.length} kata.`);
}
seed();

function getQiroahText(id) {
  qiroah.id(id);
  const text = db.prepare('SELECT id, judul, teks, bab, urutan, versi FROM qiroah_texts WHERE id = ?').get(id);
  if (!text) throw new Error('Teks Qiroah tidak ditemukan.');
  const spans = db.prepare('SELECT id, text_id, start, end, jenis, nilai, catatan, detektif_salah, detektif_koreksi FROM qiroah_spans WHERE text_id = ? ORDER BY id').all(id);
  const notes = db.prepare('SELECT n.id, n.span_id, n.urutan, n.judul, n.isi FROM qiroah_notes n JOIN qiroah_spans s ON s.id=n.span_id WHERE s.text_id=? ORDER BY n.urutan,n.id').all(id);
  const bySpan = new Map();
  for (const note of notes) { if (!bySpan.has(note.span_id)) bySpan.set(note.span_id, []); bySpan.get(note.span_id).push(note); }
  return { ...text, spans: spans.map(s => ({ ...s, notes: bySpan.get(s.id) || [] })), relations: db.prepare('SELECT id, jenis, dari, ke, label, catatan FROM qiroah_relations WHERE text_id=? ORDER BY id').all(id) };
}
function saveQiroahText(payload) {
  const text = qiroah.validateSave(payload);
  db.exec('BEGIN IMMEDIATE');
  try {
    let id = text.id;
    if (id === undefined) {
      id = Number(db.prepare('INSERT INTO qiroah_texts (judul, teks, bab, urutan) VALUES (?, ?, ?, COALESCE((SELECT MAX(urutan)+1 FROM qiroah_texts WHERE bab=?),0))').run(text.judul, text.teks, text.bab, text.bab).lastInsertRowid);
    } else {
      const previous = db.prepare('SELECT teks, versi FROM qiroah_texts WHERE id=?').get(id);
      if (!previous) throw new Error('Teks Qiroah tidak ditemukan.');
      if (previous.teks !== text.teks) for (const span of text.spans) {
        if (!span.id) continue;
        const old = db.prepare('SELECT start,end FROM qiroah_spans WHERE id=? AND text_id=?').get(span.id,id);
        if (!old) continue;
        const priorSlice=previous.teks.slice(old.start,old.end),nextSlice=text.teks.slice(span.start,span.end);
        if (priorSlice!==nextSlice) throw new Error('Salah satu anotasi berubah bersama teksnya. Pilih ulang bagian itu sebagai anotasi baru agar catatan dan hubungan tidak bergeser.');
      }
      db.prepare('UPDATE qiroah_texts SET judul=?, teks=?, bab=?, versi=versi+? WHERE id=?').run(text.judul, text.teks, text.bab, previous.teks === text.teks ? 0 : 1, id);
    }
    const kept = new Set();
    for (const span of text.spans) {
      let spanId = span.id;
      if (spanId && db.prepare('SELECT id FROM qiroah_spans WHERE id=? AND text_id=?').get(spanId,id)) {
        db.prepare('UPDATE qiroah_spans SET start=?,end=?,jenis=?,nilai=?,catatan=?,detektif_salah=?,detektif_koreksi=? WHERE id=?').run(span.start,span.end,span.jenis,span.nilai,span.catatan,span.detektifSalah,span.detektifKoreksi,spanId);
      } else {
        spanId = Number(db.prepare('INSERT INTO qiroah_spans (text_id,start,end,jenis,nilai,catatan,detektif_salah,detektif_koreksi) VALUES (?,?,?,?,?,?,?,?)').run(id,span.start,span.end,span.jenis,span.nilai,span.catatan,span.detektifSalah,span.detektifKoreksi).lastInsertRowid);
      }
      kept.add(spanId);
      const priorNotes = db.prepare('SELECT id FROM qiroah_notes WHERE span_id=?').all(spanId).map(n=>n.id);
      const keptNotes = new Set();
      span.notes.forEach((note,index)=>{
        if (note.id && priorNotes.includes(note.id)) { db.prepare('UPDATE qiroah_notes SET urutan=?,judul=?,isi=? WHERE id=?').run(index,note.judul,note.isi,note.id); keptNotes.add(note.id); }
        else { const noteId=Number(db.prepare('INSERT INTO qiroah_notes (span_id,urutan,judul,isi) VALUES (?,?,?,?)').run(spanId,index,note.judul,note.isi).lastInsertRowid); keptNotes.add(noteId); }
      });
      for (const noteId of priorNotes) if(!keptNotes.has(noteId)) db.prepare('DELETE FROM qiroah_notes WHERE id=?').run(noteId);
    }
    const oldSpans = db.prepare('SELECT id FROM qiroah_spans WHERE text_id=?').all(id).map(s=>s.id);
    for (const spanId of oldSpans) if(!kept.has(spanId)) db.prepare('DELETE FROM qiroah_spans WHERE id=?').run(spanId);
    const keptRelations=new Set();
    for(const relation of text.relations){
      for(const endpoint of [relation.dari,relation.ke]){
        const value=String(endpoint);
        if(value.startsWith('taqdir:'))continue;
        if(!Number.isSafeInteger(Number(value))||!kept.has(Number(value)))throw new Error('Hubungan merujuk ke anotasi yang belum ada atau sudah dihapus. Periksa kembali bagian yang terhubung.');
      }
      if(relation.id&&db.prepare('SELECT id FROM qiroah_relations WHERE id=? AND text_id=?').get(relation.id,id)){
        db.prepare('UPDATE qiroah_relations SET jenis=?,dari=?,ke=?,label=?,catatan=? WHERE id=?').run(relation.jenis,String(relation.dari),String(relation.ke),relation.label,relation.catatan,relation.id);keptRelations.add(relation.id);
      }else{const rid=Number(db.prepare('INSERT INTO qiroah_relations (text_id,jenis,dari,ke,label,catatan) VALUES (?,?,?,?,?,?)').run(id,relation.jenis,String(relation.dari),String(relation.ke),relation.label,relation.catatan).lastInsertRowid);keptRelations.add(rid);}
    }
    const oldRelations=db.prepare('SELECT id FROM qiroah_relations WHERE text_id=?').all(id).map(r=>r.id);
    for(const rid of oldRelations)if(!keptRelations.has(rid))db.prepare('DELETE FROM qiroah_relations WHERE id=?').run(rid);
    const saved = getQiroahText(id);
    db.exec('COMMIT');
    return saved;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function getQiroahReading(id,withKeys=false) {
  const text=getQiroahText(id);
  const config=db.prepare('SELECT revision,source_version FROM qiroah_reading_configs WHERE text_id=?').get(id);
  const targets=db.prepare('SELECT id,start,end,expected,note,position FROM qiroah_reading_targets WHERE text_id=? ORDER BY position,id').all(id);
  const ready=Boolean(config&&config.source_version===text.versi&&targets.length);
  return {textId:id,revision:config?.revision||0,sourceVersion:config?.source_version||text.versi,ready,
    targets:targets.map(target=>({...target,word:text.teks.slice(target.start,target.end),...(!withKeys?{expected:undefined,note:undefined}:{})}))};
}

function getQiroahTasykil(id,withKeys=false) {
  const text=getQiroahText(id);
  const readingCfg=getQiroahReading(id,true);
  const targets=tasykil.buildTasykilTargets(text,readingCfg);
  return {
    textId:text.id,judul:text.judul,bab:text.bab,versi:text.versi,teks:text.teks,
    ready:targets.length>0,
    targets:targets.map(t=>({...t,...(!withKeys?{expected:undefined,note:undefined}:{})})),
  };
}

function saveQiroahReading(payload) {
  qiroah.object(payload);const id=qiroah.id(payload.id),text=getQiroahText(id);
  if(!Number.isSafeInteger(payload.revision)||payload.revision<0||payload.sourceVersion!==text.versi)throw new Error('Versi bacaan berubah. Muat ulang sebelum mengatur latihan membaca.');
  const targets=reading.validateTargets(text.teks,payload.targets);
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous=db.prepare('SELECT revision FROM qiroah_reading_configs WHERE text_id=?').get(id);
    if((previous?.revision||0)!==payload.revision)throw new Error('Target membaca sudah berubah. Muat ulang sebelum menyimpan.');
    const revision=payload.revision+1;
    db.prepare(`INSERT INTO qiroah_reading_configs (text_id,revision,source_version,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(text_id) DO UPDATE SET revision=excluded.revision,source_version=excluded.source_version,updated_at=excluded.updated_at`)
      .run(id,revision,text.versi,new Date().toISOString());
    const existing=db.prepare('SELECT id,start,end FROM qiroah_reading_targets WHERE text_id=?').all(id);
    const kept=new Set();
    for(const target of targets) {
      const prior=existing.find(item=>item.start===target.start&&item.end===target.end);
      if(prior) {
        db.prepare('UPDATE qiroah_reading_targets SET expected=?,note=?,position=? WHERE id=?')
          .run(target.expected,target.note,target.order,prior.id);
        kept.add(prior.id);
      } else {
        const result=db.prepare('INSERT INTO qiroah_reading_targets (text_id,start,end,expected,note,position) VALUES (?,?,?,?,?,?)')
          .run(id,target.start,target.end,target.expected,target.note,target.order);
        kept.add(Number(result.lastInsertRowid));
      }
    }
    for(const prior of existing)if(!kept.has(prior.id))db.prepare('DELETE FROM qiroah_reading_targets WHERE id=?').run(prior.id);
    db.exec('COMMIT');return getQiroahReading(id,true);
  }catch(error){db.exec('ROLLBACK');throw error;}
}

// Insert the requested practice passage once per database. A marker keeps an
// intentional admin deletion from being undone on the next server restart.
db.exec('CREATE TABLE IF NOT EXISTS qiroah_seed_state (name TEXT PRIMARY KEY)');
if (!db.prepare('SELECT 1 FROM qiroah_seed_state WHERE name=?').get('air-bersuci-v1')) {
  const example = require('../data/qiroah-example');
  if (!db.prepare('SELECT 1 FROM qiroah_texts WHERE judul=? AND teks=?').get(example.judul, example.teks)) {
    saveQiroahText(example);
  }
  db.prepare('INSERT INTO qiroah_seed_state (name) VALUES (?)').run('air-bersuci-v1');
}

if(!db.prepare('SELECT 1 FROM qiroah_seed_state WHERE name=?').get('irob-reading-v1')) {
  const teks='كَتَبَ الطَّالِبُ الدَّرْسَ بِالْقَلَمِ.';
  let sample=db.prepare('SELECT id FROM qiroah_texts WHERE judul=? AND teks=?').get('Pelajar Menulis',teks);
  if(!sample)sample=saveQiroahText({judul:'Pelajar Menulis',bab:'Latihan I‘rab Suara',teks,spans:[],relations:[]});
  const current=getQiroahReading(sample.id,true);
  if(!current.revision) {
    const parts=['الطَّالِبُ','الدَّرْسَ','بِالْقَلَمِ'];
    saveQiroahReading({id:sample.id,revision:0,sourceVersion:current.sourceVersion,
      targets:parts.map((word,index)=>({start:teks.indexOf(word),end:teks.indexOf(word)+word.length,
        expected:['u','a','i'][index],note:['Pelaku (fa‘il) dibaca rafa‘.','Objek (maf‘ul bih) dibaca nashab.','Kata setelah huruf jar dibaca jar.'][index]}))});
  }
  db.prepare('INSERT INTO qiroah_seed_state (name) VALUES (?)').run('irob-reading-v1');
}

if(!db.prepare('SELECT 1 FROM qiroah_seed_state WHERE name=?').get('irob-reading-pilot-v2')) {
  for(const example of require('../data/qiroah-reading-examples')) {
    if(db.prepare('SELECT 1 FROM qiroah_texts WHERE judul=? AND teks=?').get(example.judul,example.teks))continue;
    const text=saveQiroahText({...example,spans:[],relations:[]});
    saveQiroahReading({id:text.id,revision:0,sourceVersion:text.versi,targets:example.targets});
  }
  db.prepare('INSERT INTO qiroah_seed_state (name) VALUES (?)').run('irob-reading-pilot-v2');
}

if(!db.prepare('SELECT 1 FROM qiroah_seed_state WHERE name=?').get('fathul-qarib-wudhu-v1')) {
  for(const example of require('../data/qiroah-fathul-qarib-wudhu')) {
    if(db.prepare('SELECT 1 FROM qiroah_texts WHERE judul=? AND teks=?').get(example.judul,example.teks))continue;
    const text=saveQiroahText({judul:example.judul,bab:example.bab,teks:example.teks,spans:example.spans,relations:[]});
    saveQiroahReading({id:text.id,revision:0,sourceVersion:text.versi,targets:example.targets});
  }
  db.prepare('INSERT INTO qiroah_seed_state (name) VALUES (?)').run('fathul-qarib-wudhu-v1');
}

module.exports = {
  listQiroahTexts: () => db.prepare('SELECT id, judul, teks, bab, urutan, versi FROM qiroah_texts ORDER BY bab,urutan,id').all(),
  getQiroahText,
  saveQiroahText,
  getQiroahReading,
  getQiroahTasykil,
  saveQiroahReading,
  listNadzomChapters,
  getNadzomChapter,
  getNadzomVerse,
  saveNadzomVerse,
  deleteNadzomVerse,
  listShorofChapters,
  getShorofChapter,
  getShorofMauzun,
  saveShorofMauzun,
  deleteShorofMauzun,
  listIlalGroups,
  listIlalRules,
  getIlalRule,
  saveIlalRule,
  deleteIlalRule,
  deleteQiroahText: (id) => {
    qiroah.id(id);
    const deleted = db.prepare('DELETE FROM qiroah_texts WHERE id = ?').run(id).changes;
    if (!deleted) throw new Error('Teks Qiroah tidak ditemukan.');
    return deleted;
  },
  listPrograms: () =>
    db.prepare(`SELECT p.id, p.nama, COUNT(DISTINCT b.id) AS jml_bab, COUNT(w.id) AS jml_kata
      FROM programs p LEFT JOIN babs b ON b.program_id = p.id
      LEFT JOIN words w ON w.bab_id = b.id GROUP BY p.id ORDER BY p.id`).all(),

  getBabs: (programId) =>
    db.prepare(`SELECT b.id, b.judul, b.urutan, COUNT(w.id) AS jml_kata FROM babs b
      LEFT JOIN words w ON w.bab_id = b.id WHERE b.program_id = ?
      GROUP BY b.id ORDER BY b.urutan, b.id`).all(programId),

  getWords: (babId) =>
    db.prepare("SELECT id, arab, indonesia FROM words WHERE bab_id = ? ORDER BY id").all(babId),

  /** Pool kata dari beberapa bab (untuk game). */
  getPool: (babIds) => {
    if (!babIds.length) return [];
    const ph = babIds.map(() => "?").join(",");
    return db.prepare(`SELECT id, arab, indonesia FROM words WHERE bab_id IN (${ph})`).all(...babIds);
  },

  addProgram: (nama) => Number(db.prepare("INSERT INTO programs (nama) VALUES (?)").run(nama).lastInsertRowid),
  addBab: (programId, judul) => {
    const u = db.prepare("SELECT COALESCE(MAX(urutan), -1)+1 AS u FROM babs WHERE program_id = ?").get(programId).u;
    return Number(db.prepare("INSERT INTO babs (program_id, judul, urutan) VALUES (?, ?, ?)").run(programId, judul, u).lastInsertRowid);
  },
  addWord: (babId, arab, indonesia) =>
    Number(db.prepare("INSERT INTO words (bab_id, arab, indonesia) VALUES (?, ?, ?)").run(babId, arab, indonesia).lastInsertRowid),
  updateWord: (id, arab, indonesia) =>
    db.prepare("UPDATE words SET arab = ?, indonesia = ? WHERE id = ?").run(arab, indonesia, id).changes,
  deleteWord: (id) => db.prepare("DELETE FROM words WHERE id = ?").run(id).changes,
  updateBab: (id, judul) => db.prepare("UPDATE babs SET judul = ? WHERE id = ?").run(judul, id).changes,
  deleteBab: (id) => db.prepare("DELETE FROM babs WHERE id = ?").run(id).changes,
};
