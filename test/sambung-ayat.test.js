const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const sambungRouter = require('../lib/sambung-ayat');

test('Sambung Ayat API serves 114 surahs, tokenized passage without basmalah in text, and random passage', async () => {
  const app = express();
  app.use('/api/sambung-ayat', sambungRouter());
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/sambung-ayat`;

    const catRes = await fetch(`${base}/catalog`);
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.equal(cat.surahs.length, 114);

    const passRes = await fetch(`${base}/passage?surah=78&start=1&end=5`);
    assert.equal(passRes.status, 200);
    const pass = await passRes.json();
    assert.equal(pass.surah.id, 78);
    assert.equal(pass.hasBasmalah, true);
    assert.equal(pass.verses.length, 5);
    assert.equal(pass.verses[0].words[0].anchor, true);
    assert.ok(pass.verses[0].words[1].options.length === 4);
    assert.ok(pass.verses[0].words[1].options.includes(pass.verses[0].words[1].text));

    const randRes = await fetch(`${base}/random?scope=juz30`);
    assert.equal(randRes.status, 200);
    const rand = await randRes.json();
    assert.ok(rand.surah.id >= 78 && rand.surah.id <= 114);
    assert.ok(rand.verses.length >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
