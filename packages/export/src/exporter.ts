import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny';
import type { Project, Point, Settings } from '@travel-studio/project';
import {
  checkExportEntitlement,
  DEFAULT_ENTITLEMENTS,
  EntitlementConfig,
} from '@travel-studio/project';
import { compileProject } from '@travel-studio/timeline';
import { DecodedMediaMap, renderProjectFrame } from '@travel-studio/render';

export type ExportResolution = '720p' | '1080p' | '1440p' | '2160p';
export type ExportFps = 30 | 50 | 60;

export type ExportStage =
  | 'validating'
  | 'probing'
  | 'preparing'
  | 'rendering'
  | 'finalizing'
  | 'done'
  | 'cancelled'
  | 'error';

export interface ExportProgress {
  stage: ExportStage;
  completedFrames: number;
  totalFrames: number;
  percent: number;
  message: string;
}

export interface ExportRequest {
  project: Project;
  resolution: ExportResolution;
  fps: ExportFps;
  entitlements?: EntitlementConfig;
  mediaSources?: DecodedMediaMap;
  audioBuffer?: AudioBuffer | null;
  reducedMotion?: boolean;
  prepareBasemap?: (
    timeMs: number,
    width: number,
    height: number,
  ) => Promise<CanvasImageSource | undefined>;
  getProjectGround?: () => ((p: Point) => { x: number; y: number } | null) | undefined;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface ExportResult {
  blob: Blob;
  byteLength: number;
  width: number;
  height: number;
  fps: ExportFps;
  durationSec: number;
  frameCount: number;
  codec: string;
  hasAudio: boolean;
  projectRevision: number;
}

const SHORT_EDGE_MAP: Record<ExportResolution, number> = {
  '720p': 720,
  '1080p': 1080,
  '1440p': 1440,
  '2160p': 2160,
};

const LONG_EDGE_MAP: Record<ExportResolution, number> = {
  '720p': 1280,
  '1080p': 1920,
  '1440p': 2560,
  '2160p': 3840,
};

export function getExportDimensions(
  ratio: Settings['ratio'],
  resolution: ExportResolution,
): { width: number; height: number } {
  const shortEdge = SHORT_EDGE_MAP[resolution];
  const longEdge = LONG_EDGE_MAP[resolution];
  if (ratio === '9:16') return { width: shortEdge, height: longEdge };
  if (ratio === '1:1') return { width: shortEdge, height: shortEdge };
  return { width: longEdge, height: shortEdge };
}

export interface CodecCapabilityReport {
  webCodecsAvailable: boolean;
  avcSupported: boolean;
  aacSupported: boolean;
  reason?: string;
}

export async function probeExportCapabilities(
  width: number,
  height: number,
  fps: ExportFps,
  needsAudio: boolean,
): Promise<CodecCapabilityReport> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      webCodecsAvailable: false,
      avcSupported: false,
      aacSupported: false,
      reason: 'WebCodecs VideoEncoder is not available in this browser.',
    };
  }

  let avcSupported = false;
  try {
    avcSupported = await canEncodeVideo('avc', {
      width,
      height,
      bitrate: QUALITY_HIGH,
    });
  } catch {
    avcSupported = false;
  }

  let aacSupported = false;
  if (needsAudio) {
    try {
      aacSupported = await canEncodeAudio('aac', {
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
    } catch {
      aacSupported = false;
    }
  }

  if (!avcSupported) {
    return {
      webCodecsAvailable: true,
      avcSupported: false,
      aacSupported,
      reason: `H.264/AVC MP4 encoding at ${width}x${height} @ ${fps}fps is unsupported in this browser.`,
    };
  }

  return {
    webCodecsAvailable: true,
    avcSupported,
    aacSupported,
  };
}

function projectUsesProFeatures(project: Project): boolean {
  const hasClips =
    project.intro.some((m) => m.kind === 'video') ||
    project.outro.some((m) => m.kind === 'video') ||
    project.stops.some((s) => s.media.some((m) => m.kind === 'video'));
  return hasClips || Boolean(project.settings.audioId);
}

/**
 * Mixes user-authorized audio at 48 kHz stereo with end fade-out for MP4 muxing.
 */
export async function mixAudioTo48kHz(
  source: AudioBuffer,
  durationSec: number,
  gain = 0.85,
): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const frameCount = Math.max(1, Math.ceil(durationSec * sampleRate));
  const ctx = new OfflineAudioContext(2, frameCount, sampleRate);
  const srcNode = ctx.createBufferSource();
  srcNode.buffer = source;
  srcNode.loop = source.duration < durationSec;

  const gainNode = ctx.createGain();
  const fadeStart = Math.max(0, durationSec - 1.2);
  gainNode.gain.setValueAtTime(gain, 0);
  gainNode.gain.setValueAtTime(gain, fadeStart);
  gainNode.gain.linearRampToValueAtTime(0.0001, durationSec);

  srcNode.connect(gainNode);
  gainNode.connect(ctx.destination);
  srcNode.start(0);
  return ctx.startRendering();
}

