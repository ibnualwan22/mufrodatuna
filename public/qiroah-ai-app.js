import { $, esc, fillIcons, audio, BASE } from './learn-shared.js';
import { io } from './socket.io/socket.io.esm.min.js';
import { ensureSubpageAccess } from './auth-guard.js';
import { MascotTutor } from './mascot-tutor.js';
import { LiveAudioBridge, isArabicDominant, formatTimer } from './live-audio.js';
import {
  stripHarakat,
  renderGundulWithClue,
  renderStudentReadingHtml,
  renderVocalizedRevealHtml,
} from './harakat-diff.js';

const SESSION_MAX_SECONDS = 15 * 60;
const AUTO_ADVANCE_MS = 3800;

const socket = io({ path: `${BASE}/socket.io`, autoConnect: false });
const callSocket = (event, data = {}, timeout = 10000) =>
  new Promise((resolve, reject) => {
    socket.connect();
    socket.timeout(timeout).emit(event, data, (err, r) => {
      if (err) return reject(new Error('Koneksi terputus. Silakan coba lagi.'));
      if (r?.error) return reject(new Error(r.error));
      resolve(r);
    });
  });

let texts = [];
let selectedText = null;
let sentencesGundul = [];
let activeIdx = 0;
let mistakesBySentence = new Map();
let revealedBySentence = new Map();
let awaitingAdvance = false;
let revealShownAt = 0;
let advanceTimer = null;
let sessionActive = false;
let sessionDone = false;
let userStopped = false;
let ws = null;
let curMeBubble = null;
let curAiBubble = null;
let countdownTimer = null;
let remainingSeconds = SESSION_MAX_SECONDS;

const tutor = new MascotTutor($('qai-mascot-stage'));
tutor.bindMicMeter($('qai-mic-meter'));

const liveAudio = new LiveAudioBridge({
  onTalkingChange: (talking) => {
    if (!sessionActive) return;
    if (talking) {
      tutor.setState('talking', 'Tutor menyimak & memberi arahan');
    } else if (!sessionDone) {
      tutor.setState('listening', liveAudio.muted ? 'Mic dibisukan' : 'Giliranmu membaca');
    }
  },
});

function showError(msg) {
  const el = $('qai-error');
  el.textContent = msg;
  el.hidden = false;
}

function clearError() {
  const el = $('qai-error');
  el.textContent = '';
  el.hidden = true;
}

function setStatus(msg) {
  $('qai-status').textContent = msg;
}

function addBubble(who) {
  const empty = $('qai-log-empty');
  if (empty) empty.remove();
  const wrap = document.createElement('div');
  wrap.className = `tutor-msg ${who} id-line`;
  const meta = document.createElement('span');
  meta.className = 'tutor-msg-meta';
  meta.textContent = who === 'me' ? 'Bacaanmu' : 'Tutor Qiroah';
  const body = document.createElement('span');
  body.className = 'tutor-msg-body';
  wrap.append(meta, body);
  $('qai-log').appendChild(wrap);
  $('qai-log').scrollTop = $('qai-log').scrollHeight;
  return { wrap, body };
}

function appendBubbleText(ref, chunk) {
  if (!ref || !chunk) return;
  ref.body.textContent += chunk;
  const arabic = isArabicDominant(ref.body.textContent);
  ref.wrap.classList.toggle('ar-line', arabic);
  ref.wrap.classList.toggle('id-line', !arabic);
  if (arabic) {
    ref.body.setAttribute('lang', 'ar');
    ref.body.setAttribute('dir', 'rtl');
  } else {
    ref.body.removeAttribute('lang');
    ref.body.removeAttribute('dir');
  }
  $('qai-log').scrollTop = $('qai-log').scrollHeight;
}

