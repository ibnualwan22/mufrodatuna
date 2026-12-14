const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { io: createSocketClient } = require('socket.io-client');
const { createApp } = require('../server');
const { createSiakadAuth } = require('../lib/siakad-auth');
const { createCmsClient } = require('../lib/cms-client');

const MOCK_SANTRI = {
  '1001': {
    santriId: '1001',
    nama: 'Ahmad Fauzi',
    isAktif: true,
    dufahNama: "Duf'ah 95",
    programId: 'prog-idad',
    programNama: "I'dad Lughawi",
    programKategori: 'REGULER',
    isAkbarnas: false,
    akbarnasBulan: null,
  },
  '2001': {
    santriId: '2001',
    nama: 'Bilal Akbarnas B1',
    isAktif: true,
    dufahNama: "Duf'ah 95",
    programId: 'prog-akbarnas',
    programNama: 'Akbarnas',
    programKategori: 'REGULER',
    isAkbarnas: true,
    akbarnasBulan: 1,
  },
  '2002': {
    santriId: '2002',
    nama: 'Umar Akbarnas B2',
    isAktif: true,
    dufahNama: "Duf'ah 96",
    programId: 'prog-akbarnas',
    programNama: 'Akbarnas',
    programKategori: 'REGULER',
    isAkbarnas: true,
    akbarnasBulan: 2,
  },
  '3001': {
    santriId: '3001',
    nama: 'Zainab Hufadz',
    isAktif: true,
    dufahNama: "Duf'ah 95",
    programId: 'prog-hufadz-unmapped',
    programNama: 'Markaz Hufadz',
    programKategori: 'HUFADZ',
    isAkbarnas: false,
    akbarnasBulan: null,
  },
};

