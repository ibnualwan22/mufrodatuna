const express = require('express');
const engine = require('./learn-engine');
const { eligibleItems } = require('./cms-client');

/**
 * Learning router untuk Mufrodat, Ta'birot, dan Uslub.
 * Seluruh data diambil dari CMS (melalui cmsClient) dan difilter ketat
 * berdasarkan program periode aktif santri (req.santri), termasuk penjagaan Akbarnas B1/B2.
 */
module.exports = function learningRouter({ cmsClient, requireSantri }) {
  const router = express.Router();
  const sessions = new Map();

  router.use(express.json({ limit: '32kb' }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireSantri);

  const cleanup = setInterval(() => {
    for (const [id, s] of sessions) {
      if (Date.now() - s.touchedAt > 30 * 60 * 1000) sessions.delete(id);
    }
  }, 60000);
  cleanup.unref();

  const route = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message || 'Permintaan tidak valid.' });
    }
  };

  router.get(
    '/catalog',
    route(async (req, res) => {
      const resolved = await cmsClient.getResolvedForSantri(req.santri);
      res.json({
        programs: resolved.programs,
        chapters: resolved.chapters,
        modes: resolved.modes,
        gameConfig: resolved.gameConfig,
        santri: req.santri,
      });
    }),
  );

  router.post(
    '/sessions',
    route(async (req, res) => {
      const { chapterId, mode, reviewIds } = req.body || {};
      const resolved = await cmsClient.getResolvedForSantri(req.santri);
      const chapter = resolved.chapters.find((c) => c.id === Number(chapterId));
      if (!chapter) {
        const err = new Error('Tema ini tidak tersedia untuk program Anda.');
        err.status = 403;
        throw err;
      }
      if (!resolved.gameConfig[chapter.category]?.enabled || !resolved.gameConfig[chapter.category]?.modes.includes(mode)) {
        const err = new Error('Mode permainan ini tidak diaktifkan untuk program Anda.');
        err.status = 403;
        throw err;
      }
      if (!chapter.modes[mode]) {
        throw new Error('Tema ini belum memiliki cukup materi untuk permainan tersebut.');
      }
      if (sessions.size >= 500) {
        return res.status(503).json({ error: 'Latihan sedang ramai. Coba sebentar lagi.' });
      }
      const rawItems = resolved.itemsByChapter.get(chapter.id) || [];
      let items = eligibleItems(rawItems, mode);
      if (Array.isArray(reviewIds) && reviewIds.length) {
        const selected = items.filter((i) => reviewIds.includes(i.id));
        if (mode === 'arrange' && selected.length) items = selected;
      }
      const s = engine.createSession(chapter, items, mode);
      s.ownerSantriId = req.santri.santriId;
      sessions.set(s.id, s);
      res.json(engine.snapshot(s));
    }),
  );

  router.use('/sessions/:id', (req, res, next) => {
    const s = sessions.get(req.params.id);
    if (!s || Date.now() - s.touchedAt > 30 * 60 * 1000) {
      return res.status(410).json({ error: 'Sesi sudah berakhir. Mulai latihan baru, ya.' });
    }
    if (s.ownerSantriId && s.ownerSantriId !== req.santri.santriId) {
      return res.status(403).json({ error: 'Sesi ini bukan milik akun Anda.' });
    }
    s.touchedAt = Date.now();
    req.lesson = s;
    next();
  });

  router.get('/sessions/:id', route((req, res) => res.json(engine.snapshot(req.lesson))));
  router.post('/sessions/:id/answer', route((req, res) => res.json(engine.answer(req.lesson, req.body || {}))));
  router.post('/sessions/:id/pair', route((req, res) => res.json(engine.pair(req.lesson, req.body || {}))));
  router.post('/sessions/:id/next', route((req, res) => res.json(engine.next(req.lesson, req.body?.questionId))));
  router.delete('/sessions/:id', route((req, res) => {
    sessions.delete(req.lesson.id);
    res.json({ ok: true });
  }));

  return router;
};
