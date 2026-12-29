export type AudioCategory = 'Christmas' | 'Travel' | 'Upbeat' | 'Chill' | 'Cinematic';

export interface BuiltInAudioTrack {
  id: string;
  title: string;
  category: AudioCategory;
  durationSec: number;
  pro: boolean;
  bpm: number;
  notesHz: number[];
  license: string;
}

/**
 * Original procedural WebAudio tracks generated cleanly in-browser (CC0 / original synthesis).
 * Zero external copyrighted audio or reference catalog fetching.
 */
export const BUILTIN_AUDIO_TRACKS: BuiltInAudioTrack[] = [
  { id: 'synth-winter-chimes', title: 'Snowfall Chimes', category: 'Christmas', durationSec: 24, pro: false, bpm: 84, notesHz: [523.25, 659.25, 783.99, 1046.5], license: 'Original WebAudio Synthesis (CC0)' },
  { id: 'synth-horizon-glide', title: 'Horizon Glide', category: 'Travel', durationSec: 30, pro: false, bpm: 100, notesHz: [261.63, 329.63, 392.0, 493.88], license: 'Original WebAudio Synthesis (CC0)' },
  { id: 'synth-sunlit-pulse', title: 'Sunlit Pulse', category: 'Upbeat', durationSec: 28, pro: false, bpm: 118, notesHz: [293.66, 369.99, 440.0, 587.33], license: 'Original WebAudio Synthesis (CC0)' },
  { id: 'synth-drift-pad', title: 'Harbor Drift', category: 'Chill', durationSec: 32, pro: false, bpm: 74, notesHz: [220.0, 261.63, 329.63, 392.0], license: 'Original WebAudio Synthesis (CC0)' },
  { id: 'synth-summit-theme', title: 'Summit Horizon', category: 'Cinematic', durationSec: 34, pro: true, bpm: 80, notesHz: [196.0, 246.94, 293.66, 392.0], license: 'Original WebAudio Synthesis (CC0)' },
  { id: 'synth-nordic-bells', title: 'Nordic Starlight', category: 'Christmas', durationSec: 26, pro: true, bpm: 88, notesHz: [587.33, 739.99, 880.0, 1174.66], license: 'Original WebAudio Synthesis (CC0)' },
];

export async function renderTrackToAudioBuffer(
  trackId: string,
  durationSec: number,
  uploadedBlob?: Blob | null,
): Promise<AudioBuffer | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;

  if (uploadedBlob) {
    const tmpCtx = new AudioContext();
    try {
      const arr = await uploadedBlob.arrayBuffer();
      return await tmpCtx.decodeAudioData(arr);
    } finally {
      await tmpCtx.close().catch(() => undefined);
    }
  }

  const meta = BUILTIN_AUDIO_TRACKS.find((t) => t.id === trackId);
  if (!meta) return null;

  const sampleRate = 48000;
  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, totalSamples, sampleRate);
  const stepSec = 60 / meta.bpm;
  const steps = Math.ceil(durationSec / stepSec);

  for (let i = 0; i < steps; i++) {
    const start = i * stepSec;
    const freq = meta.notesHz[i % meta.notesHz.length]!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = meta.category === 'Chill' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, Math.min(durationSec, start + stepSec * 0.92));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(Math.min(durationSec, start + stepSec));
  }

  return ctx.startRendering();
}