/* ==================== LANGKAH 1: KATALOG BACAAN CMS ==================== */
function renderCatalog() {
  const babs = [...new Set(texts.map((t) => t.bab || 'Materi'))];
  const container = $('qai-catalog');
  if (!texts.length) {
    container.innerHTML =
      '<div class="q-empty"><span>ع</span><h2>Belum ada bacaan Qiroah</h2><p>Admin dapat menambahkan teks Qiroah di CMS agar bisa dibaca di Qiroah AI.</p></div>';
    return;
  }
  container.innerHTML = babs
    .map((bab, idx) => {
      const items = texts.filter((t) => (t.bab || 'Materi') === bab);
      return `<section class="q-chapter">
        <div class="q-chapter-title">
          <span class="q-chapter-number">${String(idx + 1).padStart(2, '0')}</span>
          <div style="flex:1"><small>BAB</small><h2>${esc(bab)}</h2></div>
        </div>
        <div class="q-reading-list">
          ${items
            .map((t) => {
              const wordCount = stripHarakat(t.teks || '')
                .trim()
                .split(/\s+/)
                .filter(Boolean).length;
              return `<button type="button" class="q-reading-card" data-reading-id="${t.id}">
                <span class="q-reading-icon">ع</span>
                <span><b>${esc(t.judul)}</b><small>${wordCount} kata · siap dibaca tanpa harakat</small></span>
                <span>→</span>
              </button>`;
            })
            .join('')}
        </div>
      </section>`;
    })
    .join('');

  container.querySelectorAll('[data-reading-id]').forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.readingId);
      const found = texts.find((x) => x.id === id);
      if (!found) return;
      audio.effect('tap');
      openReadingArena(found);
    };
  });
}

async function loadReadings() {
  $('qai-catalog-status').textContent = 'Memuat bacaan dari programmu…';
  try {
    const res = await callSocket('qiroah:list');
    texts = res.texts || [];
    renderCatalog();
    $('qai-catalog-status').textContent = texts.length
      ? `Tersedia ${texts.length} bacaan. Pilih satu bacaan untuk mulai berlatih bersama Tutor AI.`
      : 'Belum ada bacaan pada programmu.';
  } catch (err) {
    $('qai-catalog-status').textContent = err.message;
  }
}

