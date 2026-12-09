const { words, finalVowel } = require('./qiroah-reading');

const VOWEL_META = Object.freeze({
  a: { ar: '\u064E', name: 'Fathah', irob: 'Nashab' },
  i: { ar: '\u0650', name: 'Kasrah', irob: 'Jar' },
  u: { ar: '\u064F', name: 'Dhammah', irob: 'Rafa\u2018' },
});

function buildTasykilTargets(textObj, readingConfig) {
  if (!textObj || typeof textObj.teks !== 'string') return [];
  if (readingConfig && readingConfig.ready && Array.isArray(readingConfig.targets) && readingConfig.targets.length) {
    return readingConfig.targets.map((t, index) => ({
      id: t.id ?? index + 1,
      start: t.start,
      end: t.end,
      expected: t.expected,
      note: t.note || '',
      word: t.word || textObj.teks.slice(t.start, t.end),
      order: t.position ?? index,
    }));
  }

  const tokens = words(textObj.teks);
  const seen = new Set();
  const derived = [];
  for (const span of (textObj.spans || [])) {
    if (span.jenis !== 'irob' && span.jenis !== 'tanda_irob') continue;
    const token = tokens.find(t => t.start <= span.start && t.end >= span.end);
    if (!token || seen.has(token.start)) continue;
    const expected = finalVowel(token.word);
    if (!expected || !Object.hasOwn(VOWEL_META, expected)) continue;
    seen.add(token.start);
    const firstNote = Array.isArray(span.notes) && span.notes.length ? span.notes[0].isi : (span.catatan || '');
    derived.push({
      id: span.id ?? derived.length + 1,
      start: token.start,
      end: token.end,
      expected,
      note: firstNote || `Kedudukan: ${span.nilai}`,
      word: token.word,
      order: derived.length,
    });
  }
  return derived.sort((a, b) => a.start - b.start).map((item, idx) => ({ ...item, order: idx }));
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

module.exports = { VOWEL_META, buildTasykilTargets, gradeTasykil };
