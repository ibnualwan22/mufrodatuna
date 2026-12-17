/**
 * Mufrodatuna — Web Game Pembelajaran Bahasa Arab Markaz Arabiyah
 *
 * Terintegrasi dengan:
 *  - SIAKAD (siakad.markazarabiyah.site) untuk SSO cookie santri-session & login manual NIS
 *    serta deteksi Program periode aktif (+ penjagaan ketat Akbarnas Bulan 1 vs Bulan 2)
 *  - CMS Pusat Materi (cms.markazarabiyah.site) sebagai sumber data tunggal untuk
 *    Mufrodat, Ta'birot, Uslub, Qiroah, Nadzom, Shorof, Ilal + konfigurasi game per program
 *  - Tahfidz (Sambung Ayat) tersedia global untuk semua program
 */
const express = require('express');
const http = require('node:http');
const https = require('node:https');
const { Server } = require('socket.io');
const qiroah = require('./lib/qiroah');
const { gradeTasykil } = require('./lib/qiroah-tasykil');
const { ReadingSessions } = require('./lib/qiroah-sessions');
const { createSiakadAuth } = require('./lib/siakad-auth');
const { createCmsClient } = require('./lib/cms-client');
const cmsMateri = require('./lib/cms-materi-adapter');
const { registerKalam } = require('./lib/kalam');

