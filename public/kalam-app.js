import { $, esc, fillIcons, audio, BASE } from './learn-shared.js';
import { ensureSubpageAccess } from './auth-guard.js';
import { MascotTutor } from './mascot-tutor.js';
import { LiveAudioBridge, isArabicDominant, formatTimer } from './live-audio.js?v=2';

const SESSION_MAX_SECONDS = 15 * 60;

const MODE_META = {
  tema: {
    over: 'ROLEPLAY PROGRAM',
    title: 'Roleplay Bertema',
    desc: 'Simulasi percakapan sesuai tema programmu.',
  },
  bebas: {
    over: 'MUHADATSAH HURRAH',
    title: 'Obrolan Bebas',
    desc: 'Ngobrol santai dalam bahasa Arab sehari-hari.',
  },
  koreksi: {
    over: 'TADRIB & TASHHIH',
    title: 'Mode Koreksi',
    desc: 'Terjemah lisan / dialog Arab dengan koreksi Indonesia.',
  },
};

const LEVEL_LABELS = {
  pemula: 'Pemula',
  menengah: 'Menengah',
  lanjutan: 'Lanjutan',
};

let enabledModes = [];
let themes = [];
let selectedMode = 'bebas';
let selectedThemeId = null;
let koreksiSubMode = 'koreksi_terjemah'; // koreksi_terjemah | koreksi_dialog
let selectedLevel = 'pemula';

let ws = null;
let sessionActive = false;
let micStreamingReady = false;
let userStopped = false;
let curMeBubble = null;
let curAiBubble = null;
let countdownTimer = null;
let remainingSeconds = SESSION_MAX_SECONDS;

const tutor = new MascotTutor($('kalam-mascot-stage'));
tutor.bindMicMeter($('kalam-mic-meter'));

const liveAudio = new LiveAudioBridge({
  onTalkingChange: (talking) => {
    if (!sessionActive) return;
    if (talking) {
      tutor.setState('talking', 'Tutor berbicara');
    } else {
      tutor.setState('listening', liveAudio.muted ? 'Mic dibisukan' : 'Giliranmu bicara');
    }
  },
  onAiAnalyserReady: (analyser) => {
    tutor.attachAiAnalyser(analyser);
  },
});

function showError(msg) {
  const el = $('kalam-error');
  el.textContent = msg;
  el.hidden = false;
}

function clearError() {
  const el = $('kalam-error');
  el.textContent = '';
  el.hidden = true;
}

function setStatus(text) {
  $('kalam-status').textContent = text;
}

function addBubble(who) {
  const empty = $('kalam-log-empty');
  if (empty) empty.remove();

  const wrap = document.createElement('div');
  wrap.className = `tutor-msg ${who} id-line`;
  const meta = document.createElement('span');
  meta.className = 'tutor-msg-meta';
  meta.textContent = who === 'me' ? 'Kamu' : 'Tutor Mufrodatuna';
  const body = document.createElement('span');
  body.className = 'tutor-msg-body';
  wrap.append(meta, body);
  $('kalam-log').appendChild(wrap);
  $('kalam-log').scrollTop = $('kalam-log').scrollHeight;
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
  $('kalam-log').scrollTop = $('kalam-log').scrollHeight;
}

function updateSessionMeta() {
  const meta = $('kalam-session-meta');
  if (selectedMode === 'tema') {
    const t = themes.find((x) => x.id === selectedThemeId);
    meta.innerHTML = t
      ? `<span class="tutor-chip">Roleplay: ${esc(t.title)}</span><span class="tutor-chip soft">${esc(LEVEL_LABELS[t.level] || t.level)}</span>`
      : '<span class="tutor-chip">Roleplay Bertema</span>';
  } else if (selectedMode === 'koreksi') {
    const subLabel =
      koreksiSubMode === 'koreksi_terjemah' ? 'Terjemah Lisan (ID → AR)' : 'Dialog Berkoreksi';
    meta.innerHTML = `<span class="tutor-chip">Mode Koreksi · ${esc(subLabel)}</span><span class="tutor-chip soft">${esc(LEVEL_LABELS[selectedLevel])}</span>`;
  } else {
    meta.innerHTML = '<span class="tutor-chip">Obrolan Bebas (Muhadatsah Hurrah)</span>';
  }
}

