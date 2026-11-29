import {
  AnimationStyleId,
  CaptionPresetId,
  CaptionStyleConfig,
  ClipProject,
  VoiceName,
} from '../types/clip';

export const ANIMATION_STYLES: Array<{
  id: AnimationStyleId;
  label: string;
  description: string;
  promptHint: string;
}> = [
  {
    id: 'cinematic-3d',
    label: 'Cinematic 3D',
    description: 'Volumetric lighting, smooth camera sweeps, stylized CGI',
    promptHint:
      'Stylized cinematic 3D animation with volumetric rim lighting, soft depth of field, and fluid sweeping camera motion',
  },
  {
    id: 'anime-motion',
    label: 'Anime Motion',
    description: 'Expressive hand-painted cel shading and dynamic parallax',
    promptHint:
      'High-craft modern anime animation, expressive cel shading, atmospheric light shafts, dynamic parallax camera movement',
  },
  {
    id: 'claymation',
    label: 'Claymation',
    description: 'Tactile stop-motion miniature worlds with studio softboxes',
    promptHint:
      'Handcrafted stop-motion claymation miniature set, tactile clay textures, warm studio softbox lighting, charming frame-by-frame motion',
  },
  {
    id: 'motion-graphics',
    label: 'Motion Graphics',
    description: 'Crisp editorial vectors, geometric choreography, clean depth',
    promptHint:
      'Sleek editorial 2.5D motion graphics animation, geometric forms morphing in sync, subtle glass refraction and studio lighting',
  },
  {
    id: 'surreal-scifi',
    label: 'Surreal Sci-Fi',
    description: 'Bioluminescent vistas, cosmic scale, ethereal atmosphere',
    promptHint:
      'Surreal atmospheric sci-fi animation, luminous particles, monolithic architectural scale, dramatic camera dolly',
  },
];

export const VOICE_PERSONAS: Array<{
  id: VoiceName;
  label: string;
  gender: 'Male' | 'Female';
  tone: string;
}> = [
  // 10 Male Voices
  { id: 'Puck', label: 'Puck', gender: 'Male', tone: 'Upbeat · Energetic Hook' },
  { id: 'Charon', label: 'Charon', gender: 'Male', tone: 'Deep · Documentary Gravity' },
  { id: 'Fenrir', label: 'Fenrir', gender: 'Male', tone: 'Passionate · Dramatic Pace' },
  { id: 'Orus', label: 'Orus', gender: 'Male', tone: 'Crisp · Commanding Lead' },
  { id: 'Enceladus', label: 'Enceladus', gender: 'Male', tone: 'Breathy · Cinematic Suspense' },
  { id: 'Iapetus', label: 'Iapetus', gender: 'Male', tone: 'Clear · Grounded Explainer' },
  { id: 'Umbriel', label: 'Umbriel', gender: 'Male', tone: 'Warm · Easy-Going Host' },
  { id: 'Algieba', label: 'Algieba', gender: 'Male', tone: 'Smooth · Polished Editorial' },
  { id: 'Algenib', label: 'Algenib', gender: 'Male', tone: 'Gravelly · Intense Trailer' },
  { id: 'Achird', label: 'Achird', gender: 'Male', tone: 'Friendly · Relatable Creator' },
  // 5 Female Voices
  { id: 'Kore', label: 'Kore', gender: 'Female', tone: 'Warm · Firm Storyteller' },
  { id: 'Zephyr', label: 'Zephyr', gender: 'Female', tone: 'Bright · Crisp Intellectual' },
  { id: 'Aoede', label: 'Aoede', gender: 'Female', tone: 'Breezy · Natural Melodic' },
  { id: 'Leda', label: 'Leda', gender: 'Female', tone: 'Youthful · Expressive Emotion' },
  { id: 'Despina', label: 'Despina', gender: 'Female', tone: 'Smooth · Confident Host' },
];

