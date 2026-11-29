export type AspectRatio = '9:16' | '16:9';

export type VoiceName =
  | 'Puck'
  | 'Charon'
  | 'Fenrir'
  | 'Orus'
  | 'Enceladus'
  | 'Iapetus'
  | 'Umbriel'
  | 'Algieba'
  | 'Algenib'
  | 'Achird'
  | 'Kore'
  | 'Zephyr'
  | 'Aoede'
  | 'Leda'
  | 'Despina';

export type VisualEngine = 'omni' | 'motion' | 'upload' | 'image' | '3d-capture';

export type ClipKind = 'animation' | 'clipping';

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

export type CaptionFontFamily =
  | 'Plus Jakarta Sans'
  | 'DM Sans'
  | 'JetBrains Mono'
  | 'Bebas Neue'
  | 'Oswald'
  | 'Anton'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Bangers'
  | 'Poppins'
  | 'Righteous'
  | 'Syne';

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
  fontFamily: CaptionFontFamily;
  position: CaptionPosition;
  accentColor: string;
  fontSize: CaptionFontSize;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ScoutedPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  types?: string[];
  rating?: number;
}

export interface ViralClipCandidate {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  durationSeconds: number;
  hookType: string;
  reason: string;
  narration: string;
  segments: ClipSegment[];
}

export type UserGender = '' | 'male' | 'female' | 'non-binary' | 'prefer-not-to-say';

export interface UserProfileData {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  gender: UserGender;
  age: number | null;
  bio: string;
  work: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClipProject {
  id: string;
  clipKind: ClipKind;
  prompt: string;
  title: string;
  aspectRatio: AspectRatio;
  animationStyle: AnimationStyleId;
  visualEngine: VisualEngine;
  durationSeconds: number;
  visualPrompt: string;
  narrationScript: string;
  voiceName: VoiceName;
  voiceStyle: string;
  segments: ClipSegment[];
  captionCues: CaptionCue[];
  videoDataUrl: string | null;
  backdropImageUrl: string | null;
  interactionId: string | null;
  audioDataUrl: string | null;
  audioDuration: number;
  musicDataUrl: string | null;
  musicTitle: string | null;
  locationLabel: string;
  sourceUrl?: string;
  sourceStartSec?: number;
  sourceEndSec?: number;
  hookReason?: string;
  groundingSources: GroundingSource[];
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
  notice?: string;
}

export interface SavedClipSummary {
  id: string;
  clipKind: ClipKind;
  title: string;
  prompt: string;
  aspectRatio: AspectRatio;
  animationStyle: AnimationStyleId;
  visualEngine: VisualEngine;
  durationSeconds: number;
  audioDuration?: number;
  voiceName: VoiceName;
  voiceStyle?: string;
  visualPrompt?: string;
  narrationScript: string;
  segments: ClipSegment[];
  captionCues: CaptionCue[];
  captionStyle: CaptionStyleConfig;
  locationLabel?: string;
  musicTitle?: string;
  sourceUrl?: string;
  sourceStartSec?: number;
  sourceEndSec?: number;
  hookReason?: string;
  groundingSources?: GroundingSource[];
  createdAt: string;
}
