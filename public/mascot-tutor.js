import { reduced } from './learn-shared.js';

const FRAMES = ['closed', 'blink', 'half', 'open', 'happy'];

/**
 * Animator Kepala Maskot Mufrodatuna 5-Frame Audio-Reactive (60fps GPU-only).
 * - closed / blink: diam atau menyimak santri (dengan kedip mata otomatis)
 * - half / open: digerakkan real-time oleh AnalyserNode output suara Gemini Live
 * - happy: apresiasi singkat saat santri benar
 */
export class MascotTutor {
  constructor(rootEl, { assetBase = 'assets/tutor-head' } = {}) {
    this.root = rootEl;
    this.assetBase = assetBase.replace(/\/$/, '');
    this.state = 'idle'; // idle | connecting | listening | talking | thinking | happy
    this.activeFrame = 'closed';
    this.aiAnalyser = null;
    this.micAnalyser = null;
    this.aiData = null;
    this.micData = null;
    this.smoothAi = 0;
    this.smoothMic = 0;
    this.rafId = 0;
    this.blinkTimer = null;
    this.happyTimer = null;
    this.isBlinking = false;
    this.micMeterEl = null;

    this._render();
    this._scheduleBlink();
  }

  _render() {
    this.root.className = 'tutor-stage state-idle';
    this.root.innerHTML = `
      <div class="tutor-rings" aria-hidden="true">
        <span class="tutor-ring outer"></span>
        <span class="tutor-ring inner"></span>
        <span class="tutor-orbit"></span>
      </div>
      <div class="tutor-head-wrap">
        ${FRAMES.map(
          (f) =>
            `<img class="tutor-frame${f === 'closed' ? ' is-on' : ''}" data-frame="${f}" src="${this.assetBase}/${f}.webp" alt="" decoding="async" draggable="false">`,
        ).join('')}
      </div>
      <span class="tutor-state-pill" id="tutor-state-pill">Siap menemani</span>
    `;
    this.headWrap = this.root.querySelector('.tutor-head-wrap');
    this.outerRing = this.root.querySelector('.tutor-ring.outer');
    this.innerRing = this.root.querySelector('.tutor-ring.inner');
    this.pill = this.root.querySelector('#tutor-state-pill');
    this.frames = Object.fromEntries(
      FRAMES.map((f) => [f, this.root.querySelector(`[data-frame="${f}"]`)]),
    );
  }

  bindMicMeter(el) {
    this.micMeterEl = el;
  }

  _showFrame(name) {
    if (this.activeFrame === name || !this.frames[name]) return;
    this.frames[this.activeFrame]?.classList.remove('is-on');
    this.frames[name].classList.add('is-on');
    this.activeFrame = name;
  }

  _scheduleBlink() {
    clearTimeout(this.blinkTimer);
    const delay = 2800 + Math.random() * 2600;
    this.blinkTimer = setTimeout(() => {
      if (['idle', 'listening', 'thinking'].includes(this.state) && !reduced()) {
        this.isBlinking = true;
        this._showFrame('blink');
        setTimeout(() => {
          this.isBlinking = false;
          if (['idle', 'listening', 'thinking'].includes(this.state)) {
            this._showFrame('closed');
          }
          this._scheduleBlink();
        }, 135);
      } else {
        this._scheduleBlink();
      }
    }, delay);
  }

  setState(nextState, label) {
    if (this.happyTimer && nextState !== 'happy') {
      // Biarkan happy selesai jika hanya transisi listening normal
      if (nextState === 'idle') {
        clearTimeout(this.happyTimer);
        this.happyTimer = null;
      } else {
        this.pendingState = nextState;
        return;
      }
    }
    this.state = nextState;
    this.root.className = `tutor-stage state-${nextState}`;

    const defaultLabels = {
      idle: 'Siap menemani',
      connecting: 'Menghubungkan…',
      listening: 'Giliranmu bicara',
      talking: 'Tutor berbicara',
      thinking: 'Coba ulangi pelan',
      happy: 'Bagus sekali!',
    };
    if (this.pill) this.pill.textContent = label || defaultLabels[nextState] || '';

    if (nextState === 'happy') {
      this._showFrame('happy');
    } else if (nextState !== 'talking') {
      this._showFrame(this.isBlinking ? 'blink' : 'closed');
      if (this.headWrap) this.headWrap.style.transform = '';
    }

    if (nextState === 'talking' || nextState === 'listening') {
      this._startLoop();
    } else if (nextState === 'idle') {
      this._stopLoop();
    }
  }

  flashHappy(ms = 1900, label = 'Tepat sekali!') {
    clearTimeout(this.happyTimer);
    this.pendingState = this.state === 'happy' ? 'listening' : this.state;
    this.state = 'happy';
    this.root.className = 'tutor-stage state-happy';
    if (this.pill) this.pill.textContent = label;
    this._showFrame('happy');
    this.happyTimer = setTimeout(() => {
      this.happyTimer = null;
      const resume = this.pendingState || 'listening';
      this.pendingState = null;
      this.setState(resume);
    }, ms);
  }