function renderModeTabs() {
  const container = $('kalam-mode-tabs');
  container.innerHTML = enabledModes
    .map((m) => {
      const info = MODE_META[m];
      if (!info) return '';
      const active = m === selectedMode;
      return `<button type="button" class="tutor-mode-card${active ? ' active' : ''}" data-mode="${m}" role="tab" aria-selected="${active}">
        <small>${info.over}</small>
        <strong>${info.title}</strong>
        <span>${info.desc}</span>
      </button>`;
    })
    .join('');

  container.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.onclick = () => {
      if (sessionActive) return;
      selectedMode = btn.dataset.mode;
      audio.effect('tap');
      const url = new URL(location.href);
      url.searchParams.set('mode', selectedMode);
      window.history.replaceState(null, '', url);
      renderModeTabs();
      renderSetupPanel();
    };
  });
}

function renderSetupPanel() {
  const panel = $('kalam-setup');
  clearError();

  if (selectedMode === 'tema') {
    if (!themes.length) {
      panel.innerHTML = `
        <h3>Tema Roleplay Program</h3>
        <div class="tutor-empty-note">
          Belum ada tema roleplay Kalam yang ditambahkan untuk programmu di CMS.
          ${enabledModes.some((m) => m !== 'tema') ? 'Sementara ini kamu bisa langsung mencoba <b>Obrolan Bebas</b> atau <b>Mode Koreksi</b> di atas.' : 'Hubungi ustadz/admin untuk menambahkan tema di menu <b>Bank Kalam</b> CMS.'}
        </div>
      `;
      $('btn-start').disabled = true;
      setStatus('Belum ada tema untuk mode Roleplay Bertema.');
      updateSessionMeta();
      return;
    }

    if (!themes.some((t) => t.id === selectedThemeId)) {
      selectedThemeId = themes[0].id;
    }
    const activeTheme = themes.find((t) => t.id === selectedThemeId) || themes[0];

    panel.innerHTML = `
      <h3>Pilih Tema Percakapan (${themes.length} tema tersedia)</h3>
      <div class="tutor-theme-grid">
        ${themes
          .map((t) => {
            const active = t.id === selectedThemeId;
            const monthBadge = t.akbarnas_bulan ? ` · Bulan ${t.akbarnas_bulan}` : '';
            return `<button type="button" class="tutor-theme-item${active ? ' active' : ''}" data-theme-id="${t.id}">
              ${t.title_arab ? `<span class="ar-title" lang="ar" dir="rtl">${esc(t.title_arab)}</span>` : ''}
              <b>${esc(t.title)}</b>
              <small>${esc(t.description || `${LEVEL_LABELS[t.level] || t.level}${monthBadge}`)}</small>
            </button>`;
          })
          .join('')}
      </div>
      ${
        activeTheme
          ? `<div class="tutor-theme-preview">
              <div><strong>Peran Tutor:</strong> ${esc(activeTheme.role_ai || 'Lawan bicara ramah')} · <strong>Peranmu:</strong> ${esc(activeTheme.role_santri || 'Santri berlatih')}</div>
              <div><strong>Tingkat:</strong> ${esc(LEVEL_LABELS[activeTheme.level] || activeTheme.level)}${activeTheme.akbarnas_bulan ? ` · Akbarnas Bulan ${activeTheme.akbarnas_bulan}` : ''}</div>
              ${activeTheme.target_vocab ? `<div class="vocab-line" lang="ar" dir="rtl">${esc(activeTheme.target_vocab)}</div>` : ''}
            </div>`
          : ''
      }
    `;

    panel.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.onclick = () => {
        if (sessionActive) return;
        selectedThemeId = Number(btn.dataset.themeId);
        audio.effect('tap');
        renderSetupPanel();
      };
    });
    $('btn-start').disabled = false;
    setStatus(`Tema “${activeTheme.title}” siap. Tekan Mulai Ngobrol untuk memulai.`);
  } else if (selectedMode === 'koreksi') {
    panel.innerHTML = `
      <h3>Pilih Jenis Latihan Koreksi</h3>
      <div class="tutor-submode-grid">
        <button type="button" class="tutor-theme-item${koreksiSubMode === 'koreksi_terjemah' ? ' active' : ''}" data-sub="koreksi_terjemah">
          <b>Tantangan Terjemah Lisan (ID → AR)</b>
          <small>Tutor memberi kalimat bahasa Indonesia, kamu terjemahkan ke Arab secara lisan, lalu dikoreksi detail dalam bahasa Indonesia.</small>
        </button>
        <button type="button" class="tutor-theme-item${koreksiSubMode === 'koreksi_dialog' ? ' active' : ''}" data-sub="koreksi_dialog">
          <b>Dialog Berkoreksi Aktif</b>
          <small>Tutor mengajak dialog Arab sederhana dan langsung mengoreksi nahwu, harakat, atau pilihan katamu dalam bahasa Indonesia.</small>
        </button>
      </div>
      <div>
        <small style="font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.6px">Tingkat Kesulitan</small>
        <div class="tutor-level-pills">
          ${Object.entries(LEVEL_LABELS)
            .map(
              ([lvl, label]) =>
                `<button type="button" class="tutor-pill-btn${selectedLevel === lvl ? ' active' : ''}" data-level="${lvl}">${label}</button>`,
            )
            .join('')}
        </div>
      </div>
    `;
    panel.querySelectorAll('[data-sub]').forEach((btn) => {
      btn.onclick = () => {
        if (sessionActive) return;
        koreksiSubMode = btn.dataset.sub;
        audio.effect('tap');
        renderSetupPanel();
      };
    });
    panel.querySelectorAll('[data-level]').forEach((btn) => {
      btn.onclick = () => {
        if (sessionActive) return;
        selectedLevel = btn.dataset.level;
        audio.effect('tap');
        renderSetupPanel();
      };
    });
    $('btn-start').disabled = false;
    setStatus('Mode Koreksi siap. Tutor akan membimbing dan mengoreksi dalam bahasa Indonesia.');
  } else {
    panel.innerHTML = `
      <h3>Obrolan Bebas (Muhadatsah Hurrah)</h3>
      <p class="muted" style="font-size:13.5px;line-height:1.6">
        Ceritakan harimu, aktivitas di pesantren, atau topik apa saja dalam bahasa Arab fusha sederhana.
        Jika kamu kesulitan mencari kata atau ada kekeliruan, Tutor akan membantumu dengan penjelasan singkat berbahasa Indonesia.
      </p>
    `;
    $('btn-start').disabled = false;
    setStatus('Obrolan Bebas siap. Tekan Mulai Ngobrol untuk menyapa Tutor.');
  }

  updateSessionMeta();
}