export const CAPTION_PRESETS: Array<{
  id: CaptionPresetId;
  name: string;
  summary: string;
}> = [
  {
    id: 'kinetic-pop',
    name: 'Kinetic Pop',
    summary: 'Active word highlight pill with crisp bounce emphasis',
  },
  {
    id: 'clean-editorial',
    name: 'Clean Editorial',
    summary: 'Lower-third dark glass card with balanced tracking',
  },
  {
    id: 'neon-punch',
    name: 'Neon Punch',
    summary: 'Heavy display uppercase with high-contrast stroke',
  },
  {
    id: 'typewriter-minimal',
    name: 'Typewriter Minimal',
    summary: 'Monospace progressive word reveal with cursor bar',
  },
  {
    id: 'karaoke-highlight',
    name: 'Karaoke Highlight',
    summary: 'Full phrase with progressive spoken word fill & underline',
  },
];

export const CAPTION_FONT_OPTIONS: Array<{
  id: import('../types/clip').CaptionFontFamily;
  label: string;
  tag: string;
  cssFamily: string;
}> = [
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta', tag: 'Modern Sans', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'Bebas Neue', label: 'Bebas Neue', tag: 'Tall Impact', cssFamily: '"Bebas Neue", sans-serif' },
  { id: 'Anton', label: 'Anton', tag: 'Heavy Poster', cssFamily: '"Anton", sans-serif' },
  { id: 'Oswald', label: 'Oswald', tag: 'Condensed', cssFamily: '"Oswald", sans-serif' },
  { id: 'Montserrat', label: 'Montserrat', tag: 'Geometric', cssFamily: '"Montserrat", sans-serif' },
  { id: 'Poppins', label: 'Poppins', tag: 'Clean Pop', cssFamily: '"Poppins", sans-serif' },
  { id: 'Syne', label: 'Syne', tag: 'Avant-Garde', cssFamily: '"Syne", sans-serif' },
  { id: 'Righteous', label: 'Righteous', tag: 'Retro Neon', cssFamily: '"Righteous", sans-serif' },
  { id: 'Bangers', label: 'Bangers', tag: 'Comic Hook', cssFamily: '"Bangers", cursive' },
  { id: 'Playfair Display', label: 'Playfair', tag: 'Editorial Serif', cssFamily: '"Playfair Display", serif' },
  { id: 'DM Sans', label: 'DM Sans', tag: 'Crisp Body', cssFamily: '"DM Sans", sans-serif' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', tag: 'Typewriter', cssFamily: '"JetBrains Mono", monospace' },
];

export const CAPTION_ACCENT_COLORS = [
  { name: 'Cobalt', hex: '#3B82F6' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Crimson', hex: '#F43F5E' },
  { name: 'Pure White', hex: '#FFFFFF' },
];

export const STARTER_PROMPTS = [
  {
    label: 'Deep-sea bioluminescence',
    prompt:
      'Explain why 76% of deep-sea creatures create their own bioluminescent light in the midnight zone.',
    style: 'surreal-scifi' as AnimationStyleId,
  },
  {
    label: 'How Tokyo trains stay punctual',
    prompt:
      'Tell the story of how Tokyo bullet trains average less than 30 seconds of delay per year.',
    style: 'motion-graphics' as AnimationStyleId,
  },
  {
    label: 'The overlooked Voyager Golden Record',
    prompt:
      'Show the golden phonograph record aboard Voyager 1 carrying human music 15 billion miles from Earth.',
    style: 'cinematic-3d' as AnimationStyleId,
  },
];

export const DEFAULT_CAPTION_STYLE: CaptionStyleConfig = {
  preset: 'kinetic-pop',
  fontFamily: 'Plus Jakarta Sans',
  position: 'bottom',
  accentColor: '#3B82F6',
  fontSize: 'md',
};

export const SAMPLE_STAGE_PROJECT: ClipProject = {
  id: 'sample-preview',
  clipKind: 'animation',
  prompt: 'Explore how deep-sea creatures illuminate the midnight zone with living light.',
  title: 'Living Light of the Abyss',
  aspectRatio: '9:16',
  animationStyle: 'surreal-scifi',
  visualEngine: 'motion',
  durationSeconds: 10,
  visualPrompt:
    'Surreal 9:16 animated underwater descent into the midnight ocean zone with glowing bioluminescent jellyfish drifting past dark basalt ridges, zero text.',
  narrationScript:
    'Two thousand meters below the waves, sunlight vanishes completely. Yet nearly eighty percent of deep sea life makes its own living light.',
  voiceName: 'Kore',
  voiceStyle: 'Captivating documentary narrator',
  sourceUrl: '',
  sourceStartSec: 0,
  sourceEndSec: 0,
  hookReason: '',
  segments: [
    {
      narration: 'Two thousand meters below the waves,',
      sceneVisual: {
        bgStart: '#070B14',
        bgEnd: '#0F1C36',
        accent: '#3B82F6',
        motionType: 'aurora-wave',
        motif: 'Ocean descent',
        intensity: 6,
      },
    },
    {
      narration: 'sunlight vanishes completely.',
      sceneVisual: {
        bgStart: '#06080F',
        bgEnd: '#121829',
        accent: '#60A5FA',
        motionType: 'horizon-glide',
        motif: 'Midnight zone',
        intensity: 5,
      },
    },
    {
      narration: 'Yet nearly eighty percent of deep sea life',
      sceneVisual: {
        bgStart: '#081224',
        bgEnd: '#0E294B',
        accent: '#22D3EE',
        motionType: 'orbit',
        motif: 'Bioluminescent bloom',
        intensity: 8,
      },
    },
    {
      narration: 'makes its own living light.',
      sceneVisual: {
        bgStart: '#0A1628',
        bgEnd: '#102A43',
        accent: '#38BDF8',
        motionType: 'kinetic-rays',
        motif: 'Radiant pulse',
        intensity: 9,
      },
    },
  ],
  captionCues: [
    {
      id: 'cue-0',
      text: 'Two thousand meters below the waves,',
      startTime: 0,
      endTime: 2.5,
      words: [
        { word: 'Two', start: 0, end: 0.35 },
        { word: 'thousand', start: 0.35, end: 0.85 },
        { word: 'meters', start: 0.85, end: 1.3 },
        { word: 'below', start: 1.3, end: 1.7 },
        { word: 'the', start: 1.7, end: 1.95 },
        { word: 'waves,', start: 1.95, end: 2.5 },
      ],
    },
    {
      id: 'cue-1',
      text: 'sunlight vanishes completely.',
      startTime: 2.5,
      endTime: 4.8,
      words: [
        { word: 'sunlight', start: 2.5, end: 3.2 },
        { word: 'vanishes', start: 3.2, end: 3.95 },
        { word: 'completely.', start: 3.95, end: 4.8 },
      ],
    },
    {
      id: 'cue-2',
      text: 'Yet nearly eighty percent of deep sea life',
      startTime: 4.8,
      endTime: 7.7,
      words: [
        { word: 'Yet', start: 4.8, end: 5.1 },
        { word: 'nearly', start: 5.1, end: 5.5 },
        { word: 'eighty', start: 5.5, end: 5.9 },
        { word: 'percent', start: 5.9, end: 6.35 },
        { word: 'of', start: 6.35, end: 6.55 },
        { word: 'deep', start: 6.55, end: 6.9 },
        { word: 'sea', start: 6.9, end: 7.25 },
        { word: 'life', start: 7.25, end: 7.7 },
      ],
    },
    {
      id: 'cue-3',
      text: 'makes its own living light.',
      startTime: 7.7,
      endTime: 10.0,
      words: [
        { word: 'makes', start: 7.7, end: 8.15 },
        { word: 'its', start: 8.15, end: 8.4 },
        { word: 'own', start: 8.4, end: 8.75 },
        { word: 'living', start: 8.75, end: 9.3 },
        { word: 'light.', start: 9.3, end: 10.0 },
      ],
    },
  ],
  videoDataUrl: null,
  backdropImageUrl: null,
  interactionId: null,
  audioDataUrl: null,
  audioDuration: 10,
  musicDataUrl: null,
  musicTitle: null,
  locationLabel: '',
  groundingSources: [],
  createdAt: new Date().toISOString(),
};