/* ==================== LANGKAH 2: ARENA SATU KALIMAT ==================== */
function openReadingArena(textItem) {
  selectedText = textItem;
  sentencesGundul = [];
  activeIdx = 0;
  mistakesBySentence = new Map();
  revealedBySentence = new Map();
  awaitingAdvance = false;
  sessionDone = false;

  $('qai-picker-view').hidden = true;
  $('qai-hero').hidden = true;
  $('qai-arena-view').hidden = false;
  $('qai-summary-wrap').hidden = true;
  $('qai-summary-wrap').innerHTML = '';
  $('qai-progress-row').hidden = true;
  $('qai-feedback-box').hidden = true;
  $('qai-manual-row').hidden = true;
  clearError();

  $('qai-active-title').textContent = textItem.judul;
  $('qai-active-bab').textContent = textItem.bab || 'Materi';

  const card = $('qai-sentence-card');
  card.hidden = false;
  card.className = 'qai-sentence-card';
  $('qai-card-tag').textContent = 'SIAP MEMBACA';
  $('qai-sentence-text').textContent = 'اِبْدَأْ بِالْقِرَاءَةِ';
  $('qai-sentence-text').setAttribute('lang', 'ar');
  setStatus(`Bacaan “${textItem.judul}” siap. Tekan Mulai Membaca agar kalimat gundul pertama tampil.`);
  tutor.reset();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function updateProgress(completedCount) {
  const total = Math.max(1, sentencesGundul.length);
  const ratio = Math.max(0, Math.min(1, completedCount / total));
  $('qai-progress-row').hidden = false;
  $('qai-progress-fill').style.transform = `scaleX(${ratio})`;
  $('qai-progress-fill').parentElement.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  $('qai-progress-label').textContent = `Kalimat ${Math.min(activeIdx + 1, total)} / ${total}`;
}

function renderActiveGundulCard() {
  const card = $('qai-sentence-card');
  card.hidden = false;
  card.className = 'qai-sentence-card';
  $('qai-card-tag').textContent = `KALIMAT ${activeIdx + 1} · BACA TANPA HARAKAT`;
  $('qai-sentence-text').textContent = sentencesGundul[activeIdx] || '';
  $('qai-feedback-box').hidden = true;
  $('qai-feedback-box').className = 'qai-feedback-box';
  $('qai-feedback-box').innerHTML = '';
  updateProgress(activeIdx);
}

function mergeMistakes(idx, incoming = []) {
  const prev = mistakesBySentence.get(idx) || [];
  const combined = [...prev];
  for (const m of incoming || []) {
    if (!m) continue;
    const key = `${m.kata_benar || ''}|${m.dibaca_santri || ''}`;
    if (!combined.some((x) => `${x.kata_benar || ''}|${x.dibaca_santri || ''}` === key)) {
      combined.push({
        kata_benar: String(m.kata_benar || ''),
        dibaca_santri: String(m.dibaca_santri || ''),
        alasan: String(m.alasan || ''),
      });
    }
  }
  mistakesBySentence.set(idx, combined);
  return combined;
}

function showRepeatFeedback(args = {}) {
  const bacaan = String(args.bacaan_santri_berharakat || '').trim();
  const kesalahan = Array.isArray(args.kesalahan) ? args.kesalahan : [];
  mergeMistakes(activeIdx, kesalahan);

  // Kartu soal TETAP DI KALIMAT YANG SAMA & TETAP GUNDUL (hanya garis bawah merah tipis sbg petunjuk)
  const card = $('qai-sentence-card');
  card.classList.remove('is-repeat', 'is-revealed');
  void card.offsetWidth; // trigger ulang animasi shake ringan
  card.classList.add('is-repeat');
  $('qai-card-tag').textContent = `ULANGI KALIMAT ${activeIdx + 1}`;
  $('qai-sentence-text').innerHTML = renderGundulWithClue(sentencesGundul[activeIdx] || '', kesalahan);

  const box = $('qai-feedback-box');
  box.className = 'qai-feedback-box';
  box.hidden = false;

  const heardHtml = bacaan
    ? `<div class="qai-heard-line" lang="ar" dir="rtl">${renderStudentReadingHtml(bacaan, kesalahan)}</div>`
    : '';

  const rowsHtml = kesalahan.length
    ? `<div class="qai-mistake-list">${kesalahan
        .map(
          (k) => `<div class="qai-mistake-row">
            <span class="ar-bad" lang="ar" dir="rtl">${esc(k.dibaca_santri || '—')}</span>
            <span>· ${esc(k.alasan || 'Perhatikan harakat kata ini.')}</span>
          </div>`,
        )
        .join('')}</div>`
    : '';

  box.innerHTML = `
    <span class="qai-feedback-title">Perlu diulang — perhatikan harakat berwarna merah</span>
    ${heardHtml}
    ${rowsHtml}
  `;

  audio.effect('wrong');
  tutor.setState('thinking', 'Coba ulangi pelan');
  setStatus(`Ulangi Kalimat ${activeIdx + 1} dengan memperhatikan koreksi Tutor.`);
}

async function fetchVocalizedReveal(sentenceIndex) {
  const res = await fetch(`${BASE}/api/kalam/qiroah-reveal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qiroahTextId: selectedText.id, sentenceIndex }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gagal membuka harakat kalimat.');
  }
  return data.vocalized || '';
}

async function fetchAllVocalized() {
  const res = await fetch(`${BASE}/api/kalam/qiroah-reveal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qiroahTextId: selectedText.id, all: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gagal memuat rangkuman harakat.');
  }
  return data.sentences || [];
}

function advanceNow() {
  if (!awaitingAdvance) return;
  clearTimeout(advanceTimer);
  advanceTimer = null;
  awaitingAdvance = false;

  const nextIdx = activeIdx + 1;
  if (nextIdx >= sentencesGundul.length) {
    finishReadingWithSummary();
    return;
  }
  activeIdx = nextIdx;
  renderActiveGundulCard();
  setStatus(`Silakan baca Kalimat ${activeIdx + 1} dari ${sentencesGundul.length}.`);
}

async function handleSentencePassed(passedIdx, pujian) {
  const isLast = passedIdx + 1 >= sentencesGundul.length;
  const shortPraise = pujian && pujian.length <= 32 ? pujian : 'Tepat sekali!';
  audio.effect('correct');
  tutor.flashHappy(2100, shortPraise);
  updateProgress(passedIdx + 1);

  let vocalized = sentencesGundul[passedIdx] || '';
  try {
    vocalized = await fetchVocalizedReveal(passedIdx);
    revealedBySentence.set(passedIdx, vocalized);
  } catch {
    // fallback ke teks yang ada jika jaringan sempat putus
  }

  // Opsi B: Buka harakat kalimat yang baru saja lulus & tandai merah kata yang sempat salah sebelumnya!
  const priorMistakes = mistakesBySentence.get(passedIdx) || [];
  const card = $('qai-sentence-card');
  card.className = 'qai-sentence-card is-revealed';
  $('qai-card-tag').textContent = `KALIMAT ${passedIdx + 1} LULUS · HARAKAT TERBUKA`;
  $('qai-sentence-text').innerHTML = renderVocalizedRevealHtml(vocalized, priorMistakes);

  const box = $('qai-feedback-box');
  box.className = 'qai-feedback-box ok';
  box.hidden = false;
  const note = priorMistakes.length
    ? 'Bagian berwarna merah adalah kata yang sempat keliru pada percobaan sebelumnya — ingat harakat benarnya ya!'
    : 'MasyaAllah, bacaanmu tepat tanpa kesalahan harakat.';
  box.innerHTML = `
    <span class="qai-feedback-title">✨ ${esc(pujian || 'Tepat sekali!')}</span>
    <p style="font-size:13px;color:#3f5b39;margin:0">${note}</p>
    <div class="qai-next-row">
      <span class="muted" style="font-size:11.5px">${isLast ? 'Menyiapkan rangkuman bacaan…' : 'Otomatis lanjut sebentar lagi…'}</span>
      <button type="button" class="button primary" id="btn-advance-now" style="padding:8px 16px;font-size:13px">
        ${isLast ? 'Lihat Rangkuman →' : `Lanjut ke Kalimat ${passedIdx + 2} →`}
      </button>
    </div>
  `;
  $('btn-advance-now').onclick = () => {
    audio.effect('tap');
    advanceNow();
  };

  revealShownAt = Date.now();
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    advanceNow();
  }, AUTO_ADVANCE_MS);
}