export async function exportProjectToMp4(
  req: ExportRequest,
): Promise<ExportResult> {
  const { project, resolution, fps, signal, onProgress } = req;
  const emit = (
    stage: ExportStage,
    completedFrames: number,
    totalFrames: number,
    message: string,
  ) => {
    const percent =
      totalFrames > 0
        ? Math.min(100, Math.round((completedFrames / totalFrames) * 100))
        : 0;
    onProgress?.({ stage, completedFrames, totalFrames, percent, message });
  };

  const checkAbort = () => {
    if (signal?.aborted) {
      throw new DOMException('Export cancelled by user.', 'AbortError');
    }
  };

  emit('validating', 0, 0, 'Validating itinerary and export entitlements...');
  checkAbort();

  if (project.stops.length < 2) {
    throw new Error('Add at least two stops before exporting a video.');
  }

  const entitlements = req.entitlements ?? DEFAULT_ENTITLEMENTS;
  const access = checkExportEntitlement(entitlements, {
    resolution,
    fps,
    hideLogo: project.settings.hideLogo,
    usesProFeatures: projectUsesProFeatures(project),
  });
  if (!access.allowed) {
    throw new Error(access.reason ?? 'Export blocked by plan entitlements.');
  }

  // Immutable snapshot of plan for export
  const snapshot: Project = structuredClone(project);
  const plan = compileProject(snapshot);
  const durationSec = Math.max(0.5, plan.totalDurationMs / 1000);
  const totalFrames = Math.ceil(durationSec * fps);
  const { width, height } = getExportDimensions(snapshot.settings.ratio, resolution);

  emit('probing', 0, totalFrames, 'Probing hardware/browser H.264 encoder...');
  checkAbort();

  const wantsAudio = Boolean(req.audioBuffer);
  const caps = await probeExportCapabilities(width, height, fps, wantsAudio);
  if (!caps.webCodecsAvailable || !caps.avcSupported) {
    throw new Error(
      caps.reason ?? 'MP4 H.264 encoding is unavailable in this environment.',
    );
  }
  if (wantsAudio && !caps.aacSupported) {
    throw new Error(
      'AAC audio encoding is unsupported here. Export silently or disable audio.',
    );
  }

  emit('preparing', 0, totalFrames, 'Preparing render canvas and assets...');
  checkAbort();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas context.');
  }

const TARGET_BITRATE_MAP: Record<ExportResolution, number> = {
  '720p': 4_000_000,
  '1080p': 8_000_000,
  '1440p': 14_000_000,
  '2160p': 24_000_000,
};

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    bitrate: TARGET_BITRATE_MAP[resolution] ?? QUALITY_HIGH,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  let audioSource: AudioBufferSource | null = null;
  let mixedAudio: AudioBuffer | null = null;
  if (req.audioBuffer) {
    mixedAudio = await mixAudioTo48kHz(req.audioBuffer, durationSec);
    audioSource = new AudioBufferSource({
      codec: 'aac',
      bitrate: 128_000,
    });
    output.addAudioTrack(audioSource);
  }

  await output.start();

  try {
    if (audioSource && mixedAudio) {
      await audioSource.add(mixedAudio);
      audioSource.close();
    }

    for (let i = 0; i < totalFrames; i++) {
      checkAbort();
      const timestampUs = Math.round((i * 1_000_000) / fps);
      const nextTimestampUs = Math.round(((i + 1) * 1_000_000) / fps);
      const durationUs = Math.max(1, nextTimestampUs - timestampUs);
      const timeMs = timestampUs / 1000;
      const basemapImage = req.prepareBasemap
        ? await req.prepareBasemap(timeMs, width, height)
        : undefined;
      const projectGround = req.getProjectGround?.();

      renderProjectFrame(ctx, snapshot, plan, timeMs, {
        width,
        height,
        reducedMotion: req.reducedMotion,
        mediaSources: req.mediaSources,
        isMovieFrame: true,
        basemapImage,
        projectGround,
      });

      await videoSource.add(timestampUs / 1_000_000, durationUs / 1_000_000, {
        keyFrame: i % fps === 0,
      });

      if (i % 4 === 0 || i === totalFrames - 1) {
        emit(
          'rendering',
          i + 1,
          totalFrames,
          `Encoding frame ${i + 1} of ${totalFrames}`,
        );
      }
      // Yield occasionally so UI remains responsive and cancellation registers promptly
      if (i % 10 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    checkAbort();
    emit('finalizing', totalFrames, totalFrames, 'Finalizing MP4 container...');
    videoSource.close();
    await output.finalize();

    const buf = target.buffer;
    if (!buf || buf.byteLength < 64) {
      throw new Error('MP4 muxer produced an empty or invalid output file.');
    }

    const blob = new Blob([buf], { type: 'video/mp4' });
    emit('done', totalFrames, totalFrames, 'Export ready for download.');

    return {
      blob,
      byteLength: buf.byteLength,
      width,
      height,
      fps,
      durationSec: totalFrames / fps,
      frameCount: totalFrames,
      codec: 'avc1 (H.264 MP4)',
      hasAudio: Boolean(mixedAudio),
      projectRevision: snapshot.revision,
    };
  } catch (err) {
    try {
      await output.cancel();
    } catch {
      // ignore cleanup error
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      emit('cancelled', 0, totalFrames, 'Export cancelled.');
    } else {
      emit(
        'error',
        0,
        totalFrames,
        err instanceof Error ? err.message : 'Export failed.',
      );
    }
    throw err;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}
