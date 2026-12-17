const fs = require('node:fs');
const path = require('node:path');
const { normalizeArabic } = require('./normalize');

const MODES = {
  choice: { name: 'Pilih Makna', categories: ['mufrodat', 'tabirot', 'uslub'], minimum: 2 },
  pairs: { name: 'Temukan Pasangan', categories: ['mufrodat'], minimum: 4 },
  listen: { name: 'Dengar & Temukan', categories: ['mufrodat', 'tabirot'], minimum: 2 },
  arrange: { name: 'Susun Kata', categories: ['mufrodat', 'tabirot', 'uslub'], minimum: 1 },
  dialogue: { name: 'Sambung Percakapan', categories: ['tabirot'], minimum: 2 },
  cloze: { name: 'Lengkapi Pola', categories: ['uslub'], minimum: 2 },
};

const ALL_CONFIGURABLE_CATEGORIES = [
  'mufrodat',
  'tabirot',
  'uslub',
  'qiroah',
  'kalam',
  'nadzom',
  'shorof',
  'ilal',
];

const DEFAULT_MODES_BY_CATEGORY = {
  mufrodat: ['choice', 'pairs', 'listen', 'arrange'],
  tabirot: ['choice', 'listen', 'arrange', 'dialogue'],
  uslub: ['choice', 'arrange', 'cloze'],
  qiroah: ['quran', 'tasykil', 'explore', 'bedah', 'detective', 'reading'],
  kalam: ['tema', 'bebas', 'koreksi'],
  nadzom: ['lanjutkan'],
  shorof: ['tabel'],
  ilal: ['langkah'],
};

function emptyGameConfig() {
  const cfg = {};
  for (const cat of ALL_CONFIGURABLE_CATEGORIES) {
    cfg[cat] = { enabled: false, modes: [] };
  }
  // Tahfidz (Sambung Ayat) selalu aktif untuk semua program
  cfg.tahfidz = { enabled: true, modes: ['surah', 'random'] };
  return cfg;
}

function mergeGameConfigs(programs) {
  const merged = emptyGameConfig();
  for (const prog of programs) {
    const raw = prog.web_game_config || {};
    for (const cat of ALL_CONFIGURABLE_CATEGORIES) {
      const entry = raw[cat];
      if (!entry || entry.enabled !== true) continue;
      merged[cat].enabled = true;
      const incoming = Array.isArray(entry.modes) && entry.modes.length > 0
        ? entry.modes
        : DEFAULT_MODES_BY_CATEGORY[cat];
      const set = new Set([...merged[cat].modes, ...incoming]);
      merged[cat].modes = [...set];
    }
  }
  return merged;
}

function eligibleItems(list, mode) {
  const ar = new Set();
  const meanings = new Set();
  return list.filter((item) => {
    if (mode === 'pairs') {
      const key = normalizeArabic(item.arab);
      const meaning = String(item.meaning || '').toLowerCase().trim();
      if (ar.has(key) || meanings.has(meaning)) return false;
      ar.add(key);
      meanings.add(meaning);
      return true;
    }
    if (mode === 'dialogue') return Boolean(item.context && String(item.context).trim());
    if (mode === 'cloze') return Boolean(item.pattern && item.blank);
    return true;
  });
}

/**
 * Menentukan daftar Program CMS yang boleh diakses santri berdasarkan periode aktif SIAKAD.
 * Aturan khusus Akbarnas:
 * - Bulan 1 (akbarnasBulan === 1): HANYA program CMS dengan akbarnas_bulan === 1 (Bulan 2 tertutup ketat!)
 * - Bulan 2 (akbarnasBulan === 2): program CMS dengan akbarnas_bulan === 1 DAN 2 (Bulan 1 tetap terbuka)
 */
function selectProgramsForSantri(allPrograms, santri) {
  if (!santri || !santri.programId) return [];
  const linked = (allPrograms || []).filter(
    (p) => p.siakad_program_id && String(p.siakad_program_id) === String(santri.programId),
  );
  if (linked.length === 0) return [];

  if (santri.isAkbarnas) {
    const bulan = Number(santri.akbarnasBulan) === 2 ? 2 : 1;
    return linked
      .filter((p) => {
        const pb = p.akbarnas_bulan === null || p.akbarnas_bulan === undefined ? null : Number(p.akbarnas_bulan);
        if (bulan === 1) return pb === 1;
        return pb === 1 || pb === 2;
      })
      .sort((a, b) => Number(a.akbarnas_bulan || 0) - Number(b.akbarnas_bulan || 0));
  }

  return linked.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id);
}