async function finishReadingWithSummary() {
  if (sessionDone) return;
  sessionDone = true;
  awaitingAdvance = false;
  clearTimeout(advanceTimer);
  $('qai-manual-row').hidden = true;
  updateProgress(sentencesGundul.length);

  // Hentikan mikrofon segera agar tidak memicu input baru, biarkan pujian terakhir tutor selesai diputar
  liveAudio.stopMic();
  $('btn-mute').hidden = true;
  setStatus('MasyaAllah! Semua kalimat telah selesai dibaca.');
  audio.effect('complete');
  tutor.flashHappy(2800, 'Alhamdulillah, selesai!');

  let allVocalized = [];
  try {
    allVocalized = await fetchAllVocalized();
  } catch {
    allVocalized = sentencesGundul.map((g, i) => revealedBySentence.get(i) || g);
  }

  const total = allVocalized.length;
  let cleanCount = 0;
  for (let i = 0; i < total; i++) {
    if (!(mistakesBySentence.get(i) || []).length) cleanCount += 1;
  }
  const needReviewCount = total - cleanCount;

  $('qai-sentence-card').hidden = true;
  $('qai-feedback-box').hidden = true;

  const wrap = $('qai-summary-wrap');
  wrap.hidden = false;
  wrap.innerHTML = `
    <div class="qai-summary-card">
      <div>
        <span class="overline muted">RANGKUMAN QIROAH AI</span>
        <h2 style="margin-top:4px">${esc(selectedText.judul)}</h2>
        <p class="muted" style="font-size:13px;margin-top:4px">
          Seluruh bacaan kini ditampilkan berharakat lengkap. Kata bertanda merah adalah bagian yang sempat perlu pengulangan tadi.
        </p>
      </div>

      <div class="qai-summary-stats">
        <div class="qai-stat-box"><small>Total Kalimat</small><strong>${total}</strong></div>
        <div class="qai-stat-box"><small>Langsung Tepat</small><strong style="color:#3b7034">${cleanCount}</strong></div>
        <div class="qai-stat-box"><small>Sempat Diulang</small><strong style="color:${needReviewCount ? '#c62828' : '#3b7034'}">${needReviewCount}</strong></div>
      </div>

      ${allVocalized
        .map((sent, idx) => {
          const errs = mistakesBySentence.get(idx) || [];
          const noteHtml = errs.length
            ? `<div class="qai-summary-note">Catatan perbaikan: ${errs
                .map(
                  (e) =>
                    `<span style="color:#c62828;font-family:'Amiri',serif;font-size:17px" lang="ar" dir="rtl">${esc(e.dibaca_santri)}</span> → <span style="color:#396631;font-family:'Amiri',serif;font-size:17px;font-weight:700" lang="ar" dir="rtl">${esc(e.kata_benar)}</span>${e.alasan ? ` (${esc(e.alasan)})` : ''}`,
                )
                .join(' · ')}</div>`
            : '<div class="qai-summary-note" style="color:#3b7034">✓ Dibaca tepat langsung di percobaan pertama.</div>';
          return `<div class="qai-summary-item">
            <small class="muted" style="font-weight:900">KALIMAT ${idx + 1}</small>
            <p class="qai-arabic-text" lang="ar" dir="rtl">${renderVocalizedRevealHtml(sent, errs)}</p>
            ${noteHtml}
          </div>`;
        })
        .join('')}

      <div class="qai-summary-actions">
        <button type="button" class="button primary" id="btn-retry-reading">Ulangi Bacaan Ini</button>
        <button type="button" class="button subtle" id="btn-pick-another">Pilih Bacaan Lain</button>
      </div>
    </div>
  `;

  $('btn-retry-reading').onclick = () => {
    audio.effect('tap');
    endSession(true);
    openReadingArena(selectedText);
    startSession();
  };
  $('btn-pick-another').onclick = () => {
    audio.effect('tap');
    goBackToPicker();
  };

  // Tutup koneksi WS beberapa detik setelah pujian penutup selesai
  setTimeout(() => {
    if (sessionDone && ws) {
      try {
        ws.close();
      } catch {}
      ws = null;
      stopCountdown();
      sessionActive = false;
      $('btn-start').disabled = false;
      $('btn-stop').disabled = true;
    }
  }, 5500);
}

