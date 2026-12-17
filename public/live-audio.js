/**
 * Jembatan Audio WebAudio untuk Gemini Live API (16kHz PCM mic + 24kHz PCM playback).
 * - Mikrofon dibuka lebih dulu agar rute audio Android (MODE_IN_COMMUNICATION) stabil.
 * - Playback terhubung LANGSUNG `src -> playCtx.destination` (identik versi stabil),
 *   sedangkan AnalyserNode lip-sync disadap secara paralel agar tidak pernah membisukan speaker.
 */

export function b64encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(out);
}

export function b64decode(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

export function isArabicDominant(text) {
  const str = String(text || '');
  const ar = (str.match(/[\u0621-\u064A]/g) || []).length;
  const lat = (str.match(/[A-Za-z]/g) || []).length;
  return ar > 0 && ar >= lat;
}

export function formatTimer(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export class LiveAudioBridge {
  constructor({ onTalkingChange, onAiAnalyserReady } = {}) {
    this.onTalkingChange = onTalkingChange || (() => {});
    this.onAiAnalyserReady = onAiAnalyserReady || (() => {});
    this.micStream = null;
    this.micCtx = null;
    this.micSource = null;
    this.micProcessor = null;
    this.micSink = null;
    this.micAnalyser = null;

    this.playCtx = null;
    this.aiAnalyser = null;
    this.aiZeroGain = null;
    this.nextPlayTime = 0;
    this.activeSources = [];
    this.talking = false;
    this.idleDebounce = null;
    this.muted = false;
  }

  /**
   * Membuat/mengaktifkan AudioContext playback SETELAH getUserMedia agar tidak
   * dibisukan oleh perpindahan audio routing Android Chrome.
   */
  ensurePlayback() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.playCtx || this.playCtx.state === 'closed') {
      try {
        this.playCtx = new AC({ sampleRate: 24000 });
      } catch {
        this.playCtx = new AC();
      }
      this.aiAnalyser = this.playCtx.createAnalyser();
      this.aiAnalyser.fftSize = 256;
      this.aiAnalyser.smoothingTimeConstant = 0.52;
      // Cabang paralel senyap hanya untuk menjaga pull-graph AnalyserNode tetap aktif
      this.aiZeroGain = this.playCtx.createGain();
      this.aiZeroGain.gain.value = 0;
      this.aiAnalyser.connect(this.aiZeroGain);
      this.aiZeroGain.connect(this.playCtx.destination);
      this.nextPlayTime = 0;
      this.onAiAnalyserReady(this.aiAnalyser);
    }
    if (this.playCtx.state === 'suspended') {
      this.playCtx.resume().catch(() => {});
    }
    return this.aiAnalyser;
  }

  async startMic(onPcmChunk) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser tidak mendukung akses mikrofon.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    this.micStream = stream;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.micCtx = new AC();
    if (this.micCtx.state === 'suspended') {
      await this.micCtx.resume().catch(() => {});
    }
    this.micSource = this.micCtx.createMediaStreamSource(stream);

    this.micAnalyser = this.micCtx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this.micAnalyser.smoothingTimeConstant = 0.6;
    this.micSource.connect(this.micAnalyser);

    this.micProcessor = this.micCtx.createScriptProcessor(4096, 1, 1);
    const inRate = this.micCtx.sampleRate;
    const ratio = inRate / 16000;

    this.micProcessor.onaudioprocess = (ev) => {
      if (this.muted) return;
      const input = ev.inputBuffer.getChannelData(0);
      const outLen = Math.floor(input.length / ratio);
      if (outLen <= 0) return;
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const v = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      onPcmChunk(b64encode(new Uint8Array(pcm.buffer)));
    };

    // Sink 0-gain agar onaudioprocess selalu jalan tanpa feedback gema ke speaker
    this.micSink = this.micCtx.createGain();
    this.micSink.gain.value = 0;
    this.micSource.connect(this.micProcessor);
    this.micProcessor.connect(this.micSink);
    this.micSink.connect(this.micCtx.destination);
    return this.micAnalyser;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.micStream) {
      this.micStream.getAudioTracks().forEach((t) => {
        t.enabled = !this.muted;
      });
    }
  }

  playPcm24k(b64) {
    if (!b64) return;
    this.ensurePlayback();
    if (!this.playCtx) return;

    const bytes = b64decode(b64);
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    if (!pcm.length) return;

    const buf = this.playCtx.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;

    const src = this.playCtx.createBufferSource();
    src.buffer = buf;
    // Hubungkan LANGSUNG ke speaker (persis versi stabil) + side-tap paralel ke AnalyserNode maskot
    src.connect(this.playCtx.destination);
    if (this.aiAnalyser) {
      src.connect(this.aiAnalyser);
    }

    const now = this.playCtx.currentTime;
    if (this.nextPlayTime < now) this.nextPlayTime = now + 0.05;
    src.start(this.nextPlayTime);
    this.nextPlayTime += buf.duration;

    this.activeSources.push(src);
    clearTimeout(this.idleDebounce);
    if (!this.talking) {
      this.talking = true;
      this.onTalkingChange(true);
    }

    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
      if (this.activeSources.length === 0) {
        clearTimeout(this.idleDebounce);
        this.idleDebounce = setTimeout(() => {
          if (this.activeSources.length === 0 && this.talking) {
            this.talking = false;
            this.onTalkingChange(false);
          }
        }, 120);
      }
    };
  }

  stopPlayback() {
    clearTimeout(this.idleDebounce);
    for (const s of this.activeSources) {
      try {
        s.onended = null;
        s.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    this.nextPlayTime = 0;
    if (this.talking) {
      this.talking = false;
      this.onTalkingChange(false);
    }
  }

  closePlayback() {
    this.stopPlayback();
    try {
      this.aiAnalyser?.disconnect();
    } catch {}
    try {
      this.aiZeroGain?.disconnect();
    } catch {}
    if (this.playCtx && this.playCtx.state !== 'closed') {
      this.playCtx.close().catch(() => {});
    }
    this.playCtx = null;
    this.aiAnalyser = null;
    this.aiZeroGain = null;
  }

  stopMic() {
    try {
      this.micProcessor?.disconnect();
    } catch {}
    try {
      this.micSource?.disconnect();
    } catch {}
    try {
      this.micSink?.disconnect();
    } catch {}
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
    }
    if (this.micCtx && this.micCtx.state !== 'closed') {
      this.micCtx.close().catch(() => {});
    }
    this.micStream = null;
    this.micCtx = null;
    this.micSource = null;
    this.micProcessor = null;
    this.micSink = null;
    this.micAnalyser = null;
    this.muted = false;
  }

  stopAll() {
    this.closePlayback();
    this.stopMic();
  }
}
