/**
 * Web Audio 합성 — 외부 wav 파일 의존 없이 즉석 생성.
 * 키오스크 환경 적합: 네트워크 의존 X, 로딩 시간 0, 정확한 타이밍 제어.
 *
 * 두 채널 독립 토글:
 *   - SFX (효과음): 핀치/캡쳐/스냅/완성/에러 — 단발성
 *   - BGM (배경음): 짧은 멜로디 루프 — 게임 시작 시 켜져 dispose까지 지속
 *
 * 브라우저 자동재생 정책상 첫 AudioContext 생성/resume은 사용자 제스처 이후여야 한다.
 * 매 호출 시 ctx.state === 'suspended'면 resume을 시도한다.
 */

// === SFX 사양 === (디자인 상수는 내부 const)
const TONE_PINCH = { freq: 1100, durMs: 50, type: 'square' as OscillatorType, gain: 0.16 };
const TONE_SNAP = {
  fromFreq: 440,
  toFreq: 880,
  durMs: 120,
  type: 'sine' as OscillatorType,
  gain: 0.22,
};
const TONE_ERROR = { freq: 180, durMs: 220, type: 'sawtooth' as OscillatorType, gain: 0.25 };
const NOISE_CAPTURE = { durMs: 90, gain: 0.18 };
const COMPLETE_NOTES: ReadonlyArray<{ freq: number; delayMs: number }> = [
  { freq: 523, delayMs: 0 },
  { freq: 659, delayMs: 100 },
  { freq: 784, delayMs: 200 },
];
const COMPLETE_NOTE = { durMs: 240, type: 'triangle' as OscillatorType, gain: 0.22 };
const ENVELOPE_FLOOR = 0.0001;

// === BGM 사양 ===
// A 마이너 펜타토닉 아르페지오 — 차분하고 게임 진행을 방해하지 않음.
// 각 16분음표 ≈ 167ms (BPM 90 기준의 8분).
const BGM_STEP_MS = 167;
const BGM_NOTE_GAIN = 0.06;
const BGM_NOTE_TYPE: OscillatorType = 'sine';
const BGM_PATTERN: ReadonlyArray<number> = [
  // 마디 1: A 마이너 아르페지오 상행
  220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 261.63,
  // 마디 2: F → G 변주
  174.61, 220.0, 261.63, 349.23, 392.0, 349.23, 261.63, 220.0,
];
// 멜로디 단조로움 방지를 위한 가벼운 베이스 (각 마디 첫 박)
const BGM_BASS_PATTERN: ReadonlyArray<number | null> = [
  110.0, null, null, null, null, null, null, null,
  87.31, null, null, null, null, null, null, null,
];
const BGM_BASS_GAIN = 0.05;
const BGM_BASS_DUR_MS = 700;
const BGM_NOTE_DUR_MS = 200;
const BGM_LOOKAHEAD_S = 0.25; // 미리 스케줄할 윈도우
const BGM_SCHEDULER_INTERVAL_MS = 80;

export class AudioBank {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private disposed = false;

  // BGM 상태
  private bgmActive = false;
  private bgmNextTime = 0;
  private bgmStep = 0;
  private bgmTimer: number | null = null;

  setSfxEnabled(on: boolean): void {
    this.sfxEnabled = on;
  }

  setMusicEnabled(on: boolean): void {
    this.musicEnabled = on;
    if (on) {
      if (this.bgmActive) return; // 이미 재생 중
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopMusic();
    void this.ctx?.close();
    this.ctx = null;
  }

  // ===== SFX 외부 API =====

  playPinch(): void {
    if (!this.sfxEnabled) return;
    this.tone(TONE_PINCH.freq, TONE_PINCH.durMs, TONE_PINCH.type, TONE_PINCH.gain);
  }

  playCapture(): void {
    if (!this.sfxEnabled) return;
    this.noise(NOISE_CAPTURE.durMs, NOISE_CAPTURE.gain);
  }

  playSnap(): void {
    if (!this.sfxEnabled) return;
    this.glide(
      TONE_SNAP.fromFreq,
      TONE_SNAP.toFreq,
      TONE_SNAP.durMs,
      TONE_SNAP.type,
      TONE_SNAP.gain,
    );
  }

  playComplete(): void {
    if (!this.sfxEnabled) return;
    for (let i = 0; i < COMPLETE_NOTES.length; i++) {
      const note = COMPLETE_NOTES[i] as { freq: number; delayMs: number };
      window.setTimeout(() => {
        this.tone(note.freq, COMPLETE_NOTE.durMs, COMPLETE_NOTE.type, COMPLETE_NOTE.gain);
      }, note.delayMs);
    }
  }

  playError(): void {
    if (!this.sfxEnabled) return;
    this.tone(TONE_ERROR.freq, TONE_ERROR.durMs, TONE_ERROR.type, TONE_ERROR.gain);
  }

  // ===== BGM 외부 API =====

  startMusic(): void {
    if (this.disposed || !this.musicEnabled || this.bgmActive) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    this.bgmActive = true;
    this.bgmNextTime = ctx.currentTime + 0.05;
    this.bgmStep = 0;
    this.scheduleBgmTick();
  }

  stopMusic(): void {
    this.bgmActive = false;
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  // ===== 내부: BGM 시퀀서 =====

  private scheduleBgmTick = (): void => {
    if (!this.bgmActive) return;
    const ctx = this.getCtx();
    if (!ctx) {
      this.bgmTimer = window.setTimeout(this.scheduleBgmTick, BGM_SCHEDULER_INTERVAL_MS);
      return;
    }
    while (this.bgmNextTime < ctx.currentTime + BGM_LOOKAHEAD_S) {
      const idx = this.bgmStep % BGM_PATTERN.length;
      const note = BGM_PATTERN[idx] as number;
      this.scheduleBgmNote(note, this.bgmNextTime, BGM_NOTE_DUR_MS, BGM_NOTE_GAIN, BGM_NOTE_TYPE);
      const bass = BGM_BASS_PATTERN[idx];
      if (bass !== null && bass !== undefined) {
        this.scheduleBgmNote(bass, this.bgmNextTime, BGM_BASS_DUR_MS, BGM_BASS_GAIN, 'triangle');
      }
      this.bgmNextTime += BGM_STEP_MS / 1000;
      this.bgmStep++;
    }
    this.bgmTimer = window.setTimeout(this.scheduleBgmTick, BGM_SCHEDULER_INTERVAL_MS);
  };

  private scheduleBgmNote(
    freq: number,
    startTime: number,
    durMs: number,
    gain: number,
    type: OscillatorType,
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t1 = startTime + durMs / 1000;
    g.gain.setValueAtTime(0, startTime);
    g.gain.linearRampToValueAtTime(gain, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, t1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(t1 + 0.02);
  }

  // ===== 내부 공통 =====

  private getCtx(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, durMs: number, type: OscillatorType, gain: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime;
    const t1 = t0 + durMs / 1000;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, t1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1);
  }

  private glide(
    fromFreq: number,
    toFreq: number,
    durMs: number,
    type: OscillatorType,
    gain: number,
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    const t0 = ctx.currentTime;
    const t1 = t0 + durMs / 1000;
    osc.frequency.setValueAtTime(fromFreq, t0);
    osc.frequency.linearRampToValueAtTime(toFreq, t1);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(ENVELOPE_FLOOR, t1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1);
  }

  private noise(durMs: number, gain: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const samples = Math.floor(ctx.sampleRate * (durMs / 1000));
    const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / samples);
    }
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buffer;
    g.gain.value = gain;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
  }
}
