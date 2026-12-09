const { words } = require('./qiroah-reading');

const VOWEL_META = Object.freeze({
  a: { ar: '\u064E', name: 'Fathah', irob: 'Nashab / Mabni' },
  i: { ar: '\u0650', name: 'Kasrah', irob: 'Jar / Mabni' },
  u: { ar: '\u064F', name: 'Dhammah', irob: 'Rafa\u2018 / Mabni' },
  '0': { ar: '\u0652', name: 'Sukun', irob: 'Jazm / Waqaf' },
  an: { ar: '\u064B', name: 'Fathatain', irob: 'Tanwin Nashab' },
  in: { ar: '\u064D', name: 'Kasratain', irob: 'Tanwin Jar' },
  un: { ar: '\u064C', name: 'Dhammatain', irob: 'Tanwin Rafa\u2018' },
});

const MARK_TO_KEY = Object.freeze({
  '\u064E': 'a',
  '\u0650': 'i',
  '\u064F': 'u',
  '\u0652': '0',
  '\u064B': 'an',
  '\u064D': 'in',
  '\u064C': 'un',
});

function tasykilEnding(word) {
  if (!word) return null;
  if (/[\u064B]\u0627$/u.test(word) || /\u0627[\u064B]$/u.test(word)) return 'an';
  const last = word.match(/[\p{L}][\p{M}]*$/u)?.[0] || '';
  const endings = last.match(/[\u064B-\u0650\u0652]/gu) || [];
  return endings.length === 1 ? (MARK_TO_KEY[endings[0]] || null) : null;
}

function buildTasykilTargets(textObj, readingConfig) {
  if (!textObj || typeof textObj.teks !== 'string') return [];

  const noteByStart = new Map();
  if (readingConfig && Array.isArray(readingConfig.targets)) {
    for (const t of readingConfig.targets) {
      if (t.note) noteByStart.set(t.start, t.note);
    }
  }
  for (const span of (textObj.spans || [])) {
    const firstNote = Array.isArray(span.notes) && span.notes.length ? span.notes[0].isi : (span.catatan || '');
    if (firstNote && !noteByStart.has(span.start)) {
      noteByStart.set(span.start, firstNote);
    }
  }

  const tokens = words(textObj.teks);
  const targets = [];
  for (const token of tokens) {
    const expected = tasykilEnding(token.word);
    if (!expected || !Object.hasOwn(VOWEL_META, expected)) continue;
    const meta = VOWEL_META[expected];
    const note = noteByStart.get(token.start) || `Harakat akhir pada teks acuan adalah ${meta.name} (${meta.irob}).`;
    targets.push({
      id: targets.length + 1,
      start: token.start,
      end: token.end,
      expected,
      note,
      word: token.word,
      order: targets.length,
    });
  }
  return targets;
}

function gradeTasykil(target, choice) {
  if (!target) throw new Error('Target tasykil tidak ditemukan.');
  if (!Object.hasOwn(VOWEL_META, choice)) throw new Error('Pilihan harakat tidak valid.');
  return {
    id: target.id,
    correct: choice === target.expected,
    expected: target.expected,
    choice,
    word: target.word,
    note: target.note || '',
  };
}

module.exports = { VOWEL_META, tasykilEnding, buildTasykilTargets, gradeTasykil };