  attachAiAnalyser(analyser) {
    this.aiAnalyser = analyser;
    this.aiData = analyser ? new Uint8Array(analyser.fftSize) : null;
    if (analyser) this._startLoop();
  }

  attachMicAnalyser(analyser) {
    this.micAnalyser = analyser;
    this.micData = analyser ? new Uint8Array(analyser.fftSize) : null;
    if (analyser) this._startLoop();
  }

  _readRms(analyser, buf) {
    if (!analyser || !buf) return 0;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / buf.length);
  }

  _startLoop() {
    if (this.rafId) return;
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      const isReduced = reduced();

      // 1. AI audio lip-sync
      const rawAi = this._readRms(this.aiAnalyser, this.aiData);
      this.smoothAi = this.smoothAi * 0.55 + rawAi * 0.45;

      // 2. Mic volume reactivity
      const rawMic = this._readRms(this.micAnalyser, this.micData);
      this.smoothMic = this.smoothMic * 0.65 + rawMic * 0.35;

      if (this.micMeterEl) {
        const pct = Math.min(1, this.smoothMic * 5.2);
        this.micMeterEl.style.transform = `scaleX(${Math.max(0.06, pct).toFixed(3)})`;
      }

      if (this.state === 'talking' && !this.happyTimer) {
        const level = this.smoothAi;
        if (level < 0.018) {
          this._showFrame('closed');
        } else if (level < 0.068) {
          this._showFrame('half');
        } else {
          this._showFrame('open');
        }

        if (!isReduced && this.headWrap) {
          const lift = Math.min(8, level * 52);
          const scale = 1 + Math.min(0.055, level * 0.34);
          const tilt = Math.sin(now * 0.0055) * Math.min(2.8, level * 22);
          this.headWrap.style.transform = `translate3d(0,${(-lift).toFixed(2)}px,0) scale(${scale.toFixed(4)}) rotate(${tilt.toFixed(2)}deg)`;
        }
        if (!isReduced && this.outerRing && this.innerRing) {
          const s1 = 1 + Math.min(0.22, level * 1.45);
          const s2 = 1 + Math.min(0.14, level * 0.95);
          this.outerRing.style.transform = `scale(${s1.toFixed(3)})`;
          this.outerRing.style.opacity = String(Math.min(0.75, 0.18 + level * 3.5).toFixed(2));
          this.innerRing.style.transform = `scale(${s2.toFixed(3)})`;
          this.innerRing.style.opacity = String(Math.min(0.9, 0.25 + level * 4.2).toFixed(2));
        }
      } else if (this.state === 'listening' && !this.happyTimer) {
        if (!this.isBlinking) this._showFrame('closed');
        const m = this.smoothMic;
        if (!isReduced && this.outerRing && this.innerRing) {
          const s1 = 1 + Math.min(0.24, m * 1.9);
          const s2 = 1 + Math.min(0.14, m * 1.2);
          this.outerRing.style.transform = `scale(${s1.toFixed(3)})`;
          this.outerRing.style.opacity = String(Math.min(0.72, 0.14 + m * 4.2).toFixed(2));
          this.innerRing.style.transform = `scale(${s2.toFixed(3)})`;
          this.innerRing.style.opacity = String(Math.min(0.85, 0.22 + m * 4.8).toFixed(2));
        }
        if (!isReduced && this.headWrap) {
          const lean = Math.min(2.2, m * 14);
          this.headWrap.style.transform = `translate3d(0,0,0) rotate(${lean.toFixed(2)}deg)`;
        }
      } else if (this.outerRing && this.innerRing) {
        this.outerRing.style.transform = '';
        this.outerRing.style.opacity = '';
        this.innerRing.style.transform = '';
        this.innerRing.style.opacity = '';
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.smoothAi = 0;
    this.smoothMic = 0;
    if (this.headWrap) this.headWrap.style.transform = '';
    if (this.outerRing) {
      this.outerRing.style.transform = '';
      this.outerRing.style.opacity = '';
    }
    if (this.innerRing) {
      this.innerRing.style.transform = '';
      this.innerRing.style.opacity = '';
    }
    if (this.micMeterEl) this.micMeterEl.style.transform = 'scaleX(0.06)';
  }

  reset() {
    clearTimeout(this.happyTimer);
    this.happyTimer = null;
    this.pendingState = null;
    this.aiAnalyser = null;
    this.micAnalyser = null;
    this._stopLoop();
    this.setState('idle');
  }

  destroy() {
    clearTimeout(this.blinkTimer);
    this.reset();
  }
}
