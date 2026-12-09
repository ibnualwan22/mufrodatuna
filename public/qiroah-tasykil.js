import { esc, mascot, setPose, audio, icon, animate } from './learn-shared.js';
import { hideVowels } from './qiroah-reading-text.mjs';

const HARAKAT = [
  { key: 'a', mark: '\u064E', sample: '\u0640\u064E', name: 'Fathah', irob: 'Nashab', shortcut: '1' },
  { key: 'i', mark: '\u0650', sample: '\u0640\u0650', name: 'Kasrah', irob: 'Jar', shortcut: '2' },
  { key: 'u', mark: '\u064F', sample: '\u0640\u064F', name: 'Dhammah', irob: 'Rafa\u2018', shortcut: '3' },
];
const BY_KEY = Object.fromEntries(HARAKAT.map(h => [h.key, h]));

export function createTasykilArena({ textElement, toolsElement, progressElement, helpElement, call }) {
  let source = null, targets = [], index = 0, results = [];
  let score = 0, streak = 0, bestStreak = 0, busy = false, answeredCurrent = false, generation = 0;

  const activeTarget = () => targets[index] || null;

  function drawText(revealAll = false) {
    if (!source) return;
    if (revealAll) {
      textElement.textContent = source.teks;
      textElement.classList.add('qr-with-help');
      return;
    }
    textElement.classList.remove('qr-with-help');
    const doneMap = new Map(results.map(r => [r.id, r]));
    let cursor = 0, html = '';
    for (const target of targets) {
      html += esc(hideVowels(source.teks.slice(cursor, target.start)));
      const res = doneMap.get(target.id);
      const selected = activeTarget()?.id === target.id && !answeredCurrent;
      const shownMark = res ? BY_KEY[res.expected]?.mark || '' : '';
      const markSpan = res
        ? `<span class="qr-heard-mark ${res.correct ? '' : 'is-wrong'}" role="img" aria-label="Harakat ${BY_KEY[res.expected]?.name || ''}">&#8205;${shownMark}</span>`
        : '';
      html += `<span class="qr-word ${selected ? 'is-active' : ''} ${res ? 'is-done' : ''} ${res && !res.correct ? 'has-error' : ''}" ${selected ? 'aria-current="step"' : ''}>${esc(hideVowels(source.teks.slice(target.start, target.end)))}${markSpan}</span>`;
      cursor = target.end;
    }
    html += esc(hideVowels(source.teks.slice(cursor)));
    textElement.innerHTML = html;
  }

  function drawProgress() {
    if (!targets.length) {
      progressElement.textContent = '';
      return;
    }
    const done = results.length;
    progressElement.textContent = done >= targets.length
      ? `Selesai · ${score} poin · beruntun terbaik ${bestStreak}`
      : `Kata ${index + 1} dari ${targets.length} · ${score} poin · beruntun ${streak}`;
    const bar = toolsElement.querySelector('#qt-progress-bar');
    if (bar) bar.style.transform = `scaleX(${targets.length ? done / targets.length : 0})`;
  }

  function playWord(word, slow = false) {
    if (!word) return;
    audio.speak(word, slow).catch(() => {});
  }

  function showSummary() {
    drawText(true);
    drawProgress();
    audio.effect('complete');
    const correctCount = results.filter(r => r.correct).length;
    const summaryEl = toolsElement.querySelector('#qt-summary');
    const activeWrap = toolsElement.querySelector('#qt-active');
    if (activeWrap) activeWrap.hidden = true;
    summaryEl.hidden = false;
    summaryEl.innerHTML = `
      <div class="qt-summary-head">
        <div>
          <span class="overline muted">HASIL TASYKIL I‘ROB</span>
          <h3>${correctCount} dari ${targets.length} kata tepat · ${score} poin</h3>
          <p class="muted">Kalimat di atas kini tampil lengkap beserta harakatnya. Simak pelafalan utuh atau ulangi latihan.</p>
        </div>
        <button type="button" class="button subtle qt-audio-btn" id="qt-play-full">${icon('volume')} Dengarkan kalimat lengkap</button>
      </div>
      <div class="qt-summary-list">
        ${results.map(r => `
          <article class="qr-summary-row">
            <div>
              <span lang="ar" dir="rtl" class="qr-summary-word">${esc(r.word)}</span>
              <div class="qt-row-actions">
                <button type="button" class="button subtle qt-word-play" data-speak="${esc(r.word)}" aria-label="Dengarkan ${esc(r.word)}">${icon('volume')}</button>
                <b class="${r.correct ? 'qt-ok-tag' : 'qr-summary-wrong'}">${r.correct ? 'Tepat' : 'Perlu ditinjau'}</b>
              </div>
            </div>
            <p>Pilihanmu: ${BY_KEY[r.choice]?.name || '—'} · Acuan: ${BY_KEY[r.expected]?.name || '—'} (${BY_KEY[r.expected]?.irob || ''})</p>
            ${r.note ? `<small>${esc(r.note)}</small>` : ''}
          </article>
        `).join('')}
      </div>
      <div class="qt-summary-actions">
        <button type="button" class="button primary" id="qt-again">${icon('refresh')} Main lagi</button>
      </div>
    `;
    summaryEl.querySelector('#qt-play-full').onclick = () => playWord(source.teks, false);
    summaryEl.querySelectorAll('[data-speak]').forEach(btn => {
      btn.onclick = () => playWord(btn.dataset.speak, false);
    });
    summaryEl.querySelector('#qt-again').onclick = () => start(source);
    setPose(toolsElement.querySelector('#qt-mascot'), 'correct', true);
  }

  function renderActiveQuestion() {
    const target = activeTarget();
    if (!target) {
      showSummary();
      return;
    }
    answeredCurrent = false;
    drawText(false);
    drawProgress();

    const wordEl = toolsElement.querySelector('#qt-current-word');
    if (wordEl) wordEl.textContent = hideVowels(source.teks.slice(target.start, target.end));

    const optsEl = toolsElement.querySelector('#qt-options');
    optsEl.innerHTML = HARAKAT.map(h => `
      <button type="button" class="qt-harakat-btn" data-choice="${h.key}">
        <span class="qt-mark" lang="ar" dir="rtl">${h.sample}</span>
        <strong>${h.name}</strong>
        <small>${h.irob} · [${h.shortcut}]</small>
      </button>
    `).join('');
    optsEl.querySelectorAll('[data-choice]').forEach(btn => {
      btn.onclick = () => choose(btn.dataset.choice, btn);
    });

    const fb = toolsElement.querySelector('#qt-feedback');
    fb.hidden = true;
    fb.className = 'qt-feedback';
    fb.innerHTML = '';

    const nextBtn = toolsElement.querySelector('#qt-next');
    if (nextBtn) nextBtn.hidden = true;

    setPose(toolsElement.querySelector('#qt-mascot'), 'encourage');
    const msg = toolsElement.querySelector('#qt-message');
    if (msg) msg.textContent = 'Pilih harakat akhir kata yang disorot sesuai kedudukannya dalam kalimat.';
    animate(optsEl, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180 });
  }

  async function choose(choice, buttonEl) {
    const target = activeTarget();
    if (!target || busy || answeredCurrent) return;
    busy = true;
    const ticket = generation;
    toolsElement.querySelectorAll('.qt-harakat-btn').forEach(b => { b.disabled = true; });
    try {
      const response = await call('qiroah:tasykilCheck', { id: source.id, targetId: target.id, choice });
      if (ticket !== generation) return;
      const res = response.result;
      answeredCurrent = true;
      results.push(res);

      if (res.correct) {
        streak++;
        bestStreak = Math.max(bestStreak, streak);
        const bonus = streak >= 3 ? 25 : 0;
        score += 100 + bonus;
        audio.effect('correct');
        buttonEl?.classList.add('is-correct');
        setPose(toolsElement.querySelector('#qt-mascot'), 'correct', true);
      } else {
        streak = 0;
        audio.effect('wrong');
        buttonEl?.classList.add('is-wrong');
        toolsElement.querySelector(`[data-choice="${res.expected}"]`)?.classList.add('is-correct');
        setPose(toolsElement.querySelector('#qt-mascot'), 'thinking');
      }

      drawText(false);
      drawProgress();
      playWord(res.word, false);

      const expectedMeta = BY_KEY[res.expected];
      const fb = toolsElement.querySelector('#qt-feedback');
      fb.hidden = false;
      fb.className = `qt-feedback ${res.correct ? 'is-ok' : 'is-no'}`;
      fb.innerHTML = `
        <div class="qt-fb-top">
          <div>
            <strong>${res.correct ? 'Tepat!' : 'Belum tepat'} — <span lang="ar" dir="rtl">${esc(res.word)}</span> (${expectedMeta.name} · ${expectedMeta.irob})</strong>
            <p>${esc(res.note || 'Perhatikan kedudukan kata dalam kalimat.')}</p>
          </div>
          <div class="qt-fb-audio">
            <button type="button" class="button subtle qt-audio-btn" id="qt-replay">${icon('volume')} Dengarkan</button>
            <button type="button" class="button subtle qt-audio-btn" id="qt-replay-slow">Lambat</button>
          </div>
        </div>
      `;
      fb.querySelector('#qt-replay').onclick = () => playWord(res.word, false);
      fb.querySelector('#qt-replay-slow').onclick = () => playWord(res.word, true);

      const msg = toolsElement.querySelector('#qt-message');
      if (msg) msg.textContent = res.correct ? 'أَحْسَنْتَ! Dengarkan pelafalannya lalu lanjut ke kata berikutnya.' : 'Perhatikan catatan i‘robnya sebelum melanjutkan.';

      const nextBtn = toolsElement.querySelector('#qt-next');
      nextBtn.hidden = false;
      nextBtn.textContent = index + 1 >= targets.length ? 'Lihat hasil akhir →' : 'Kata berikutnya →';
      nextBtn.focus({ preventScroll: true });
    } catch (error) {
      if (ticket !== generation) return;
      toolsElement.querySelectorAll('.qt-harakat-btn').forEach(b => { b.disabled = false; });
      const msg = toolsElement.querySelector('#qt-message');
      if (msg) msg.textContent = error.message;
    } finally {
      if (ticket === generation) busy = false;
    }
  }

  function advance() {
    if (!answeredCurrent || busy) return;
    audio.effect('tap');
    index++;
    renderActiveQuestion();
  }

  function onKeydown(event) {
    if (!source || !targets.length) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (!answeredCurrent) {
      const hit = HARAKAT.find(h => h.shortcut === event.key);
      if (hit) {
        event.preventDefault();
        choose(hit.key, toolsElement.querySelector(`[data-choice="${hit.key}"]`));
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      const summaryEl = toolsElement.querySelector('#qt-summary');
      if (summaryEl && summaryEl.hidden) {
        event.preventDefault();
        advance();
      }
    }
  }

  function renderShell() {
    toolsElement.innerHTML = `
      <div class="qr-shell qt-shell">
        <div class="qr-top">
          <div id="qt-mascot" class="qr-mascot">${mascot('encourage')}</div>
          <div>
            <span class="overline muted">TASYKIL I‘ROB · HARAKAT AKHIR</span>
            <h3>Lengkapi harakat akhir</h3>
            <p>Ketuk harakat yang tepat untuk kata yang disorot. Pelafalan Arab dan kaidah nahwunya langsung muncul.</p>
          </div>
        </div>
        <div class="qr-progress-track" aria-hidden="true"><i id="qt-progress-bar"></i></div>
        <div id="qt-active">
          <div class="qr-current">
            <span>KATA SASARAN</span>
            <strong id="qt-current-word" lang="ar" dir="rtl">—</strong>
          </div>
          <p id="qt-message" role="status" aria-live="polite">Menyiapkan soal tasykil…</p>
          <div id="qt-options" class="qt-options"></div>
          <div id="qt-feedback" class="qt-feedback" hidden></div>
          <div class="qt-next-row">
            <button type="button" class="button primary" id="qt-next" hidden>Kata berikutnya →</button>
          </div>
        </div>
        <div id="qt-summary" hidden></div>
      </div>
    `;
    toolsElement.querySelector('#qt-next').onclick = advance;
  }

  async function start(text) {
    stop();
    source = text;
    index = 0;
    results = [];
    score = 0;
    streak = 0;
    bestStreak = 0;
    answeredCurrent = false;
    renderShell();
    textElement.textContent = hideVowels(text.teks);
    progressElement.textContent = '';
    helpElement.textContent = 'Kalimat tampil tanpa harakat. Tentukan harakat akhir setiap kata sasaran.';

    const ticket = generation;
    try {
      const response = await call('qiroah:tasykilGet', { id: text.id });
      if (ticket !== generation) return;
      const data = response.tasykil;
      targets = data?.targets || [];
      if (!targets.length) {
        toolsElement.querySelector('#qt-active').hidden = true;
        toolsElement.querySelector('#qt-summary').hidden = false;
        toolsElement.querySelector('#qt-summary').innerHTML = '<p class="muted">Bacaan ini belum memiliki target harakat akhir atau anotasi i‘rob. Pilih bacaan di bab <b>Latihan I‘rab Suara</b> atau tambahkan target melalui Ruang Admin.</p>';
        return;
      }
      window.addEventListener('keydown', onKeydown);
      renderActiveQuestion();
    } catch (error) {
      if (ticket !== generation) return;
      const msg = toolsElement.querySelector('#qt-message');
      if (msg) msg.textContent = error.message;
    }
  }

  function stop() {
    generation++;
    busy = false;
    answeredCurrent = false;
    window.removeEventListener('keydown', onKeydown);
    audio.stopSpeech();
  }

  return { start, stop };
}