const MOCK_CMS_BUNDLE = {
  version: '2026-12-14T00:00:00Z',
  programs: [
    {
      id: 10,
      slug: 'idad-lughawi',
      name: "I'dad Lughawi",
      description: 'Program dasar',
      color: '#10B981',
      sort_order: 1,
      siakad_program_id: 'prog-idad',
      siakad_program_name: "I'dad Lughawi",
      akbarnas_bulan: null,
      web_game_config: {
        mufrodat: { enabled: true, modes: ['choice', 'arrange'] },
        tabirot: { enabled: false, modes: [] },
        uslub: { enabled: false, modes: [] },
        qiroah: { enabled: true, modes: ['explore', 'tasykil'] },
        nadzom: { enabled: false, modes: [] },
        shorof: { enabled: false, modes: [] },
        ilal: { enabled: false, modes: [] },
      },
    },
    {
      id: 21,
      slug: 'akbarnas-b1',
      name: 'Akbarnas Bulan 1',
      description: 'Materi bulan pertama',
      color: '#3B82F6',
      sort_order: 2,
      siakad_program_id: 'prog-akbarnas',
      siakad_program_name: 'Akbarnas',
      akbarnas_bulan: 1,
      web_game_config: {
        mufrodat: { enabled: true, modes: ['choice', 'pairs', 'arrange'] },
        tabirot: { enabled: true, modes: ['choice', 'dialogue'] },
        uslub: { enabled: false, modes: [] },
        qiroah: { enabled: false, modes: [] },
        nadzom: { enabled: true, modes: ['lanjutkan'] },
        shorof: { enabled: false, modes: [] },
        ilal: { enabled: false, modes: [] },
      },
    },
    {
      id: 22,
      slug: 'akbarnas-b2',
      name: 'Akbarnas Bulan 2',
      description: 'Materi bulan kedua',
      color: '#F59E0B',
      sort_order: 3,
      siakad_program_id: 'prog-akbarnas',
      siakad_program_name: 'Akbarnas',
      akbarnas_bulan: 2,
      web_game_config: {
        mufrodat: { enabled: true, modes: ['choice', 'listen'] },
        tabirot: { enabled: false, modes: [] },
        uslub: { enabled: true, modes: ['choice', 'cloze'] },
        qiroah: { enabled: false, modes: [] },
        nadzom: { enabled: false, modes: [] },
        shorof: { enabled: true, modes: ['tabel'] },
        ilal: { enabled: false, modes: [] },
      },
    },
  ],
  chapters: [
    { id: 101, program_id: 10, chapter_number: 1, category: 'mufrodat', title: 'Benda Kelas Idad', description: 'Bab 1' },
    { id: 201, program_id: 21, chapter_number: 1, category: 'mufrodat', title: 'Akbarnas B1 — Perkenalan', description: 'Bulan 1' },
    { id: 202, program_id: 22, chapter_number: 1, category: 'mufrodat', title: 'Akbarnas B2 — Lanjutan', description: 'Bulan 2' },
    { id: 203, program_id: 22, chapter_number: 1, category: 'uslub', title: 'Akbarnas B2 — Pola Uslub', description: 'Bulan 2' },
  ],
  items: [
    { id: 1, chapter_id: 101, arab: 'كِتَابٌ', meaning: 'buku', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 2, chapter_id: 101, arab: 'قَلَمٌ', meaning: 'pena', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 3, chapter_id: 201, arab: 'بَيْتٌ', meaning: 'rumah', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 4, chapter_id: 201, arab: 'بَابٌ', meaning: 'pintu', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 5, chapter_id: 202, arab: 'جَامِعَةٌ', meaning: 'universitas', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 6, chapter_id: 202, arab: 'مَكْتَبَةٌ', meaning: 'perpustakaan', context: '', pattern: '', blank: '', explanation: '', alternatives: [] },
    { id: 7, chapter_id: 203, arab: 'أُرِيدُ كِتَابًا', meaning: 'saya ingin buku', context: '', pattern: 'أُرِيدُ ___', blank: 'كِتَابًا', explanation: '', alternatives: [] },
    { id: 8, chapter_id: 203, arab: 'أُرِيدُ قَلَمًا', meaning: 'saya ingin pena', context: '', pattern: 'أُرِيدُ ___', blank: 'قَلَمًا', explanation: '', alternatives: [] },
  ],
  qiroah: [
    {
      id: 501,
      program_id: 10,
      judul: 'Bacaan Idad',
      teks: 'كَتَبَ الطَّالِبُ الدَّرْسَ.',
      bab: 'Bab 1',
      urutan: 1,
      versi: 1,
      spans: [],
      relations: [],
      reading_revision: 1,
      reading_source_version: 1,
      reading_targets: [],
    },
  ],
  nadzom: [
    {
      id: 'p21-muqaddimah',
      program_id: 21,
      title: 'Muqaddimah Akbarnas B1',
      position: 0,
      verses: [{ id: 'p21-v1', chapter_id: 'p21-muqaddimah', number: 1, arabic: 'اَلْحَمْدُ لِلّٰهِ / الَّذِي قَدْ وَفَّقَا', translation: 'Segala puji', lines: ['اَلْحَمْدُ لِلّٰهِ', 'الَّذِي قَدْ وَفَّقَا'] }],
    },
  ],
  shorof: [
    {
      id: 'p22-bab1',
      program_id: 22,
      number: 1,
      title: 'Shorof Akbarnas B2',
      pattern: 'فَعَلَ - يَفْعُلُ',
      representative: 'نَصَرَ',
      source: '',
      shighat: ['madhi', 'mudhari'],
      columnHeaders: ['Madhi', "Mudhari'"],
      mauzuns: [{ id: 'm1', chapter_id: 'p22-bab1', title: 'نَصَرَ', base: 'نَصَرَ', forms: { madhi: 'نَصَرَ', mudhari: 'يَنْصُرُ' }, position: 0 }],
    },
  ],
  ilal: { groups: [], rules: [] },
};

