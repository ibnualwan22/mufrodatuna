// Materi baru: Nadzom Imrithi, Shorof (Tasrif Bab I–VI), Ilal.
// Validasi + label bersama, mengikuti pola lib/qiroah.js.
// Data awal (seed) berasal dari data/materi-imrithi-tasrif-ilal.json
// (ekspor yang diberikan pengguna, 50 bait / 52 mauzun / 16 kaidah).
const PROCESS_LABELS = Object.freeze({
  qalb: { name: 'Bil-qalb', gloss: 'penggantian huruf' },
  naql: { name: 'Bin-naql', gloss: 'pemindahan harakat' },
  hadhf: { name: 'Bil-ḥadhf', gloss: 'pembuangan' },
  taskin: { name: 'Iskān', gloss: 'menjadikan sukun' },
  idgham: { name: 'Idghām', gloss: 'melebur huruf sejenis' },
});
const PROCESSES = Object.keys(PROCESS_LABELS);
const LIMITS = Object.freeze({
  title: 200, arabic: 2000, translation: 1000, text: 50000,
  verses: 500, mauzuns: 500, rules: 200, examples: 50, steps: 10,
  notes: 200, summary: 2000, field: 2000,
});
function object(value, what = 'Payload materi') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${what} harus objek.`);
  return value;
}
function textId(value, what = 'ID materi') {
  if (typeof value !== 'string' || !value.trim() || value.length > LIMITS.title) throw new Error(`${what} tidak valid.`);
  return value.trim();
}
function intId(value, what = 'ID materi') {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${what} tidak valid.`);
  return value;
}
function string(value, key, max = LIMITS.field, optional = false) {
  if (optional && (value === undefined || value === null)) return '';
  if (typeof value !== 'string' || value.length > max || (!optional && !value.trim()) || !value.isWellFormed()) {
    throw new Error(`${key} tidak valid (maksimal ${max} karakter).`);
  }
  return value.trim();
}
function cleanArabic(value) {
  // Pertahankan harakat dan spasi seperti aslinya; hanya rapikan ujung.
  return String(value || '').replace(/^\s+|\s+$/g, '');
}
/** Pecah teks bait menjadi tepat dua baris: pemisah *** dulu, lalu baris baru. */
function linesFromArabic(arabic) {
  const raw = cleanArabic(arabic);
  if (!raw) throw new Error('Teks Arab bait wajib diisi.');
  let lines = raw.split('***').map((s) => s.trim()).filter(Boolean);
  if (lines.length < 2) lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length !== 2) throw new Error('Bait harus terdiri dari tepat dua baris (pisahkan dengan *** atau baris baru).');
  return lines;
}
function validateNadzomVerse(payload) {
  object(payload, 'Bait Nadzom');
  const result = {
    chapterId: textId(payload.chapterId, 'Bab Nadzom'),
    number: Number.isSafeInteger(payload.number) && payload.number > 0 ? payload.number : 0,
    translation: string(payload.translation, 'Terjemahan bait', LIMITS.translation),
  };
  if (payload.id !== undefined) result.id = textId(payload.id, 'ID bait');
  const arabic = cleanArabic(payload.arabic);
  if (!/[\u0621-\u064A]/.test(arabic)) throw new Error('Teks Arab bait harus memuat huruf Arab.');
  result.lines = linesFromArabic(arabic);
  result.arabic = result.lines.join(' *** ');
  return result;
}
function validateShorofMauzun(payload) {
  object(payload, 'Mauzun Shorof');
  const result = {
    chapterId: textId(payload.chapterId, 'Bab Tasrif'),
    title: string(payload.title, 'Judul mauzun', LIMITS.title),
    base: string(payload.base, 'Bentuk dasar mauzun', LIMITS.title),
  };
  if (payload.id !== undefined) result.id = textId(payload.id, 'ID mauzun');
  const forms = object(payload.forms, 'Bentuk-bentuk mauzun');
  result.forms = {};
  for (const [key, form] of Object.entries(forms)) {
    object(form, `Bentuk ${key}`);
    const arabic = cleanArabic(form.arabic);
    if (arabic.length > LIMITS.title) throw new Error(`Bentuk ${key} terlalu panjang.`);
    result.forms[key] = {
      arabic,
      uncertain: form.uncertain === true,
      reason: form.uncertain === true ? string(form.reason, 'Alasan keraguan', LIMITS.field, true) : '',
    };
  }
  if (!result.forms.madhi || !result.forms.madhi.arabic) {
    throw new Error('Fi‘il māḍī wajib diisi — selalu terbuka dalam permainan.');
  }
  return result;
}
function validateIlalRule(payload) {
  object(payload, 'Kaidah I‘lal');
  const result = {
    group: textId(payload.group, 'Kelompok I‘lal'),
    title: string(payload.title, 'Judul kaidah', LIMITS.title),
    summary: string(payload.summary, 'Ringkasan kaidah', LIMITS.summary),
    condition: string(payload.condition, 'Syarat kaidah', LIMITS.summary),
    change: string(payload.change, 'Perubahan kaidah', LIMITS.summary),
    outcome: string(payload.outcome, 'Hasil kaidah', LIMITS.summary),
  };
  if (payload.id !== undefined) result.id = intId(payload.id, 'ID kaidah');
  if (!Array.isArray(payload.process) || !payload.process.length || payload.process.some((p) => !PROCESSES.includes(p))) {
    throw new Error('Jenis proses I‘lal tidak valid.');
  }
  result.process = [...new Set(payload.process)];
  const diagram = object(payload.diagram, 'Diagram kaidah');
  result.diagram = {
    from: string(diagram.from, 'Diagram asal', LIMITS.title),
    fromLabel: string(diagram.fromLabel, 'Label diagram asal', LIMITS.title, true),
    to: string(diagram.to, 'Diagram hasil', LIMITS.title),
    toLabel: string(diagram.toLabel, 'Label diagram hasil', LIMITS.title, true),
  };
  if (!Array.isArray(payload.notes)) throw new Error('Catatan kaidah harus berupa daftar.');
  result.notes = payload.notes.map((n) => string(n, 'Catatan kaidah', LIMITS.field)).filter(Boolean).slice(0, LIMITS.notes);
  if (!Array.isArray(payload.sourcePages)) throw new Error('Halaman sumber harus berupa daftar angka.');
  result.sourcePages = payload.sourcePages.filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 50);
  const simulation = object(payload.simulation, 'Simulasi kaidah');
  const examples = simulation.examples;
  if (!Array.isArray(examples) || !examples.length || examples.length > LIMITS.examples) {
    throw new Error('Simulasi kaidah wajib memiliki minimal satu contoh.');
  }
  result.simulation = {
    arabic: string(simulation.arabic, 'Rumusan simulasi', LIMITS.summary),
    indonesian: string(simulation.indonesian, 'Terjemahan simulasi', LIMITS.summary),
    examples: examples.map((ex) => {
      object(ex, 'Contoh I‘lal');
      if (!Array.isArray(ex.steps) || !ex.steps.length || ex.steps.length > LIMITS.steps) {
        throw new Error('Setiap contoh I‘lal wajib memiliki minimal satu langkah.');
      }
      return {
        label: string(ex.label, 'Label contoh', LIMITS.title),
        page: Number.isSafeInteger(ex.page) && ex.page > 0 ? ex.page : null,
        kind: ex.kind === 'steps' ? 'steps' : 'steps',
        text: string(ex.text, 'Teks contoh', LIMITS.field),
        note: string(ex.note, 'Catatan contoh', LIMITS.field, true),
        steps: ex.steps.map((step) => {
          object(step, 'Langkah I‘lal');
          // Bentuk antara yang belum pasti bernilai null pada sumber
          // (disimpan sebagai '' dan ditampilkan sebagai "perlu verifikasi").
          const before = string(step.before, 'Bentuk sebelum langkah', LIMITS.title, true);
          const after = string(step.after, 'Bentuk sesudah langkah', LIMITS.title, true);
          if (!before && !after) throw new Error('Setiap langkah I‘lal wajib memiliki minimal satu bentuk (sebelum/sesudah).');
          return {
            before,
            after,
            arabic: string(step.arabic, 'Penjelasan Arab langkah', LIMITS.field),
            indonesian: string(step.indonesian, 'Penjelasan langkah', LIMITS.field),
          };
        }),
      };
    }),
  };
  return result;
}
/** Muat + periksa struktur ekspor JSON sebelum dipakai sebagai seed. */
function loadSeedData() {
  const data = require('../data/materi-imrithi-tasrif-ilal.json');
  object(data, 'Berkas ekspor materi');
  const modules = object(data.modules, 'Modul ekspor');
  const imrithi = object(modules.tasmiImrithi, 'Modul Nadzom');
  const tasrif = object(modules.tasrifBabIToVI, 'Modul Shorof');
  const ilal = object(modules.ilal, 'Modul Ilal');
  if (!Array.isArray(imrithi.chapters) || !imrithi.chapters.length) throw new Error('Ekspor Nadzom tidak memiliki bab.');
  if (!Array.isArray(tasrif.chapters) || !tasrif.chapters.length) throw new Error('Ekspor Shorof tidak memiliki bab.');
  if (!Array.isArray(ilal.rules) || !ilal.rules.length) throw new Error('Ekspor Ilal tidak memiliki kaidah.');
  return { imrithi, tasrif, ilal };
}
module.exports = {
  PROCESS_LABELS, PROCESSES, LIMITS,
  object, textId, intId, string, cleanArabic, linesFromArabic,
  validateNadzomVerse, validateShorofMauzun, validateIlalRule, loadSeedData,
};
