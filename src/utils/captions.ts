import { CaptionCue, ClipSegment, WordTiming } from '../types/clip';

function wordWeight(word: string): number {
  const clean = word.replace(/[^a-zA-Z0-9]/g, '');
  const base = Math.max(2, clean.length);
  const hasPause = /[.,!?;:—]$/.test(word) ? 2.8 : 0;
  return base + hasPause;
}

function distributeWordsOverRange(
  text: string,
  startTime: number,
  endTime: number
): WordTiming[] {
  const rawWords = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return [];

  const totalSpan = Math.max(0.2, endTime - startTime);
  const weights = rawWords.map(wordWeight);
  const sumWeights = weights.reduce((acc, w) => acc + w, 0) || rawWords.length;

  let cursor = startTime;
  return rawWords.map((word, idx) => {
    const share = (weights[idx] / sumWeights) * totalSpan;
    const wordStart = cursor;
    const wordEnd = idx === rawWords.length - 1 ? endTime : cursor + share;
    cursor = wordEnd;
    return {
      word,
      start: Number(wordStart.toFixed(3)),
      end: Number(wordEnd.toFixed(3)),
    };
  });
}

export function buildSynchronizedCues(
  segments: ClipSegment[],
  totalDuration: number
): CaptionCue[] {
  const safeDuration = Math.max(1, totalDuration);
  const validSegments = segments.filter((s) => s.narration.trim().length > 0);
  if (validSegments.length === 0) return [];

  // Lead-in and tail breathing room for crisp voiceover sync
  const leadIn = Math.min(0.12, safeDuration * 0.02);
  const activeSpan = Math.max(0.5, safeDuration - leadIn);

  const segmentWeights = validSegments.map((seg) =>
    seg.narration
      .trim()
      .split(/\s+/)
      .reduce((sum, w) => sum + wordWeight(w), 0)
  );
  const totalWeight = segmentWeights.reduce((a, b) => a + b, 0) || validSegments.length;

  let cursor = leadIn;
  return validSegments.map((seg, idx) => {
    const span = (segmentWeights[idx] / totalWeight) * activeSpan;
    const startTime = Number(cursor.toFixed(3));
    const endTime =
      idx === validSegments.length - 1
        ? Number(safeDuration.toFixed(3))
        : Number((cursor + span).toFixed(3));
    cursor = endTime;

    return {
      id: `cue-${idx}`,
      text: seg.narration.trim(),
      startTime,
      endTime,
      words: distributeWordsOverRange(seg.narration, startTime, endTime),
    };
  });
}

export function recomputeCuesFromText(
  fullText: string,
  totalDuration: number,
  maxWordsPerCue = 6
): CaptionCue[] {
  const words = fullText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const chunks: string[] = [];
  let current: string[] = [];

  for (const word of words) {
    current.push(word);
    const endsSentence = /[.!?]$/.test(word);
    const hasCommaBreak = /[,;:—]$/.test(word) && current.length >= 3;
    if (current.length >= maxWordsPerCue || endsSentence || hasCommaBreak) {
      chunks.push(current.join(' '));
      current = [];
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(' '));
  }

  const pseudoSegments: ClipSegment[] = chunks.map((text) => ({
    narration: text,
    sceneVisual: {
      bgStart: '#0B0D11',
      bgEnd: '#151B26',
      accent: '#3B82F6',
      motionType: 'aurora-wave',
      motif: 'Scene',
      intensity: 6,
    },
  }));

  return buildSynchronizedCues(pseudoSegments, totalDuration);
}

export function recomputeCueWords(cue: CaptionCue): CaptionCue {
  return {
    ...cue,
    words: distributeWordsOverRange(cue.text, cue.startTime, cue.endTime),
  };
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

export function generateSrtContent(cues: CaptionCue[]): string {
  return cues
    .map((cue, idx) => {
      return `${idx + 1}\n${formatSrtTimestamp(cue.startTime)} --> ${formatSrtTimestamp(
        cue.endTime
      )}\n${cue.text.trim()}\n`;
    })
    .join('\n');
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export async function measureAudioDuration(audioDataUrl: string): Promise<number> {
  try {
    const resp = await fetch(audioDataUrl);
    const arrayBuffer = await resp.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      return decoded.duration;
    } finally {
      await ctx.close();
    }
  } catch {
    return new Promise((resolve) => {
      const audio = new Audio(audioDataUrl);
      audio.addEventListener('loadedmetadata', () => {
        resolve(Number.isFinite(audio.duration) ? audio.duration : 10);
      });
      audio.addEventListener('error', () => resolve(10));
    });
  }
}
