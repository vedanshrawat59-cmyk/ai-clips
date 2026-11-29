import { CaptionCue, CaptionStyleConfig, ClipSegment, VisualEngine } from '../types/clip';
import {
  drawCaptionsOnCanvas,
  drawVideoFrameCover,
  renderMotionGraphicsFrame,
} from './canvasRenderer';

export interface ExportWebmParams {
  duration: number;
  videoUrl: string | null;
  audioUrl: string | null;
  segments: ClipSegment[];
  cues: CaptionCue[];
  styleConfig: CaptionStyleConfig;
  visualEngine: VisualEngine;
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
  videoUrl,
  audioUrl,
  segments,
  cues,
  styleConfig,
  visualEngine,
  onProgress,
}: ExportWebmParams): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  const width = 720;
  const height = 1280;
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

  // Optional audio stream mixed via Web Audio API
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const audioDest = audioCtx.createMediaStreamDestination();
  let audioSource: AudioBufferSourceNode | null = null;

  if (audioUrl) {
    const resp = await fetch(audioUrl);
    const arrBuf = await resp.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrBuf);
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = decoded;
    audioSource.connect(audioDest);
  } else {
    // Silent oscillator at 0 gain so MediaRecorder always has a valid audio track if needed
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
  if (audioSource) {
    audioSource.start(0);
  }
  if (videoEl) {
    videoEl.currentTime = 0;
    await videoEl.play().catch(() => {});
  }

  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const renderTick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      const clampedTime = Math.min(safeDuration, elapsedSec);

      if (videoEl && videoEl.readyState >= 2) {
        if (videoEl.ended && clampedTime < safeDuration) {
          videoEl.currentTime = 0;
          videoEl.play().catch(() => {});
        }
        drawVideoFrameCover(ctx, videoEl, width, height);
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
  if (audioSource) {
    try {
      audioSource.stop();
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
