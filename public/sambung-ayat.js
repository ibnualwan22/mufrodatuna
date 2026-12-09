import { $, esc, memory, BASE } from './learn-shared.js';

const PROGRESS_KEY = 'mufrodat.sambung.ayahProgress';
const CHUNK_SIZE = 10;
const MAX_LIVES = 5;

const HEART_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.2-4.6-9.5-8.9C.7 8.8 2.4 4.8 6.2 4.1c2.2-.4 4.3.6 5.8 2.4 1.5-1.8 3.6-2.8 5.8-2.4 3.8.7 5.5 4.7 3.7 8C19.2 16.4 12 21 12 21Z"/></svg>';
const HINT_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.3 1 2.3h6c0-1 .3-1.7 1-2.3A7 7 0 0 0 12 2Z"/></svg>';
const RESET_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';

const root = $('sa-root');
const requestedMode = new URLSearchParams(location.search).get('mode');

let surahs = [];
let mode = requestedMode === 'random' ? 'random' : 'surah';
let filterScope = 'all';
let randomScope = 'juz30';
let searchQuery = '';

// Active game state
let passage = null;
let flatWords = [];
let cursor = 0;
let lives = MAX_LIVES;
let score = 0;
let lastRevealed = -1;
let lastRandomRef = '';
let fetchingNext = false;