function createApp(deps = {}) {
  const siakadAuth = deps.siakadAuth || createSiakadAuth();
  const cmsClient = deps.cmsClient || createCmsClient();
  const cmsPublicUrl = (
    deps.cmsPublicUrl ||
    process.env.CMS_PUBLIC_URL ||
    process.env.CMS_API_URL ||
    'https://cms.markazarabiyah.site'
  ).replace(/\/+$/, '');
  const siakadPublicUrl = (
    deps.siakadPublicUrl ||
    process.env.SIAKAD_PUBLIC_URL ||
    process.env.SIAKAD_API_URL ||
    'https://siakad.markazarabiyah.site'
  ).replace(/\/+$/, '');

  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Pensiunkan panel admin lokal -> arahkan ke CMS Pusat Materi
  app.get(['/admin.html', '/legacy-admin.html'], (_req, res) => {
    res.redirect(302, cmsPublicUrl);
  });

  app.use(
    express.static('public', {
      setHeaders: (res, filePath) => {
        if (/\.(html|js|mjs|css)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  /* ---------------- Auth Santri (SSO cookie SIAKAD + Login Manual NIS) ---------------- */
  app.get('/api/auth/me', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const santri = await siakadAuth.resolveSantriFromCookieHeader(req.headers.cookie);
      if (!santri) {
        return res.json({
          authenticated: false,
          santri: null,
          siakadLoginUrl: `${siakadPublicUrl}/santri/login`,
        });
      }
      let resolved = null;
      let cmsError = null;
      try {
        resolved = await cmsClient.getResolvedForSantri(santri);
      } catch (err) {
        cmsError = err.message || 'Gagal memuat materi dari CMS.';
      }
      return res.json({
        authenticated: true,
        santri,
        programs: resolved?.programs || [],
        gameConfig: resolved?.gameConfig || { tahfidz: { enabled: true, modes: ['surah', 'random'] } },
        cmsError,
        siakadPortalUrl: `${siakadPublicUrl}/santri/dashboard`,
      });
    } catch {
      return res.status(503).json({
        authenticated: false,
        error: 'Gagal memeriksa sesi santri.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { nis } = req.body || {};
      const { santri, sessionToken } = await siakadAuth.loginWithNis(nis);
      res.setHeader('Set-Cookie', siakadAuth.buildSetCookieHeader(sessionToken, 7 * 24 * 60 * 60));
      let resolved = null;
      try {
        resolved = await cmsClient.getResolvedForSantri(santri);
      } catch {
        // tetap izinkan masuk; beranda akan menampilkan pesan jika CMS sedang sibuk
      }
      return res.json({
        ok: true,
        santri,
        programs: resolved?.programs || [],
        gameConfig: resolved?.gameConfig || { tahfidz: { enabled: true, modes: ['surah', 'random'] } },
      });
    } catch (err) {
      return res.status(err.status || 401).json({
        error: err.message || 'NIS tidak ditemukan.',
      });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    siakadAuth.invalidateCookieHeader(req.headers.cookie);
    res.setHeader('Set-Cookie', siakadAuth.buildSetCookieHeader('', 0));
    res.json({ ok: true });
  });

  /* ---------------- Webhook invalidasi cache instan dari CMS ---------------- */
  app.post('/api/internal/cache-invalidate', (req, res) => {
    const expected = (process.env.CMS_API_KEY || '').trim();
    const provided = String(req.get('x-api-key') || '').trim();
    if (expected && provided !== expected) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    cmsClient.invalidateCache();
    res.json({ ok: true });
  });

  /* ---------------- Endpoint bantu pelafalan Arab ---------------- */
  app.get('/api/tts', siakadAuth.requireSantri, (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) return res.status(400).end();
    const slow = req.query.slow === '1' ? '0.3' : '1';
    const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=ar&ttsspeed=${slow}&q=${encodeURIComponent(q)}`;
    const reqTts = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 4000 }, (up) => {
      if (up.statusCode !== 200) return res.status(502).end();
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      up.pipe(res);
    });
    reqTts.on('error', () => {
      if (!res.headersSent) res.status(502).end();
    });
    reqTts.on('timeout', () => {
      reqTts.destroy();
      if (!res.headersSent) res.status(504).end();
    });
  });

  /* ---------------- Game APIs (Dilindungi Sesi Santri) ---------------- */
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'mufrodat123';
  registerKalam(app, {
    cmsClient,
    requireSantri: siakadAuth.requireSantri,
    tokenMinter: deps.kalamTokenMinter,
    qiroahEvaluator: deps.qiroahEvaluator,
  });
  app.use('/api/learn', require('./lib/learning')({ cmsClient, requireSantri: siakadAuth.requireSantri }));
  app.use('/api/sambung-ayat', siakadAuth.requireSantri, require('./lib/sambung-ayat')());
  app.use('/api/qiroah/quran', siakadAuth.requireSantri, require('./lib/quran')(ADMIN_PASSWORD));

  /* ---------------- Socket.io (Qiroah, Reading Speech, Nadzom, Shorof, Ilal) ---------------- */
  const server = http.createServer(app);
  const io = new Server(server);

  // Autentikasi wajib pada koneksi Socket.io menggunakan cookie santri-session
  io.use(async (socket, next) => {
    try {
      const santri = await siakadAuth.resolveSantriFromCookieHeader(socket.handshake.headers?.cookie);
      if (!santri) {
        return next(new Error('UNAUTHENTICATED'));
      }
      socket.data.santri = santri;
      return next();
    } catch {
      return next(new Error('AUTH_ERROR'));
    }
  });

  // ReadingSessions per-socket dengan resolver CMS yang terikat ke program santri
  const readingSessionsBySocket = new Map();

  io.on('connection', (socket) => {
    const getResolved = () => cmsClient.getResolvedForSantri(socket.data.santri);

    const guardedEvent = (event, category, fn) => {
      socket.on(event, async (args = {}, cb) => {
        if (typeof cb !== 'function') return;
        try {
          qiroah.object(args);
          const resolved = await getResolved();
          if (category && !resolved.gameConfig?.[category]?.enabled) {
            throw new Error('Modul permainan ini tidak aktif untuk program Anda.');
          }
          const result = await fn(args, resolved);
          cb({ ok: true, ...result });
        } catch (error) {
          cb({ error: error.message || 'Terjadi kesalahan.' });
        }
      });
    };

    // Qiroah (terfilter ketat per program santri)
    guardedEvent('qiroah:list', 'qiroah', (_args, resolved) => ({
      texts: cmsMateri.listQiroahTexts(resolved),
    }));
    guardedEvent('qiroah:get', 'qiroah', ({ id }, resolved) => ({
      text: cmsMateri.getQiroahText(resolved, id),
    }));
    guardedEvent('qiroah:readingGet', 'qiroah', ({ id }, resolved) => ({
      reading: cmsMateri.getQiroahReading(resolved, id, false),
    }));
    guardedEvent('qiroah:tasykilGet', 'qiroah', ({ id }, resolved) => ({
      tasykil: cmsMateri.getQiroahTasykil(resolved, id, false),
    }));
    guardedEvent('qiroah:tasykilCheck', 'qiroah', ({ id, targetId, choice }, resolved) => {
      const tasykilData = cmsMateri.getQiroahTasykil(resolved, id, true);
      const target = tasykilData.targets.find((item) => item.id === targetId);
      return { result: gradeTasykil(target, choice) };
    });

    // Nadzom, Shorof, Ilal (terfilter ketat per program santri)
    guardedEvent('materi:nadzomList', 'nadzom', (_args, resolved) => ({
      chapters: cmsMateri.listNadzomChapters(resolved),
    }));
    guardedEvent('materi:nadzomGet', 'nadzom', ({ chapterId }, resolved) => ({
      chapter: cmsMateri.getNadzomChapter(resolved, chapterId),
    }));
    guardedEvent('materi:shorofList', 'shorof', (_args, resolved) => ({
      chapters: cmsMateri.listShorofChapters(resolved),
    }));
    guardedEvent('materi:shorofGet', 'shorof', ({ chapterId }, resolved) => ({
      chapter: cmsMateri.getShorofChapter(resolved, chapterId),
    }));
    guardedEvent('materi:ilalList', 'ilal', (_args, resolved) => ({
      groups: cmsMateri.listIlalGroups(resolved),
      rules: cmsMateri.listIlalRules(resolved),
    }));
    guardedEvent('materi:ilalGet', 'ilal', ({ id }, resolved) => ({
      rule: cmsMateri.getIlalRule(resolved, id),
    }));

    // Latihan Membaca (Suara) — menggunakan adapter CMS milik program santri
    const getReadingManager = async () => {
      const resolved = await getResolved();
      const adapter = {
        getQiroahReading: (id, withKeys) => cmsMateri.getQiroahReading(resolved, id, withKeys),
        getQiroahText: (id) => cmsMateri.getQiroahText(resolved, id),
      };
      if (!readingSessionsBySocket.has(socket.id)) {
        readingSessionsBySocket.set(socket.id, new ReadingSessions(adapter));
      } else {
        readingSessionsBySocket.get(socket.id).db = adapter;
      }
      return readingSessionsBySocket.get(socket.id);
    };

    guardedEvent('reading:health', 'qiroah', async () => {
      const mgr = await getReadingManager();
      return { health: await mgr.health() };
    });
    guardedEvent('reading:start', 'qiroah', async ({ id }) => {
      const mgr = await getReadingManager();
      return { session: await mgr.start(socket.id, id) };
    });
    guardedEvent('reading:audio', 'qiroah', async ({ id, attempt, seq, samples }) => {
      const mgr = await getReadingManager();
      return mgr.audio(socket.id, { id, attempt, seq, samples });
    });
    guardedEvent('reading:analyze', 'qiroah', async ({ id, attempt }) => {
      const mgr = await getReadingManager();
      return mgr.analyze(socket.id, { id, attempt });
    });
    guardedEvent('reading:reset', 'qiroah', async ({ id }) => {
      const mgr = await getReadingManager();
      return mgr.reset(socket.id, id);
    });
    guardedEvent('reading:resume', 'qiroah', async ({ id, resumeToken }) => {
      const mgr = await getReadingManager();
      return mgr.resume(socket.id, id, resumeToken);
    });
    guardedEvent('reading:cancel', 'qiroah', async ({ id, resumeToken }) => {
      const mgr = await getReadingManager();
      return mgr.cancel(socket.id, id, resumeToken);
    });

    socket.on('disconnect', () => {
      const mgr = readingSessionsBySocket.get(socket.id);
      if (mgr) {
        mgr.disconnect(socket.id);
        readingSessionsBySocket.delete(socket.id);
      }
    });
  });

  return { app, server, io, siakadAuth, cmsClient };
}

if (require.main === module) {
  const { server } = createApp();
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`🎮 Mufrodatuna berjalan di http://localhost:${server.address().port}`);
  });
}

module.exports = { createApp };
