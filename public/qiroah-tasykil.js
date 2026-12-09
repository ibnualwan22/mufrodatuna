import { esc, mascot, setPose, audio, icon, animate } from './learn-shared.js';
import { hideVowels, splitSentenceQuestions } from './qiroah-reading-text.mjs';

const HARAKAT = [
  { key: 'a', mark: '\u064E', sample: '\u0640\u064E', name: 'Fathah', irob: 'Nashab', shortcut: '1' },
  { key: 'i', mark: '\u0650', sample: '\u0640\u0650', name: 'Kasrah', irob: 'Jar', shortcut: '2' },
  { key: 'u', mark: '\u064F', sample: '\u0640\u064F', name: 'Dhammah', irob: 'Rafa\u2018', shortcut: '3' },
  { key: '0', mark: '\u0652', sample: '\u0640\u0652', name: 'Sukun', irob: 'Jazm / Mati', shortcut: '4' },
  { key: 'an', mark: '\u064B', sample: '\u0640\u064B', name: 'Fathatain', irob: 'Tanwin', shortcut: '5' },
  { key: 'in', mark: '\u064D', sample: '\u0640\u064D', name: 'Kasratain', irob: 'Tanwin', shortcut: '6' },
  { key: 'un', mark: '\u064C', sample: '\u0640\u064C', name: 'Dhammatain', irob: 'Tanwin', shortcut: '7' },
];
const BY_KEY = Object.fromEntries(HARAKAT.map(h => [h.key, h]));

