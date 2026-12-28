import { getTotalDuration, type VideoProject } from "@/lib/video/types";

interface AudioEngineOptions {
  musicEnabled?: boolean;
  sfxEnabled?: boolean;
  volume?: number;
}

/**
 * Pure browser Web Audio API synthesizer for Video Engine 2.0.
 * Zero external audio files, zero copyright risk, 100% SSR-safe.
 */
export class VideoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private activeNodes: Set<AudioScheduledSourceNode | AudioNode> = new Set();
  private noiseBuffer: AudioBuffer | null = null;

  public musicEnabled: boolean;
  public sfxEnabled: boolean;
  public volume: number;

  constructor(options: AudioEngineOptions = {}) {
    this.musicEnabled = options.musicEnabled ?? true;
    this.sfxEnabled = options.sfxEnabled ?? true;
    this.volume = options.volume ?? 0.85;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.volume;

      const dest = ctx.createMediaStreamDestination();
      master.connect(dest);

      this.ctx = ctx;
      this.masterGain = master;
      this.destination = dest;
      return ctx;
    } catch {
      return null;
    }
  }

  public getAudioTrack(): MediaStreamTrack | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.destination) return null;
    const tracks = this.destination.stream.getAudioTracks();
    return tracks.length > 0 ? tracks[0] : null;
  }

  public setVolume(next: number): void {
    this.volume = Math.max(0, Math.min(1, next));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /**
   * Warm, ducked lo-fi ambient synth chord bed (copyright-free procedural synthesis).
   * Progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
   */
  public startAmbientBed(totalDurationSec: number): void {
    if (!this.musicEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const duration = Math.max(2, totalDurationSec);
    const t0 = ctx.currentTime + 0.04;

    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, t0);
    bedGain.gain.linearRampToValueAtTime(0.16, t0 + 1.0);
    bedGain.gain.setValueAtTime(0.16, Math.max(t0 + 1.1, t0 + duration - 1.4));
    bedGain.gain.linearRampToValueAtTime(0.0001, t0 + duration);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(860, t0);
    lowpass.Q.setValueAtTime(0.7, t0);

    bedGain.connect(lowpass);
    lowpass.connect(this.masterGain);
    this.activeNodes.add(bedGain);
    this.activeNodes.add(lowpass);

    // Subtle warm chords (Hz)
    const chords: number[][] = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
    ];

    const chordLen = 4.0;
    const numChords = Math.ceil(duration / chordLen);

    for (let i = 0; i < numChords; i++) {
      const start = t0 + i * chordLen;
      const stop = Math.min(t0 + duration, start + chordLen + 0.45);
      if (start >= t0 + duration) break;

      const chord = chords[i % chords.length];
      chord.forEach((freq, noteIdx) => {
        const osc = ctx.createOscillator();
        const noteGain = ctx.createGain();
        osc.type = noteIdx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, start);
        // Subtle chorus detune for warmth
        osc.detune.setValueAtTime((noteIdx - 1.5) * 4, start);

        const peak = noteIdx === 0 ? 0.28 : 0.14;
        const chordSpan = Math.max(0.05, stop - start);
        const attackEnd = start + Math.min(0.55, chordSpan * 0.35);
        const releaseStart = Math.max(attackEnd, stop - Math.min(0.65, chordSpan * 0.35));
        noteGain.gain.setValueAtTime(0.0001, start);
        noteGain.gain.linearRampToValueAtTime(peak, attackEnd);
        noteGain.gain.setValueAtTime(peak * 0.85, releaseStart);
        noteGain.gain.linearRampToValueAtTime(0.0001, stop);

        osc.connect(noteGain);
        noteGain.connect(bedGain);

        osc.start(start);
        osc.stop(stop + 0.02);
        this.activeNodes.add(osc);
        this.activeNodes.add(noteGain);
      });

      // Soft warm pulse on the beat root
      const pulseStart = start + chordLen * 0.5;
      if (pulseStart < t0 + duration - 0.2) {
        const pulseOsc = ctx.createOscillator();
        const pulseGain = ctx.createGain();
        pulseOsc.type = "sine";
        pulseOsc.frequency.setValueAtTime(chord[0] * 0.5, pulseStart);
        pulseGain.gain.setValueAtTime(0.0001, pulseStart);
        pulseGain.gain.linearRampToValueAtTime(0.18, pulseStart + 0.04);
        pulseGain.gain.exponentialRampToValueAtTime(0.0001, pulseStart + 0.55);

        pulseOsc.connect(pulseGain);
        pulseGain.connect(bedGain);
        pulseOsc.start(pulseStart);
        pulseOsc.stop(pulseStart + 0.6);
        this.activeNodes.add(pulseOsc);
        this.activeNodes.add(pulseGain);
      }
    }
  }

  /**
   * Crisp bandpass-filtered noise sweep + soft sub-thump on every scene cut.
   */
  public playCutWhoosh(atTimeSec?: number): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const t = atTimeSec !== undefined ? ctx.currentTime + Math.max(0.02, atTimeSec) : ctx.currentTime + 0.01;

    // 1. Filtered noise whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(1.8, t);
    filter.frequency.setValueAtTime(280, t);
    filter.frequency.exponentialRampToValueAtTime(1950, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.34);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.linearRampToValueAtTime(0.24, t + 0.06);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    noise.start(t);
    noise.stop(t + 0.38);
    this.activeNodes.add(noise);
    this.activeNodes.add(filter);
    this.activeNodes.add(noiseGain);

    // 2. Soft sub-hit thump
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(125, t);
    sub.frequency.exponentialRampToValueAtTime(44, t + 0.19);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.28, t + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    sub.connect(subGain);
    subGain.connect(this.masterGain);

    sub.start(t);
    sub.stop(t + 0.26);
    this.activeNodes.add(sub);
    this.activeNodes.add(subGain);
  }

  /**
   * Subtle crisp pop/click for chip reveals.
   */
  public playChipPop(atTimeSec?: number): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const t = atTimeSec !== undefined ? ctx.currentTime + Math.max(0.02, atTimeSec) : ctx.currentTime + 0.01;

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.065);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(t);
    osc.stop(t + 0.09);
    this.activeNodes.add(osc);
    this.activeNodes.add(gain);
  }

  /**
   * Schedules ambient music bed + scene-cut whoosh/hits + subtle chip pops across the full timeline.
   */
  public scheduleProjectAudio(project: VideoProject): void {
    this.musicEnabled = project.musicEnabled ?? true;
    this.sfxEnabled = project.sfxEnabled ?? true;

    const totalDuration = Math.max(1, getTotalDuration(project));
    if (this.musicEnabled) {
      this.startAmbientBed(totalDuration);
    }

    if (this.sfxEnabled) {
      let acc = 0;
      project.scenes.forEach((scene, idx) => {
        if (idx > 0) {
          this.playCutWhoosh(acc);
        }
        const chipCount = Math.min(3, (scene.chips || []).filter(Boolean).length);
        for (let c = 0; c < chipCount; c++) {
          this.playChipPop(acc + 0.35 + c * 0.16);
        }
        acc += Math.max(1, scene.durationSeconds);
      });
    }
  }

  public stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        if ("stop" in node && typeof node.stop === "function") {
          node.stop();
        }
      } catch {
        // node may already have stopped
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeNodes.clear();
  }

  public dispose(): void {
    this.stopAll();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
    this.destination = null;
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => undefined);
      } catch {
        // ignore
      }
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}

/**
 * Live Web Speech API preview helper.
 * Prefers en-IN (Indian English) voice when available, falls back gracefully.
 */
export function speakScenePreview(text: string, enabled: boolean): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    if (!enabled) return;

    const cleaned = text.trim();
    if (!cleaned) return;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const indianVoice =
      voices.find((v) => v.lang.toLowerCase() === "en-in") ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));

    if (indianVoice) {
      utterance.voice = indianVoice;
      utterance.lang = indianVoice.lang;
    } else {
      utterance.lang = "en-IN";
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Graceful no-op when browser blocks speech synthesis
  }
}

export function stopSpeechPreview(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