/* ==================== GEMINI LIVE WEBSOCKET + TOOL CALLING ==================== */
function handleToolCall(toolCall) {
  const calls = toolCall?.functionCalls || [];
  if (!calls.length || !ws || ws.readyState !== WebSocket.OPEN) return;

  const responses = [];
  for (const fc of calls) {
    if (fc.name === 'minta_ulangi_kalimat') {
      if (!awaitingAdvance && !sessionDone) {
        showRepeatFeedback(fc.args || {});
      }
      responses.push({
        id: fc.id,
        name: fc.name,
        response: {
          ok: true,
          status: 'tetap_di_kalimat_sama',
          kalimat_aktif: activeIdx + 1,
        },
      });
    } else if (fc.name === 'lanjut_kalimat_berikutnya') {
      if (awaitingAdvance || sessionDone) {
        responses.push({
          id: fc.id,
          name: fc.name,
          response: { ok: true, already_advanced: true },
        });
      } else {
        awaitingAdvance = true;
        const passedIdx = activeIdx;
        const isLast = passedIdx + 1 >= sentencesGundul.length;
        responses.push({
          id: fc.id,
          name: fc.name,
          response: {
            ok: true,
            kalimat_lulus: passedIdx + 1,
            kalimat_berikutnya: isLast ? null : passedIdx + 2,
            selesai: isLast,
          },
        });
        handleSentencePassed(passedIdx, String(fc.args?.pujian || 'Tepat sekali!'));
      }
    } else {
      responses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true },
      });
    }
  }

  ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
}

