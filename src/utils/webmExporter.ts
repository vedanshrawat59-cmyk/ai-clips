import {
  AspectRatio,
  CaptionCue,
  CaptionStyleConfig,
  ClipSegment,
  VisualEngine,
} from '../types/clip';
import {
  drawCaptionsOnCanvas,
  drawImageCover,
  drawVideoFrameCover,
  renderMotionGraphicsFrame,
} from './canvasRenderer';

export interface ExportWebmParams {
  duration: number;
  aspectRatio: AspectRatio;
  videoUrl: string | null;
  backdropImageUrl: string | null;
  audioUrl: string | null;
  musicUrl: string | null;
  segments: ClipSegment[];
  cues: CaptionCue[];
  styleConfig: CaptionStyleConfig;
  visualEngine: VisualEngine;
  sourceStartSec?: number;
  sourceEndSec?: number;
  onProgress: (percent: number) => void;
}

function getSupportedWebmMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

export async function exportClipToWebm({
  duration,
  aspectRatio,
  videoUrl,
  backdropImageUrl,
  audioUrl,
  musicUrl,
  segments,
  cues,
  styleConfig,
  visualEngine,
  sourceStartSec = 0,
  sourceEndSec = 0,
  onProgress,
}: ExportWebmParams): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  // Ensure chosen Google Font is loaded into browser font cache before canvas draw
  try {
    if (typeof document !== 'undefined' && document.fonts?.load) {
      const selectedFont = styleConfig.fontFamily || 'Plus Jakarta Sans';
      await Promise.race([
        document.fonts.load(`700 40px "${selectedFont}"`),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
  } catch {
    // Proceed cleanly if font preload times out
  }

  const width = aspectRatio === '16:9' ? 1280 : 720;
  const height = aspectRatio === '16:9' ? 720 : 1280;
  const fps = 30;
  const safeDuration = Math.max(1, duration);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas.');
  }

  // Optional video source for Omni / Uploaded clip
  let videoEl: HTMLVideoElement | null = null;
  if ((visualEngine === 'omni' || visualEngine === 'upload') && videoUrl) {
    videoEl = document.createElement('video');
    videoEl.src = videoUrl;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      if (!videoEl) return resolve();
      videoEl.onloadeddata = () => resolve();
      videoEl.onerror = () => reject(new Error('Failed to load source video for export.'));
    });
  }

  // Optional static backdrop image source for Nano Banana / 3D Capture
  let backdropImg: HTMLImageElement | null = null;
  if ((visualEngine === 'image' || visualEngine === '3d-capture') && backdropImageUrl) {
    backdropImg = new Image();
    backdropImg.crossOrigin = 'anonymous';
    backdropImg.src = backdropImageUrl;
    await new Promise<void>((resolve, reject) => {
      if (!backdropImg) return resolve();
      backdropImg.onload = () => resolve();
      backdropImg.onerror = () => reject(new Error('Failed to load backdrop image for export.'));
    });
  }

  const trimStart = Math.max(0, sourceStartSec || 0);
  const trimEnd =
    videoEl && sourceEndSec > trimStart
      ? Math.min(videoEl.duration || sourceEndSec, sourceEndSec)
      : videoEl?.duration || 0;

  // Mix Voiceover + optional Lyria background score via Web Audio API
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const audioDest = audioCtx.createMediaStreamDestination();
  let voiceSource: AudioBufferSourceNode | null = null;
  let musicSource: AudioBufferSourceNode | null = null;

  if (audioUrl) {
    const resp = await fetch(audioUrl);
    const arrBuf = await resp.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrBuf);
    voiceSource = audioCtx.createBufferSource();
    voiceSource.buffer = decoded;
    voiceSource.connect(audioDest);
  }

  if (musicUrl) {
    try {
      const resp = await fetch(musicUrl);
      const arrBuf = await resp.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arrBuf);
      musicSource = audioCtx.createBufferSource();
      musicSource.buffer = decoded;
      musicSource.loop = true;
      const musicGain = audioCtx.createGain();
      musicGain.gain.value = audioUrl ? 0.22 : 0.75;
      musicSource.connect(musicGain);
      musicGain.connect(audioDest);
    } catch {
      // Proceed gracefully if optional background music fails to decode
    }
  }

  if (!voiceSource && !musicSource) {
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;
    const osc = audioCtx.createOscillator();
    osc.connect(silentGain);
    silentGain.connect(audioDest);
    osc.start();
  }

  const videoStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);

  const mimeType = getSupportedWebmMimeType();
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
    audioBitsPerSecond: 128_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const recordingFinished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('Recording failed while encoding WebM clip.'));
    };
  });

  onProgress(2);
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  recorder.start(100);
  if (voiceSource) {
    voiceSource.start(0);
  }
  if (musicSource) {
    musicSource.start(0);
  }
  if (videoEl) {
    videoEl.currentTime = trimStart;
    await videoEl.play().catch(() => {});
  }

  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const renderTick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      const clampedTime = Math.min(safeDuration, elapsedSec);

      if (videoEl && videoEl.readyState >= 2) {
        if ((trimEnd > trimStart && videoEl.currentTime >= trimEnd) || (videoEl.ended && clampedTime < safeDuration)) {
          videoEl.currentTime = trimStart;
          videoEl.play().catch(() => {});
        }
        drawVideoFrameCover(ctx, videoEl, width, height);
      } else if (backdropImg && backdropImg.complete && backdropImg.naturalWidth > 0) {
        drawImageCover(ctx, backdropImg, width, height, clampedTime, safeDuration);
      } else {
        renderMotionGraphicsFrame(ctx, width, height, clampedTime, safeDuration, segments);
      }

      drawCaptionsOnCanvas(ctx, width, height, clampedTime, cues, styleConfig);

      const pct = Math.min(98, Math.round((clampedTime / safeDuration) * 96) + 2);
      onProgress(pct);

      if (elapsedSec >= safeDuration) {
        resolve();
        return;
      }
      requestAnimationFrame(renderTick);
    };
    requestAnimationFrame(renderTick);
  });

  if (videoEl) {
    videoEl.pause();
  }
  if (voiceSource) {
    try {
      voiceSource.stop();
    } catch {
      // Ignore if already ended
    }
  }
  if (musicSource) {
    try {
      musicSource.stop();
    } catch {
      // Ignore if already ended
    }
  }

  recorder.stop();
  const blob = await recordingFinished;

  combinedStream.getTracks().forEach((track) => track.stop());
  await audioCtx.close();
  onProgress(100);

  return blob;
}