function toArabicDigits(n) {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function getProgress() {
  return memory.get(PROGRESS_KEY, {});
}

function saveSurahProgress(surahId, ayahNo) {
  const prog = getProgress();
  const key = String(surahId);
  prog[key] = Math.max(prog[key] || 0, ayahNo);
  memory.set(PROGRESS_KEY, prog);
}

async function fetchJson(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memuat data Al-Qur’an.');
  return data;
}

function renderPicker() {
  document.body.classList.remove('is-playing');
  const prog = getProgress();
  const filtered = surahs.filter((s) => {
    if (filterScope === 'juz30' && s.id < 78) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return s.latin.toLowerCase().includes(q) || String(s.id) === q || s.name.includes(searchQuery.trim());
  });

  root.innerHTML = `
    <div class="sa-picker-head">
      <div>
        <span class="overline muted">TAHFIDZ · 5 NYAWA</span>
        <h1>Sambung Ayat</h1>
      </div>
      <div class="sa-mode-tabs" role="tablist" aria-label="Mode permainan">
        <button type="button" class="sa-mode-btn ${mode === 'surah' ? 'is-active' : ''}" data-sa-mode="surah">Pilih Surah</button>
        <button type="button" class="sa-mode-btn ${mode === 'random' ? 'is-active' : ''}" data-sa-mode="random">Mode Acak</button>
      </div>
    </div>
    ${mode === 'surah' ? `
      <div class="sa-controls">
        <input type="search" id="sa-search" class="sa-search" placeholder="Cari nama atau nomor surah…" value="${esc(searchQuery)}" autocomplete="off">
        <div class="sa-filter-pills">
          <button type="button" class="sa-pill ${filterScope === 'all' ? 'is-active' : ''}" data-sa-filter="all">Semua (114)</button>
          <button type="button" class="sa-pill ${filterScope === 'juz30' ? 'is-active' : ''}" data-sa-filter="juz30">Juz 30</button>
        </div>
      </div>
      <div class="sa-surah-grid">
        ${filtered.map((s) => {
          const doneAyah = Math.min(s.count, prog[String(s.id)] || 0);
          return `
            <button type="button" class="sa-surah-card" data-sa-surah="${s.id}">
              <span class="sa-surah-num">${s.id}</span>
              <span class="sa-surah-meta">
                <b>${esc(s.latin)}</b>
                <small>${doneAyah >= s.count ? `Selesai (${s.count} ayat)` : `${doneAyah}/${s.count} ayat`}</small>
              </span>
              <span class="sa-surah-ar" lang="ar" dir="rtl">${esc(s.name)}</span>
            </button>`;
        }).join('') || '<p class="muted">Surah tidak ditemukan.</p>'}
      </div>
    ` : `
      <div class="sa-random-panel">
        <span class="overline muted">TANTANGAN ACAK</span>
        <h2>Sambung Ayat Acak</h2>
        <p>Sistem mengambil ayat acak lalu menyambung terus sampai akhir surah dengan 5 nyawa.</p>
        <div class="sa-scope-row">
          <button type="button" class="sa-pill ${randomScope === 'juz30' ? 'is-active' : ''}" data-sa-scope="juz30">Khusus Juz 30</button>
          <button type="button" class="sa-pill ${randomScope === 'all' ? 'is-active' : ''}" data-sa-scope="all">Semua 114 Surah</button>
        </div>
        <button type="button" class="button primary" id="sa-start-random">Mulai Ayat Acak →</button>
      </div>
    `}`;

  root.querySelectorAll('[data-sa-mode]').forEach((b) => {
    b.onclick = () => { mode = b.dataset.saMode; renderPicker(); };
  });
  if ($('sa-search')) {
    $('sa-search').oninput = (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderPicker();
      const input = $('sa-search');
      if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    };
  }
  root.querySelectorAll('[data-sa-filter]').forEach((b) => {
    b.onclick = () => { filterScope = b.dataset.saFilter; renderPicker(); };
  });
  root.querySelectorAll('[data-sa-surah]').forEach((b) => {
    b.onclick = () => {
      const s = surahs.find((x) => x.id === Number(b.dataset.saSurah));
      if (!s) return;
      startSurahPassage(s.id, 1, Math.min(s.count, CHUNK_SIZE));
    };
  });
  root.querySelectorAll('[data-sa-scope]').forEach((b) => {
    b.onclick = () => { randomScope = b.dataset.saScope; renderPicker(); };
  });
  if ($('sa-start-random')) {
    $('sa-start-random').onclick = () => startRandomPassage();
  }
}

function rebuildFlatWords() {
  flatWords = [];
  let idx = 0;
  for (const v of passage.verses) {
    for (const w of v.words) {
      flatWords.push({ ...w, ayah: v.ayah, index: idx++ });
    }
  }
}

function initSession(data) {
  passage = data;
  fetchingNext = false;
  rebuildFlatWords();
  const firstTarget = flatWords.findIndex((w) => !w.anchor);
  cursor = firstTarget === -1 ? flatWords.length : firstTarget;
  lives = MAX_LIVES;
  score = 0;
  lastRevealed = -1;
  document.body.classList.add('is-playing');
  renderArena();
  maybePrefetchMore();
}

async function maybePrefetchMore() {
  if (!passage || fetchingNext || passage.endAyah >= passage.surah.count) return;
  const remainingWords = flatWords.length - cursor;
  if (remainingWords > 15) return;
  fetchingNext = true;
  const currentSurah = passage.surah.id;
  const nextStart = passage.endAyah + 1;
  const nextEnd = Math.min(passage.surah.count, nextStart + CHUNK_SIZE - 1);
  try {
    const more = await fetchJson(`${BASE}/api/sambung-ayat/passage?surah=${currentSurah}&start=${nextStart}&end=${nextEnd}&cont=1`);
    if (!passage || passage.surah.id !== currentSurah || passage.endAyah >= nextEnd) return;
    for (const v of more.verses) passage.verses.push(v);
    passage.endAyah = more.endAyah;
    passage.totalTargets += more.totalTargets;
    rebuildFlatWords();
    renderArena();
  } catch {
    // Silent retry on next word tap.
  } finally {
    fetchingNext = false;
  }
}

async function startSurahPassage(surahId, start, end) {
  root.innerHTML = '<p class="muted" style="padding:20px">Menyiapkan ayat…</p>';
  try {
    const data = await fetchJson(`${BASE}/api/sambung-ayat/passage?surah=${surahId}&start=${start}&end=${end}`);
    initSession(data);
  } catch (e) {
    root.innerHTML = `<div class="state-panel"><p>${esc(e.message)}</p><button class="button subtle" id="sa-err-back">Kembali</button></div>`;
    $('sa-err-back').onclick = renderPicker;
  }
}

async function startRandomPassage() {
  root.innerHTML = '<p class="muted" style="padding:20px">Mengacak ayat…</p>';
  try {
    const q = new URLSearchParams({ scope: randomScope, exclude: lastRandomRef });
    const data = await fetchJson(`${BASE}/api/sambung-ayat/random?${q}`);
    lastRandomRef = `${data.surah.id}:${data.startAyah}`;
    initSession(data);
  } catch (e) {
    root.innerHTML = `<div class="state-panel"><p>${esc(e.message)}</p><button class="button subtle" id="sa-err-back">Kembali</button></div>`;
    $('sa-err-back').onclick = renderPicker;
  }
}

function renderArena() {
  const hasMoreSurah = passage.endAyah < passage.surah.count;
  const isFinished = cursor >= flatWords.length && !hasMoreSurah;
  const isWaitingChunk = cursor >= flatWords.length && hasMoreSurah;
  const isGameOver = lives <= 0 && !isFinished;

  const currentAyah = flatWords[Math.min(cursor, Math.max(0, flatWords.length - 1))]?.ayah || passage.endAyah;
  if (passage.mode === 'surah') {
    saveSurahProgress(passage.surah.id, isFinished ? passage.surah.count : Math.max(1, currentAyah - (cursor < flatWords.length ? 1 : 0)));
  }

  const titleText = passage.mode === 'surah'
    ? `${passage.surah.latin} · Ayat ${currentAyah}/${passage.surah.count}`
    : `Acak · ${passage.surah.latin}: ${currentAyah}/${passage.surah.count}`;

  const totalTargets = passage.totalTargets;
  const anchorCount = flatWords.length - totalTargets;
  const doneTargets = Math.max(0, cursor - anchorCount);

  let offset = 0;
  const versesHtml = passage.verses.map((v) => {
    const startIdx = offset;
    offset += v.words.length;
    const wordsHtml = v.words.map((w, localIdx) => {
      const globalIdx = startIdx + localIdx;
      if (globalIdx < cursor) {
        return `<span class="sa-word ${globalIdx === lastRevealed ? 'is-just' : ''}">${esc(w.text)}</span> `;
      }
      if (globalIdx === cursor && !isGameOver) {
        return `<span class="sa-blank" id="sa-active-blank">؟</span> `;
      }
      return '';
    }).join('');
    // Ayat yang belum muncul kata-katanya disembunyikan, tetapi nomor ayat tetap terlihat.
    return `<span class="sa-ayah-block">${wordsHtml}<span class="sa-ayah-num" aria-label="Ayat ${v.ayah}">۝${toArabicDigits(v.ayah)}</span></span> `;
  }).join('');

  const heartsHtml = Array.from({ length: MAX_LIVES }, (_, i) => (
    `<span class="sa-heart ${i >= lives ? 'is-lost' : ''}">${HEART_SVG}</span>`
  )).join('');

  let dockHtml = '';
  if (isFinished) {
    dockHtml = `
      <div class="sa-end-panel">
        <h3>Surah ${esc(passage.surah.latin)} Selesai!</h3>
        <p>Skor ${score} · Sisa ${lives}/${MAX_LIVES} nyawa</p>
        <div class="sa-end-actions">
          ${passage.mode === 'random' ? '<button type="button" class="button primary" id="sa-next-random">Ayat Acak Lagi →</button>' : ''}
          <button type="button" class="button subtle" id="sa-retry">Ulangi Surah</button>
          <button type="button" class="button subtle" id="sa-done-back">Pilih Surah</button>
        </div>
      </div>`;
  } else if (isWaitingChunk) {
    dockHtml = '<div class="sa-end-panel"><p>Memuat ayat berikutnya…</p></div>';
    maybePrefetchMore();
  } else if (isGameOver) {
    dockHtml = `
      <div class="sa-end-panel">
        <h3>Nyawa Habis</h3>
        <p>Kamu menyambung ${doneTargets} kata (sampai ayat ${currentAyah}). Coba lagi!</p>
        <div class="sa-end-actions">
          <button type="button" class="button primary" id="sa-retry">Ulangi</button>
          <button type="button" class="button subtle" id="sa-done-back">Kembali</button>
        </div>
      </div>`;
  } else {
    const activeWord = flatWords[cursor];
    dockHtml = `
      <div class="sa-dock-head">
        <span>Ketuk kata berikutnya</span>
        <b>Ayat ${currentAyah} · Skor ${score}</b>
      </div>
      <div class="sa-options" id="sa-options">
        ${(activeWord.options || []).map((opt) => (
          `<button type="button" class="sa-opt" lang="ar" dir="rtl" data-opt="${esc(opt)}">${esc(opt)}</button>`
        )).join('')}
      </div>`;
  }

  root.innerHTML = `
    <div class="sa-arena">
      <div class="sa-bar">
        <div class="sa-bar-left">
          <button type="button" class="sa-back-btn" id="sa-exit" aria-label="Kembali">←</button>
          <span class="sa-bar-title">${esc(titleText)}</span>
        </div>
        <div class="sa-bar-right">
          <div class="sa-lives" aria-label="Sisa ${lives} nyawa">${heartsHtml}</div>
          <button type="button" class="sa-mini-btn" id="sa-hint" ${isFinished || isGameOver || isWaitingChunk ? 'disabled' : ''} title="Bantuan isi 1 kata (-1 nyawa)">${HINT_SVG}<span>Bantuan</span></button>
          <button type="button" class="sa-mini-btn" id="sa-reset" title="Ulangi">${RESET_SVG}<span>Reset</span></button>
        </div>
      </div>
      <div class="sa-mushaf" id="sa-mushaf" lang="ar" dir="rtl">
        ${passage.hasBasmalah ? '<p class="sa-basmalah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>' : ''}
        ${versesHtml}
      </div>
      <div class="sa-dock">${dockHtml}</div>
    </div>`;

  const blank = $('sa-active-blank');
  if (blank) blank.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  $('sa-exit').onclick = () => renderPicker();
  $('sa-reset').onclick = () => {
    if (passage.mode === 'surah') startSurahPassage(passage.surah.id, 1, Math.min(passage.surah.count, CHUNK_SIZE));
    else startRandomPassage();
  };
  $('sa-hint').onclick = () => {
    if (isFinished || isGameOver || isWaitingChunk || lives <= 0) return;
    lives = Math.max(0, lives - 1);
    lastRevealed = cursor;
    cursor++;
    renderArena();
    maybePrefetchMore();
  };

  if ($('sa-options')) {
    $('sa-options').querySelectorAll('.sa-opt').forEach((btn) => {
      btn.onclick = () => {
        const expected = flatWords[cursor].text;
        if (btn.dataset.opt === expected) {
          score += 10;
          lastRevealed = cursor;
          cursor++;
          renderArena();
          maybePrefetchMore();
        } else {
          btn.disabled = true;
          btn.classList.add('is-wrong');
          lives = Math.max(0, lives - 1);
          if (lives <= 0) renderArena();
          else {
            const hearts = root.querySelectorAll('.sa-heart');
            hearts.forEach((h, i) => h.classList.toggle('is-lost', i >= lives));
          }
        }
      };
    });
  }

  if ($('sa-retry')) {
    $('sa-retry').onclick = () => {
      if (passage.mode === 'surah') startSurahPassage(passage.surah.id, 1, Math.min(passage.surah.count, CHUNK_SIZE));
      else startRandomPassage();
    };
  }
  if ($('sa-done-back')) $('sa-done-back').onclick = () => renderPicker();
  if ($('sa-next-random')) $('sa-next-random').onclick = () => startRandomPassage();
}

async function boot() {
  root.innerHTML = '<p class="muted" style="padding:20px">Memuat daftar surah…</p>';
  try {
    const data = await fetchJson(`${BASE}/api/sambung-ayat/catalog`);
    surahs = data.surahs || [];
    renderPicker();
  } catch (e) {
    root.innerHTML = `<div class="state-panel"><p>${esc(e.message)}</p></div>`;
  }
}

boot();