function startCountdown() {
  stopCountdown();
  remainingSeconds = SESSION_MAX_SECONDS;
  const el = $('kalam-timer');
  el.textContent = formatTimer(remainingSeconds);
  el.classList.remove('warn');
  countdownTimer = setInterval(() => {
    remainingSeconds -= 1;
    el.textContent = formatTimer(remainingSeconds);
    if (remainingSeconds <= 120) el.classList.add('warn');
    if (remainingSeconds <= 0) {
      setStatus('Waktu sesi 15 menit telah habis. Kamu bisa memulai sesi baru kapan saja.');
      endSession(true);
    }
  }, 1000);
}

function stopCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = null;
}

function setUiActive(active) {
  sessionActive = active;
  document.body.classList.toggle('is-playing', active);
  $('kalam-mode-tabs').hidden = active;
  $('kalam-setup').hidden = active;
  $('kalam-hero').hidden = active;
  $('btn-start').disabled = active;
  $('btn-stop').disabled = !active;
  $('btn-mute').hidden = !active;
  if (!active) {
    $('btn-mute').classList.remove('muted-on');
    $('btn-mute').textContent = 'Bisukan Mic';
  }
}

function handleServerMessage(msg, startPrompt) {
  if (msg.setupComplete) {
    micStreamingReady = true;
    setStatus('Terhubung! Tutor menyapa duluan, lalu giliranmu berbicara.');
    tutor.setState('listening', 'Tutor menyapa…');
    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: startPrompt }] }],
          turnComplete: true,
        },
      }),
    );
    startCountdown();
    return;
  }

  const sc = msg.serverContent;
  if (!sc) return;

  if (sc.interrupted) {
    liveAudio.stopPlayback();
  }

  if (sc.inputTranscription?.text) {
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

function endSession(silent = false) {
  userStopped = true;
  micStreamingReady = false;
  stopCountdown();
  if (ws) {
    try {
      ws.close();
    } catch {}
    ws = null;
  }
  liveAudio.stopAll();
  tutor.reset();
  curMeBubble = null;
  curAiBubble = null;
  setUiActive(false);
  $('kalam-timer').textContent = formatTimer(SESSION_MAX_SECONDS);
  $('kalam-timer').classList.remove('warn');
  if (!silent) {
    setStatus('Sesi selesai. Syukran, sampai jumpa di latihan berikutnya!');
  }
}

async function startSession() {
  if (sessionActive) return;
  clearError();
  userStopped = false;
  micStreamingReady = false;

  setUiActive(true);
  tutor.setState('connecting', 'Menyiapkan mikrofon…');
  setStatus('Meminta izin mikrofon terlebih dahulu…');

  // 1. Buka mikrofon DULUAN di dalam klik user agar rute audio Android stabil sebelum playCtx dibuat
  try {
    const micAnalyser = await liveAudio.startMic((pcmB64) => {
      if (!micStreamingReady || !ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: { data: pcmB64, mimeType: 'audio/pcm;rate=16000' },
          },
        }),
      );
    });
    tutor.attachMicAnalyser(micAnalyser);
    liveAudio.ensurePlayback();
  } catch (err) {
    showError(`Mikrofon tidak dapat diakses: ${err.message}. Pastikan izin mikrofon aktif.`);
    endSession(true);
    setStatus('Izin mikrofon diperlukan untuk berbicara dengan Tutor AI.');
    return;
  }

  tutor.setState('connecting', 'Menghubungkan…');
  setStatus('Menyiapkan sesi Tutor AI…');

  const payload =
    selectedMode === 'tema'
      ? { mode: 'tema', themeId: selectedThemeId }
      : selectedMode === 'koreksi'
        ? { mode: koreksiSubMode, level: selectedLevel }
        : { mode: 'bebas' };

  let sesi;
  try {
    const res = await fetch(`${BASE}/api/kalam/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    sesi = await res.json().catch(() => ({}));
    if (!res.ok || !sesi.ok) {
      throw new Error(sesi.error || `Gagal memulai sesi (HTTP ${res.status})`);
    }
  } catch (err) {
    showError(err.message);
    endSession(true);
    setStatus('Gagal menyiapkan sesi. Silakan coba lagi.');
    return;
  }

  setStatus('Menghubungkan suara ke Tutor AI…');
  ws = new WebSocket(sesi.url);
  ws.onopen = () => {
    ws.send(JSON.stringify({ setup: sesi.setup }));
  };
  ws.onmessage = async (ev) => {
    const raw = typeof ev.data === 'string' ? ev.data : await ev.data.text();
    try {
      handleServerMessage(JSON.parse(raw), sesi.startPrompt);
    } catch {
      // ignore non-json frames
    }
  };
  ws.onerror = () => {
    showError('Koneksi suara terganggu. Periksa koneksi internetmu lalu coba lagi.');
  };
  ws.onclose = (ev) => {
    if (!userStopped && sessionActive) {
      setStatus(`Sesi berakhir${ev.reason ? `: ${ev.reason}` : '.'}`);
      endSession(true);
    }
  };
}

async function init() {
  fillIcons();
  const auth = await ensureSubpageAccess('kalam');
  if (!auth) return;

  if (auth.santri?.programNama) {
    const suffix =
      auth.santri.isAkbarnas && auth.santri.akbarnasBulan
        ? auth.santri.akbarnasBulan === 2
          ? ' · Bulan 1 & 2'
          : ' · Bulan 1'
        : '';
    $('kalam-program-label').textContent = `${auth.santri.programNama}${suffix}`;
  }

  try {
    const res = await fetch(`${BASE}/api/kalam/themes`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Gagal memuat konfigurasi Kalam.');
    }
    enabledModes = (data.modes || []).filter((m) => Object.hasOwn(MODE_META, m));
    themes = data.themes || [];
    if (!data.enabled || !enabledModes.length) {
      $('kalam-setup').innerHTML =
        '<div class="tutor-empty-note">Mapel Kalam belum diaktifkan untuk programmu saat ini.</div>';
      $('btn-start').disabled = true;
      return;
    }

    const reqMode = new URLSearchParams(location.search).get('mode');
    selectedMode = enabledModes.includes(reqMode) ? reqMode : enabledModes[0];
    if (themes.length) selectedThemeId = themes[0].id;

    renderModeTabs();
    renderSetupPanel();
  } catch (err) {
    showError(err.message);
    $('btn-start').disabled = true;
  }
}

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
    tutor.setState('listening', nextMuted ? 'Mic dibisukan' : 'Giliranmu bicara');
  }
};
$('btn-clear-log').onclick = () => {
  $('kalam-log').innerHTML =
    '<p class="muted" id="kalam-log-empty" style="font-size:13px">Transkrip dibersihkan.</p>';
};

window.addEventListener('pagehide', () => endSession(true));
init();