function handleServerMessage(msg, startPrompt) {
  if (msg.setupComplete) {
    setStatus(`Terhubung! Tutor menyapa singkat, lalu silakan baca Kalimat 1 dari ${sentencesGundul.length}.`);
    tutor.setState('listening', 'Tutor menyapa…');
    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: startPrompt }] }],
          turnComplete: true,
        },
      }),
    );
    liveAudio
      .startMic((pcmB64) => {
        if (!ws || ws.readyState !== WebSocket.OPEN || sessionDone) return;
        ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: { data: pcmB64, mimeType: 'audio/pcm;rate=16000' },
            },
          }),
        );
      })
      .then((micAnalyser) => {
        tutor.attachMicAnalyser(micAnalyser);
      })
      .catch((err) => {
        showError(`Mikrofon tidak dapat diakses: ${err.message}. Pastikan izin mikrofon aktif.`);
      });
    startCountdown();
    return;
  }

  if (msg.toolCall) {
    handleToolCall(msg.toolCall);
  }

  const sc = msg.serverContent;
  if (!sc) return;

  if (sc.interrupted) {
    liveAudio.stopPlayback();
  }

  if (sc.inputTranscription?.text) {
    // Jika santri mulai membaca kalimat berikutnya saat kartu reveal sedang tampil (>1.2 dtk), langsung maju!
    if (awaitingAdvance && activeIdx + 1 < sentencesGundul.length && Date.now() - revealShownAt > 1200) {
      advanceNow();
    }
    if (!curMeBubble) curMeBubble = addBubble('me');
    appendBubbleText(curMeBubble, sc.inputTranscription.text);
  }

  if (sc.outputTranscription?.text) {
    if (!curAiBubble) curAiBubble = addBubble('ai');
    appendBubbleText(curAiBubble, sc.outputTranscription.text);
  }

  const parts = sc.modelTurn?.parts || [];
  for (const p of parts) {
    if (p.inlineData?.data) {
      liveAudio.playPcm24k(p.inlineData.data);
    }
    if (p.text && !sc.outputTranscription) {
      if (!curAiBubble) curAiBubble = addBubble('ai');
      appendBubbleText(curAiBubble, p.text);
    }
  }

  if (sc.turnComplete) {
    curMeBubble = null;
    curAiBubble = null;
  }
}

function startCountdown() {
  stopCountdown();
  remainingSeconds = SESSION_MAX_SECONDS;
  const el = $('qai-timer');
  el.textContent = formatTimer(remainingSeconds);
  el.classList.remove('warn');
  countdownTimer = setInterval(() => {
    remainingSeconds -= 1;
    el.textContent = formatTimer(remainingSeconds);
    if (remainingSeconds <= 120) el.classList.add('warn');
    if (remainingSeconds <= 0) {
      setStatus('Waktu sesi 15 menit telah habis.');
      endSession(true);
    }
  }, 1000);
}

function stopCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = null;
}

function endSession(silent = false) {
  userStopped = true;
  clearTimeout(advanceTimer);
  advanceTimer = null;
  awaitingAdvance = false;
  stopCountdown();
  if (ws) {
    try {
      ws.close();
    } catch {}
    ws = null;
  }
  liveAudio.stopAll();
  tutor.reset();
  sessionActive = false;
  curMeBubble = null;
  curAiBubble = null;
  document.body.classList.remove('is-playing');
  $('btn-start').disabled = false;
  $('btn-stop').disabled = true;
  $('btn-mute').hidden = true;
  $('btn-mute').classList.remove('muted-on');
  $('btn-mute').textContent = 'Bisukan Mic';
  $('qai-manual-row').hidden = true;
  $('qai-timer').textContent = formatTimer(SESSION_MAX_SECONDS);
  $('qai-timer').classList.remove('warn');
  if (!silent) {
    setStatus('Sesi membaca dihentikan. Kamu bisa mulai lagi kapan saja.');
  }
}

function goBackToPicker() {
  endSession(true);
  selectedText = null;
  $('qai-arena-view').hidden = true;
  $('qai-picker-view').hidden = false;
  $('qai-hero').hidden = false;
}