describe('Mufrodatuna — Integrasi SIAKAD, CMS & Penjagaan Akbarnas B1/B2', () => {
  let server;
  let baseUrl;
  let cmsFailMode = false;
  let cmsFetchCount = 0;
  const snapshotPath = path.join(os.tmpdir(), `mufrodatuna-test-cache-${Date.now()}.json`);

  before(async () => {
    const mockSiakadFetcher = async (_url, init) => {
      const body = JSON.parse(init.body);
      let santri = null;
      if (body.nis) {
        santri = MOCK_SANTRI[body.nis] || null;
      } else if (body.token && body.token.startsWith('tok:')) {
        santri = MOCK_SANTRI[body.token.slice(4)] || null;
      }
      if (!santri) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ success: false, error: 'NIS tidak ditemukan' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: santri,
          ...(body.nis ? { sessionToken: `tok:${santri.santriId}` } : {}),
        }),
      };
    };

    const mockCmsFetcher = async () => {
      cmsFetchCount++;
      if (cmsFailMode) {
        throw new Error('CMS offline simulasi');
      }
      return {
        ok: true,
        status: 200,
        json: async () => MOCK_CMS_BUNDLE,
      };
    };

    const siakadAuth = createSiakadAuth({
      siakadUrl: 'http://mock-siakad',
      apiKey: 'test-key',
      fetcher: mockSiakadFetcher,
    });
    const cmsClient = createCmsClient({
      cmsUrl: 'http://mock-cms',
      apiKey: 'cms-key',
      ttlMs: 60000,
      snapshotPath,
      fetcher: mockCmsFetcher,
    });

    const instance = createApp({
      siakadAuth,
      cmsClient,
      cmsPublicUrl: 'https://cms.markazarabiyah.site',
      siakadPublicUrl: 'https://siakad.markazarabiyah.site',
    });
    server = instance.server;

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(snapshotPath)) fs.unlinkSync(snapshotPath);
  });

  async function loginAs(nis) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nis }),
    });
    const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    return { status: res.status, cookie, data: await res.json() };
  }

  it('menolak pengunjung belum login pada semua API game & Socket.io', async () => {
    const me = await fetch(`${baseUrl}/api/auth/me`).then((r) => r.json());
    assert.equal(me.authenticated, false);

    const catRes = await fetch(`${baseUrl}/api/learn/catalog`);
    assert.equal(catRes.status, 401);

    const sambungRes = await fetch(`${baseUrl}/api/sambung-ayat/catalog`);
    assert.equal(sambungRes.status, 401);

    // Socket.io tanpa cookie ditolak
    const err = await new Promise((resolve) => {
      const sock = createSocketClient(baseUrl, { reconnection: false });
      sock.on('connect_error', (e) => {
        sock.close();
        resolve(e);
      });
    });
    assert.equal(err.message, 'UNAUTHENTICATED');
  });

  it('mengarahkan /admin.html ke CMS Pusat Materi', async () => {
    const res = await fetch(`${baseUrl}/admin.html`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), 'https://cms.markazarabiyah.site');
  });

  it('memfilter program dan mode game untuk santri reguler (Idad Lughawi)', async () => {
    const { status, cookie } = await loginAs('1001');
    assert.equal(status, 200);

    const cat = await fetch(`${baseUrl}/api/learn/catalog`, {
      headers: { Cookie: cookie },
    }).then((r) => r.json());

    assert.deepEqual(cat.chapters.map((c) => c.id), [101]);
    assert.equal(cat.gameConfig.mufrodat.enabled, true);
    assert.equal(cat.gameConfig.qiroah.enabled, true);
    assert.equal(cat.gameConfig.tahfidz.enabled, true);
    assert.equal(cat.gameConfig.nadzom.enabled, false);
    // Mode 'pairs' tidak diaktifkan untuk Idad Lughawi di config CMS
    assert.equal(cat.chapters[0].modes.pairs, undefined);
    assert.ok(cat.chapters[0].modes.choice >= 2);

    // Coba tembak langsung mode yang dimatikan -> 403
    const badMode = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 101, mode: 'pairs' }),
    });
    assert.equal(badMode.status, 403);

    // Coba tembak bab milik program lain (Akbarnas 201) -> 403
    const otherProg = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 201, mode: 'choice' }),
    });
    assert.equal(otherProg.status, 403);

    // Mulai sesi bab sendiri -> 200
    const okSession = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 101, mode: 'choice' }),
    });
    assert.equal(okSession.status, 200);
  });

  it('KRITIS: Akbarnas Bulan 1 hanya melihat materi Bulan 1 dan memblokir Bulan 2', async () => {
    const { status, cookie } = await loginAs('2001');
    assert.equal(status, 200);

    const cat = await fetch(`${baseUrl}/api/learn/catalog`, {
      headers: { Cookie: cookie },
    }).then((r) => r.json());

    // Hanya bab 201 (Akbarnas B1); bab 202 & 203 (Akbarnas B2) TIDAK BOLEH muncul!
    assert.deepEqual(cat.chapters.map((c) => c.id), [201]);
    assert.equal(cat.gameConfig.nadzom.enabled, true);
    assert.equal(cat.gameConfig.shorof.enabled, false);
    assert.equal(cat.gameConfig.uslub.enabled, false);

    // Tembak langsung bab Bulan 2 -> WAJIB 403
    const blockedB2 = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 202, mode: 'choice' }),
    });
    assert.equal(blockedB2.status, 403);

    // Socket.io: nadzomList sukses (aktif di B1), shorofList ditolak (hanya aktif di B2)
    const sock = createSocketClient(baseUrl, {
      reconnection: false,
      extraHeaders: { Cookie: cookie },
    });
    await new Promise((res, rej) => {
      sock.on('connect', res);
      sock.on('connect_error', rej);
    });
    const nadzomRes = await new Promise((res) => sock.emit('materi:nadzomList', {}, res));
    assert.equal(nadzomRes.ok, true);
    assert.equal(nadzomRes.chapters.length, 1);

    const shorofRes = await new Promise((res) => sock.emit('materi:shorofList', {}, res));
    assert.equal(shorofRes.ok, undefined);
    assert.ok(shorofRes.error);
    sock.close();
  });

  it('KRITIS: Akbarnas Bulan 2 membuka materi Bulan 1 DAN Bulan 2 sekaligus', async () => {
    const { status, cookie } = await loginAs('2002');
    assert.equal(status, 200);

    const cat = await fetch(`${baseUrl}/api/learn/catalog`, {
      headers: { Cookie: cookie },
    }).then((r) => r.json());

    // Kedua bulan terbuka (201 dari B1, 202 & 203 dari B2)
    assert.deepEqual(cat.chapters.map((c) => c.id), [201, 202, 203]);
    assert.equal(cat.gameConfig.nadzom.enabled, true);
    assert.equal(cat.gameConfig.shorof.enabled, true);
    assert.equal(cat.gameConfig.uslub.enabled, true);

    // Bisa memulai sesi dari Bulan 1 maupun Bulan 2
    const s1 = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 201, mode: 'choice' }),
    });
    assert.equal(s1.status, 200);

    const s2 = await fetch(`${baseUrl}/api/learn/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ chapterId: 202, mode: 'choice' }),
    });
    assert.equal(s2.status, 200);
  });

  it('Tahfidz (Sambung Ayat) tetap tersedia untuk semua program termasuk program belum di-map di CMS', async () => {
    const { cookie } = await loginAs('3001');
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    }).then((r) => r.json());
    assert.equal(me.authenticated, true);
    assert.equal(me.gameConfig.tahfidz.enabled, true);

    const sambung = await fetch(`${baseUrl}/api/sambung-ayat/catalog`, {
      headers: { Cookie: cookie },
    });
    assert.equal(sambung.status, 200);
  });

  it('cache invalidation & fallback snapshot berjalan saat CMS sementara mati', async () => {
    const { cookie } = await loginAs('1001');
    const beforeCount = cmsFetchCount;

    // Invalidate cache -> fetch berikutnya memanggil CMS lagi
    await fetch(`${baseUrl}/api/internal/cache-invalidate`, { method: 'POST' });
    await fetch(`${baseUrl}/api/learn/catalog`, { headers: { Cookie: cookie } });
    assert.ok(cmsFetchCount > beforeCount);

    // Simulasikan CMS mati -> tetap melayani dari cache / snapshot lokal tanpa crash
    cmsFailMode = true;
    await fetch(`${baseUrl}/api/internal/cache-invalidate`, { method: 'POST' });
    const res = await fetch(`${baseUrl}/api/learn/catalog`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.chapters.length, 1);
    cmsFailMode = false;
  });
});