export function createTasykilArena({ textElement, toolsElement, progressElement, helpElement, call }) {
  let replayItems = [];
  let questions = [];
  let qIndex = 0;
  let targetIndex = 0;
  let results = [];
  let currentQResults = [];
  let score = 0;
  let streak = 0;
  let bestStreak = 0;
  let busy = false;
  let stepState = 'asking'; // 'asking' | 'word_done' | 'sentence_done' | 'summary'
  let generation = 0;

  const activeQuestion = () => questions[qIndex] || null;
  const activeTarget = () => activeQuestion()?.targets?.[targetIndex] || null;

  function drawSentence(revealAll = false) {
    const q = activeQuestion();
    if (!q) return;
    if (revealAll) {
      textElement.textContent = q.sentenceText;
      textElement.classList.add('qr-with-help');
      return;
    }
    textElement.classList.remove('qr-with-help');
    const doneMap = new Map(currentQResults.map(r => [r.id, r]));
    let cursor = 0;
    let html = '';
    for (const target of q.targets) {
      html += esc(hideVowels(q.sentenceText.slice(cursor, target.relStart)));
      const res = doneMap.get(target.id);
      const selected = stepState === 'asking' && activeTarget()?.id === target.id;
      const wordDisplay = res ? res.word : hideVowels(q.sentenceText.slice(target.relStart, target.relEnd));
      html += `<span class="qr-word ${selected ? 'is-active' : ''} ${res ? 'is-done' : ''} ${res && !res.correct ? 'has-error' : ''}" ${selected ? 'aria-current="step"' : ''}>${esc(wordDisplay)}</span>`;
      cursor = target.relEnd;
    }
    html += esc(hideVowels(q.sentenceText.slice(cursor)));
    textElement.innerHTML = html;
  }

  function drawProgress() {
    if (!questions.length) {
      progressElement.textContent = '';
      return;
    }
    const q = activeQuestion();
    const totalQ = questions.length;
    if (stepState === 'summary') {
      progressElement.textContent = `Selesai · ${totalQ} kalimat · ${score} poin · beruntun terbaik ${bestStreak}`;
    } else {
      const wordsTotal = q?.targets?.length || 0;
      const wordPos = Math.min(targetIndex + 1, wordsTotal);
      progressElement.textContent = `Pertanyaan ${qIndex + 1} dari ${totalQ} · Kata ${wordPos}/${wordsTotal} · ${score} poin · beruntun ${streak}`;
    }
    const totalWords = questions.reduce((acc, item) => acc + item.targets.length, 0);
    const bar = toolsElement.querySelector('#qt-progress-bar');
    if (bar) bar.style.transform = `scaleX(${totalWords ? results.length / totalWords : 0})`;
  }

  function playWord(word, slow = false) {
    if (!word) return;
    audio.speak(word, slow).catch(() => {});
  }

  function showSummary() {
    stepState = 'summary';
    drawProgress();
    audio.effect('complete');
    const correctCount = results.filter(r => r.correct).length;
    const totalWords = results.length;
    textElement.textContent = questions.map(q => q.sentenceText).join(' ');
    textElement.classList.add('qr-with-help');

    const activeWrap = toolsElement.querySelector('#qt-active');
    if (activeWrap) activeWrap.hidden = true;
    const summaryEl = toolsElement.querySelector('#qt-summary');
    summaryEl.hidden = false;
    summaryEl.innerHTML = `
      <div class="qt-summary-head">
        <div>
          <span class="overline muted">HASIL KUIS TASYKIL I‘ROB</span>
          <h3>${correctCount} dari ${totalWords} kata tepat (${questions.length} kalimat) · ${score} poin</h3>
          <p class="muted">Semua kalimat di atas kini tampil lengkap dengan harakatnya. Simak pelafalan atau ulangi latihan.</p>
        </div>
        <button type="button" class="button subtle qt-audio-btn" id="qt-play-full">${icon('volume')} Dengarkan semua kalimat</button>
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
            <p>Kalimat ${r.questionNum} · Pilihanmu: ${BY_KEY[r.choice]?.name || '—'} · Acuan: ${BY_KEY[r.expected]?.name || '—'} (${BY_KEY[r.expected]?.irob || ''})</p>
            ${r.note ? `<small>${esc(r.note)}</small>` : ''}
          </article>
        `).join('')}
      </div>
      <div class="qt-summary-actions">
        <button type="button" class="button primary" id="qt-again">${icon('refresh')} Ulangi kuis</button>
      </div>
    `;
    summaryEl.querySelector('#qt-play-full').onclick = () => playWord(questions.map(q => q.sentenceText).join(' '), false);
    summaryEl.querySelectorAll('[data-speak]').forEach(btn => {
      btn.onclick = () => playWord(btn.dataset.speak, false);
    });
    summaryEl.querySelector('#qt-again').onclick = () => startBatch(replayItems);
    setPose(toolsElement.querySelector('#qt-mascot'), 'correct', true);
  }

  function renderQuestionStep() {
    const q = activeQuestion();
    const target = activeTarget();
    if (!q || !target) {
      showSummary();
      return;
    }
    stepState = 'asking';
    drawSentence(false);
    drawProgress();

    const sub = toolsElement.querySelector('#qt-q-subtitle');
    if (sub) {
      sub.textContent = `PERTANYAAN ${qIndex + 1} DARI ${questions.length} · ${q.judul}`;
    }
    const wordEl = toolsElement.querySelector('#qt-current-word');
    if (wordEl) wordEl.textContent = hideVowels(q.sentenceText.slice(target.relStart, target.relEnd));

    const optsEl = toolsElement.querySelector('#qt-options');
    optsEl.hidden = false;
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
    if (msg) msg.textContent = `Tentukan harakat akhir kata ke-${targetIndex + 1} dari ${q.targets.length} dalam kalimat ini.`;
    animate(optsEl, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180 });
  }

  async function choose(choice, buttonEl) {
    const q = activeQuestion();
    const target = activeTarget();
    if (!q || !target || busy || stepState !== 'asking') return;
    busy = true;
    const ticket = generation;
    toolsElement.querySelectorAll('.qt-harakat-btn').forEach(b => { b.disabled = true; });
    try {
      const response = await call('qiroah:tasykilCheck', { id: q.textId, targetId: target.id, choice });
      if (ticket !== generation) return;
      const res = { ...response.result, questionNum: qIndex + 1 };
      results.push(res);
      currentQResults.push(res);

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

      const isLastWordInSentence = targetIndex + 1 >= q.targets.length;
      stepState = isLastWordInSentence ? 'sentence_done' : 'word_done';
      drawSentence(isLastWordInSentence);
      drawProgress();
      playWord(isLastWordInSentence ? q.sentenceText : res.word, false);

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
            <button type="button" class="button subtle qt-audio-btn" id="qt-replay">${icon('volume')} ${isLastWordInSentence ? 'Dengarkan kalimat' : 'Dengarkan kata'}</button>
            <button type="button" class="button subtle qt-audio-btn" id="qt-replay-slow">Lambat</button>
          </div>
        </div>
      `;
      fb.querySelector('#qt-replay').onclick = () => playWord(isLastWordInSentence ? q.sentenceText : res.word, false);
      fb.querySelector('#qt-replay-slow').onclick = () => playWord(isLastWordInSentence ? q.sentenceText : res.word, true);

      const msg = toolsElement.querySelector('#qt-message');
      if (msg) {
        msg.textContent = isLastWordInSentence
          ? `Kalimat ke-${qIndex + 1} selesai! Simak harakat lengkapnya di atas lalu lanjut.`
          : (res.correct ? 'أَحْسَنْتَ! Lanjut ke kata berikutnya di kalimat ini.' : 'Simak koreksi i‘robnya sebelum lanjut.');
      }

      const nextBtn = toolsElement.querySelector('#qt-next');
      nextBtn.hidden = false;
      if (!isLastWordInSentence) {
        nextBtn.textContent = 'Kata berikutnya →';
      } else if (qIndex + 1 < questions.length) {
        nextBtn.textContent = `Pertanyaan berikutnya (${qIndex + 2}/${questions.length}) →`;
      } else {
        nextBtn.textContent = 'Lihat hasil akhir →';
      }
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
    if (busy || !['word_done', 'sentence_done'].includes(stepState)) return;
    audio.effect('tap');
    const q = activeQuestion();
    if (!q) return;
    if (stepState === 'word_done') {
      targetIndex++;
      renderQuestionStep();
    } else {
      qIndex++;
      targetIndex = 0;
      currentQResults = [];
      renderQuestionStep();
    }
  }

  function onKeydown(event) {
    if (!questions.length || stepState === 'summary') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (stepState === 'asking') {
      const hit = HARAKAT.find(h => h.shortcut === event.key);
      if (hit) {
        event.preventDefault();
        choose(hit.key, toolsElement.querySelector(`[data-choice="${hit.key}"]`));
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      advance();
    }
  }

  function renderShell() {
    toolsElement.innerHTML = `
      <div class="qr-shell qt-shell">
        <div class="qr-top">
          <div id="qt-mascot" class="qr-mascot">${mascot('encourage')}</div>
          <div>
            <span class="overline muted" id="qt-q-subtitle">TASYKIL I‘ROB · PER KALIMAT</span>
            <h3>Lengkapi harakat akhir kalimat</h3>
            <p>Semua kata berharakat dalam kalimat menjadi soal. Ketuk harakat akhir kata yang disorot untuk memunculkan suara &amp; penjelasan.</p>
          </div>
        </div>
        <div class="qr-progress-track" aria-hidden="true"><i id="qt-progress-bar"></i></div>
        <div id="qt-active">
          <div class="qr-current">
            <span>KATA SASARAN</span>
            <strong id="qt-current-word" lang="ar" dir="rtl">—</strong>
          </div>
          <p id="qt-message" role="status" aria-live="polite">Menyiapkan pertanyaan…</p>
          <div id="qt-options" class="qt-options"></div>
          <div id="qt-feedback" class="qt-feedback" hidden></div>
          <div class="qt-next-row">
            <button type="button" class="button primary" id="qt-next" hidden>Lanjut →</button>
          </div>
        </div>
        <div id="qt-summary" hidden></div>
      </div>
    `;
    toolsElement.querySelector('#qt-next').onclick = advance;
  }

  async function startBatch(items) {
    stop();
    replayItems = [...items];
    questions = [];
    qIndex = 0;
    targetIndex = 0;
    results = [];
    currentQResults = [];
    score = 0;
    streak = 0;
    bestStreak = 0;
    stepState = 'asking';
    renderShell();
    progressElement.textContent = '';
    helpElement.textContent = 'Setiap kalimat ditampilkan tanpa harakat sebagai satu pertanyaan. Tentukan harakat akhir tiap kata.';

    const ticket = generation;
    try {
      const loaded = await Promise.all(items.map(item => call('qiroah:tasykilGet', { id: item.id })));
      if (ticket !== generation) return;
      for (const res of loaded) {
        if (res?.tasykil?.ready) {
          questions.push(...splitSentenceQuestions(res.tasykil));
        }
      }
      if (!questions.length) {
        toolsElement.querySelector('#qt-active').hidden = true;
        toolsElement.querySelector('#qt-summary').hidden = false;
        toolsElement.querySelector('#qt-summary').innerHTML = '<p class="muted">Bacaan ini belum memiliki kata berharakat akhir untuk dilatih.</p>';
        return;
      }
      window.addEventListener('keydown', onKeydown);
      renderQuestionStep();
    } catch (error) {
      if (ticket !== generation) return;
      const msg = toolsElement.querySelector('#qt-message');
      if (msg) msg.textContent = error.message;
    }
  }

  async function start(text) {
    return startBatch([text]);
  }

  function stop() {
    generation++;
    busy = false;
    stepState = 'summary';
    window.removeEventListener('keydown', onKeydown);
    audio.stopSpeech();
  }

  return { start, startBatch, stop };
}
