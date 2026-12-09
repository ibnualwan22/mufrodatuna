const express = require('express');
const store = require('./quran-store');
const { skeleton } = require('./quran-data');

function tokenizeVerse(text) {
  const raw = String(text || '').trim().split(/\s+/).filter(Boolean);
  const words = [];
  for (const tok of raw) {
    if (!/[\u0621-\u064a\u0671]/u.test(tok) && words.length) {
      words[words.length - 1] += ' ' + tok;
    } else if (/[\u0621-\u064a\u0671]/u.test(tok)) {
      words.push(tok);
    }
  }
  return words;
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildOptions(targetWord, pool) {
  const targetSkel = skeleton(targetWord);
  const seen = new Set([targetSkel]);
  const distractors = [];
  for (const candidate of shuffle(pool)) {
    const sk = skeleton(candidate);
    if (!sk || seen.has(sk)) continue;
    seen.add(sk);
    distractors.push(candidate);
    if (distractors.length >= 3) break;
  }
  return shuffle([targetWord, ...distractors]);
}

function buildPassagePayload(passage, mode = 'surah', isContinuation = false) {
  const verses = passage.verses.map((v) => ({
    ayah: v.ayah,
    words: tokenizeVerse(v.text),
  })).filter((v) => v.words.length > 0);

  const ownWords = verses.flatMap((v) => v.words);
  const extraWords = store.distractorTexts(passage.surah.id).flatMap(tokenizeVerse);
  const pool = [...new Set([...ownWords, ...extraWords])];

  const firstLen = verses[0]?.words.length || 0;
  const anchorCount = isContinuation
    ? 0
    : mode === 'random'
      ? Math.min(3, Math.max(1, Math.floor(firstLen / 3)))
      : (ownWords.length > 1 ? 1 : 0);

  let flatIndex = 0;
  const richVerses = verses.map((v) => ({
    ayah: v.ayah,
    words: v.words.map((w) => {
      const isAnchor = flatIndex < anchorCount;
      flatIndex++;
      return isAnchor ? { text: w, anchor: true } : { text: w, options: buildOptions(w, pool) };
    }),
  }));

  return {
    mode,
    surah: passage.surah,
    startAyah: passage.startAyah,
    endAyah: passage.endAyah,
    hasBasmalah: passage.hasBasmalah,
    verses: richVerses,
    totalTargets: Math.max(0, flatIndex - anchorCount),
  };
}

module.exports = function sambungAyatRouter() {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const handle = (fn) => (req, res) => {
    try {
      fn(req, res);
    } catch (e) {
      res.status(400).json({ error: e.message || 'Permintaan tidak valid.' });
    }
  };

  router.get('/catalog', handle((req, res) => {
    res.json({ surahs: store.surahs() });
  }));

  router.get('/passage', handle((req, res) => {
    const surah = Number(req.query.surah);
    const start = Number(req.query.start || 1);
    const end = Number(req.query.end || Math.min(start + 4, 286));
    const p = store.passage(surah, start, end);
    res.json(buildPassagePayload(p, 'surah', req.query.cont === '1'));
  }));

  router.get('/random', handle((req, res) => {
    const scope = req.query.scope === 'juz30' ? 'juz30' : 'all';
    const exclude = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const p = store.randomPassage(scope, exclude);
    res.json(buildPassagePayload(p, 'random'));
  }));

  return router;
};
