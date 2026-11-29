export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type VisualEngine = 'omni' | 'motion' | 'upload';

export type AnimationStyleId =
  | 'cinematic-3d'
  | 'anime-motion'
  | 'claymation'
  | 'motion-graphics'
  | 'surreal-scifi';

export type CaptionPresetId =
  | 'kinetic-pop'
  | 'clean-editorial'
  | 'neon-punch'
  | 'typewriter-minimal'
  | 'karaoke-highlight';

export type CaptionPosition = 'top' | 'middle' | 'bottom';
export type CaptionFontSize = 'sm' | 'md' | 'lg';

export type MotionType =
  | 'orbit'
  | 'pulse-grid'
  | 'aurora-wave'
  | 'geometric-drift'
  | 'kinetic-rays'
  | 'horizon-glide';

export interface SceneVisual {
  bgStart: string;
  bgEnd: string;
  accent: string;
  motionType: MotionType;
  motif: string;
  intensity: number;
}

export interface ClipSegment {
  narration: string;
  sceneVisual: SceneVisual;
}

export interface ClipPlan {
  title: string;
  visualPrompt: string;
  voiceStyle: string;
  segments: ClipSegment[];
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface CaptionCue {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  words: WordTiming[];
}

export interface CaptionStyleConfig {
  preset: CaptionPresetId;
  position: CaptionPosition;
  accentColor: string;
  fontSize: CaptionFontSize;
}

export interface ClipProject {
  id: string;
  prompt: string;
  title: string;
  animationStyle: AnimationStyleId;
  visualEngine: VisualEngine;
  durationSeconds: 6 | 10 | 15;
  visualPrompt: string;
  narrationScript: string;
  voiceName: VoiceName;
  voiceStyle: string;
  segments: ClipSegment[];
  captionCues: CaptionCue[];
  videoDataUrl: string | null;
  interactionId: string | null;
  audioDataUrl: string | null;
  audioDuration: number;
  createdAt: string;
}

export interface PipelineProgress {
  step: 'idle' | 'planning' | 'generating-media' | 'syncing-captions' | 'ready' | 'error';
  planDone: boolean;
  videoDone: boolean;
  voiceDone: boolean;
  errorMessage?: string;
  isPaidModelError?: boolean;
}

export interface ExportState {
  status: 'idle' | 'rendering' | 'complete' | 'error';
  progress: number;
  errorMessage?: string;
}

export interface SavedClipSummary {
  id: string;
  title: string;
  prompt: string;
  animationStyle: AnimationStyleId;
  visualEngine: VisualEngine;
  durationSeconds: 6 | 10 | 15;
  voiceName: VoiceName;
  narrationScript: string;
  segments: ClipSegment[];
  captionCues: CaptionCue[];
  captionStyle: CaptionStyleConfig;
  createdAt: string;
}