function resolveForSantri(bundle, santri) {
  const safeBundle = bundle || {
    programs: [],
    chapters: [],
    items: [],
    qiroah: [],
    kalam: [],
    nadzom: [],
    shorof: [],
    ilal: { groups: [], rules: [] },
  };
  const allowedPrograms = selectProgramsForSantri(safeBundle.programs, santri);
  const allowedProgMap = new Map(allowedPrograms.map((p) => [p.id, p]));
  const gameConfig = mergeGameConfigs(allowedPrograms);

  const itemsByChapter = new Map();
  for (const item of safeBundle.items || []) {
    const arr = itemsByChapter.get(item.chapter_id) || [];
    arr.push(item);
    itemsByChapter.set(item.chapter_id, arr);
  }

  const chapters = (safeBundle.chapters || [])
    .filter((c) => allowedProgMap.has(c.program_id))
    .filter((c) => gameConfig[c.category]?.enabled === true)
    .map((c) => {
      const prog = allowedProgMap.get(c.program_id);
      const list = itemsByChapter.get(c.id) || [];
      const enabledModesForCat = new Set(gameConfig[c.category]?.modes || []);
      const modes = Object.fromEntries(
        Object.entries(MODES)
          .filter(([mode, m]) => m.categories.includes(c.category) && enabledModesForCat.has(mode))
          .map(([mode, m]) => {
            const candidates = eligibleItems(list, mode);
            const unique = new Set(
              candidates.map((i) =>
                mode === 'dialogue' ? i.arab : mode === 'cloze' ? i.blank : i.meaning,
              ),
            ).size;
            const ok = candidates.length >= m.minimum && (mode === 'arrange' || unique >= m.minimum);
            return [mode, ok ? candidates.length : 0];
          }),
      );
      return {
        id: c.id,
        program_id: c.program_id,
        program_name: prog.name,
        akbarnas_bulan: prog.akbarnas_bulan ?? null,
        chapter_number: c.chapter_number,
        category: c.category,
        title: c.title,
        description: c.description || '',
        count: list.length,
        modes,
      };
    })
    .sort(
      (a, b) =>
        Number(a.akbarnas_bulan || 0) - Number(b.akbarnas_bulan || 0) ||
        (a.chapter_number || 0) - (b.chapter_number || 0) ||
        a.id - b.id,
    );

  // Modul khusus terfilter ketat per program yang diizinkan
  const qiroahTexts = gameConfig.qiroah.enabled
    ? (safeBundle.qiroah || []).filter((t) => allowedProgMap.has(t.program_id))
    : [];
  const kalamThemes = gameConfig.kalam.enabled
    ? (safeBundle.kalam || [])
        .filter((t) => allowedProgMap.has(t.program_id) && t.is_active !== false)
        .map((t) => {
          const prog = allowedProgMap.get(t.program_id);
          return {
            ...t,
            program_name: prog.name,
            akbarnas_bulan: prog.akbarnas_bulan ?? null,
          };
        })
        .sort(
          (a, b) =>
            Number(a.akbarnas_bulan || 0) - Number(b.akbarnas_bulan || 0) ||
            (a.sort_order || 0) - (b.sort_order || 0) ||
            a.id - b.id,
        )
    : [];
  const nadzomChapters = gameConfig.nadzom.enabled
    ? (safeBundle.nadzom || []).filter((c) => allowedProgMap.has(c.program_id))
    : [];
  const shorofChapters = gameConfig.shorof.enabled
    ? (safeBundle.shorof || []).filter((c) => allowedProgMap.has(c.program_id))
    : [];
  const ilalGroups = gameConfig.ilal.enabled
    ? (safeBundle.ilal?.groups || []).filter((g) => allowedProgMap.has(g.program_id))
    : [];
  const ilalRules = gameConfig.ilal.enabled
    ? (safeBundle.ilal?.rules || []).filter((r) => allowedProgMap.has(r.program_id))
    : [];

  return {
    version: safeBundle.version || null,
    programs: allowedPrograms,
    gameConfig,
    chapters,
    itemsByChapter,
    modes: MODES,
    qiroahTexts,
    kalamThemes,
    nadzomChapters,
    shorofChapters,
    ilalGroups,
    ilalRules,
  };
}

function createCmsClient(options = {}) {
  const fetcher = options.fetcher || fetch;
  const ttlMs = Number(options.ttlMs || process.env.CMS_CACHE_TTL_MS || 45000);
  const snapshotPath =
    options.snapshotPath || path.join(__dirname, '..', 'data', 'cms-cache.json');

  let cachedBundle = null;
  let cachedAt = 0;
  let inflight = null;

  const getCmsUrl = () =>
    (options.cmsUrl || process.env.CMS_API_URL || 'https://cms.markazarabiyah.site').replace(
      /\/+$/,
      '',
    );
  const getApiKey = () =>
    (options.apiKey !== undefined ? options.apiKey : process.env.CMS_API_KEY || '').trim();

  function loadSnapshot() {
    try {
      if (fs.existsSync(snapshotPath)) {
        return JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
      }
    } catch {
      // ignore corrupted snapshot
    }
    return null;
  }

  function saveSnapshot(bundle) {
    try {
      fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
      fs.writeFileSync(snapshotPath, JSON.stringify(bundle), 'utf8');
    } catch {
      // best effort
    }
  }

  async function fetchFreshBundle() {
    const apiKey = getApiKey();
    const res = await fetcher(`${getCmsUrl()}/api/mufrodatuna/bundle`, {
      headers: {
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`CMS bundle error (HTTP ${res.status})`);
    }
    const data = await res.json();
    cachedBundle = data;
    cachedAt = Date.now();
    saveSnapshot(data);
    return data;
  }

  async function getBundle(force = false) {
    if (!force && cachedBundle && Date.now() - cachedAt < ttlMs) {
      return cachedBundle;
    }
    if (!inflight) {
      inflight = fetchFreshBundle()
        .catch((err) => {
          if (cachedBundle) return cachedBundle;
          const snap = loadSnapshot();
          if (snap) {
            cachedBundle = snap;
            cachedAt = Date.now() - ttlMs + 10000; // retry sooner
            return snap;
          }
          throw err;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  }

  function invalidateCache() {
    cachedAt = 0;
  }

  async function getResolvedForSantri(santri, force = false) {
    const bundle = await getBundle(force);
    return resolveForSantri(bundle, santri);
  }

  return {
    getBundle,
    getResolvedForSantri,
    invalidateCache,
  };
}

module.exports = {
  MODES,
  eligibleItems,
  selectProgramsForSantri,
  resolveForSantri,
  createCmsClient,
};