async function startSession() {
  if (!selectedText || sessionActive) return;
  clearError();
  userStopped = false;
  sessionDone = false;
  awaitingAdvance = false;
  mistakesBySentence = new Map();
  revealedBySentence = new Map();
  activeIdx = 0;
  $('qai-summary-wrap').hidden = true;
  $('qai-summary-wrap').innerHTML = '';

  audio.unlock();
  audio.effect('tap');
  const aiAnalyser = liveAudio.preparePlayback();
  tutor.attachAiAnalyser(aiAnalyser);

  sessionActive = true;
  document.body.classList.add('is-playing');
  $('btn-start').disabled = true;
  $('btn-stop').disabled = false;
  $('btn-mute').hidden = false;
  tutor.setState('connecting', 'Menghubungkan…');
  setStatus('Menyiapkan bacaan gundul & Tutor AI…');

  let sesi;
  try {
    const res = await fetch(`${BASE}/api/kalam/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'qiroah', qiroahTextId: selectedText.id }),
    });
    sesi = await res.json().catch(() => ({}));
    if (!res.ok || !sesi.ok) {
      throw new Error(sesi.error || `Gagal menyiapkan sesi (HTTP ${res.status})`);
    }
  } catch (err) {
    showError(err.message);
    endSession(true);
    setStatus('Gagal menyiapkan sesi Qiroah AI. Coba lagi.');
    return;
  }

  sentencesGundul = sesi.qiroah?.kalimatGundul || [];
  if (!sentencesGundul.length) {
    showError('Teks bacaan ini belum memiliki kalimat yang bisa dibaca.');
    endSession(true);
    return;
  }

  renderActiveGundulCard();
  $('qai-manual-row').hidden = false;
  setStatus('Menghubungkan suara ke Tutor Qiroah…');

  ws = new WebSocket(sesi.url);
  ws.onopen = () => {
    ws.send(JSON.stringify({ setup: sesi.setup }));
  };
  ws.onmessage = async (ev) => {
    const raw = typeof ev.data === 'string' ? ev.data : await ev.data.text();
    try {
      handleServerMessage(JSON.parse(raw), sesi.startPrompt);
    } catch {
      // ignore
    }
  };
  ws.onerror = () => {
    showError('Koneksi suara terganggu. Periksa koneksi internetmu lalu coba lagi.');
  };
  ws.onclose = (ev) => {
    if (!userStopped && sessionActive && !sessionDone) {
      setStatus(`Sesi berakhir${ev.reason ? `: ${ev.reason}` : '.'}`);
      endSession(true);
    }
  };
}

async function handleManualNext() {
  if (!sessionActive || sessionDone) return;
  audio.effect('tap');
  if (awaitingAdvance) {
    advanceNow();
    return;
  }
  const skippedIdx = activeIdx;
  if (skippedIdx + 1 >= sentencesGundul.length) {
    finishReadingWithSummary();
    return;
  }
  activeIdx = skippedIdx + 1;
  renderActiveGundulCard();
  setStatus(`Berpindah ke Kalimat ${activeIdx + 1} dari ${sentencesGundul.length}. Silakan mulai membaca.`);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `[Sistem] Santri memilih lanjut ke Kalimat ${activeIdx + 1}. Persilakan santri membaca Kalimat ${activeIdx + 1} secara singkat tanpa membacakan teksnya.`,
                },
              ],
            },
          ],
          turnComplete: true,
        },
      }),
    );
  }
}

async function init() {
  fillIcons();
  const auth = await ensureSubpageAccess('qiroah');
  if (!auth) return;
  if (
    Array.isArray(auth.gameConfig?.qiroah?.modes) &&
    !auth.gameConfig.qiroah.modes.includes('reading')
  ) {
    location.replace(`${BASE || '.'}/?category=qiroah`);
    return;
  }

  if (auth.santri?.programNama) {
    const suffix =
      auth.santri.isAkbarnas && auth.santri.akbarnasBulan
        ? auth.santri.akbarnasBulan === 2
          ? ' · Bulan 1 & 2'
          : ' · Bulan 1'
        : '';
    $('qai-program-label').textContent = `${auth.santri.programNama}${suffix}`;
  }

  await loadReadings();
}

$('qai-refresh').onclick = () => {
  audio.effect('tap');
  loadReadings();
};
$('btn-back-picker').onclick = () => {
  audio.effect('tap');
  goBackToPicker();
};
$('btn-start').onclick = startSession;
$('btn-stop').onclick = () => {
  audio.effect('tap');
  endSession(false);
};
$('btn-mute').onclick = () => {
  const nextMuted = !liveAudio.muted;
  liveAudio.setMuted(nextMuted);
  audio.effect('tap');
  $('btn-mute').classList.toggle('muted-on', nextMuted);
  $('btn-mute').textContent = nextMuted ? 'Aktifkan Mic' : 'Bisukan Mic';
  if (sessionActive && !liveAudio.talking) {
    tutor.setState('listening', nextMuted ? 'Mic dibisukan' : 'Giliranmu membaca');
  }
};
$('btn-manual-next').onclick = handleManualNext;

window.addEventListener('pagehide', () => endSession(true));
init();
