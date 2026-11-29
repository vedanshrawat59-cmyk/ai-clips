import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  ExternalLink,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Mic,
  Music,
  RefreshCw,
  Square,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AnimationStyleId,
  AspectRatio,
  CaptionCue,
  ClipProject,
  PipelineProgress,
  VisualEngine,
  VoiceName,
} from '../types/clip';
import { ANIMATION_STYLES, STARTER_PROMPTS, VOICE_PERSONAS } from '../utils/presets';
import { formatTimecode } from '../utils/captions';

interface ComposerPanelProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  useSearchGrounding: boolean;
  onSearchGroundingChange: (val: boolean) => void;
  animationStyle: AnimationStyleId;
  onAnimationStyleChange: (style: AnimationStyleId) => void;
  visualEngine: VisualEngine;
  onVisualEngineChange: (engine: VisualEngine) => void;
  durationSeconds: number;
  onDurationChange: (dur: number) => void;
  voiceName: VoiceName;
  onVoiceNameChange: (voice: VoiceName) => void;
  pipeline: PipelineProgress;
  onGenerateAll: () => void;
  project: ClipProject;
  isSamplePreview: boolean;
  onScriptChange: (newScript: string) => void;
  onRegenerateVoice: () => void;
  isRegeneratingVoice: boolean;
  onUpdateCueText: (cueId: string, newText: string) => void;
  onUploadVideoFile: (file: File) => void;
  onOmniFollowUpEdit: (instruction: string) => void;
  isEditingVideo: boolean;
  onClearBackdrop: () => void;
  onClearMusic: () => void;
  onClearLocation: () => void;
  userEmail: string | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio.'));
    reader.readAsDataURL(blob);
  });
}

export const ComposerPanel: React.FC<ComposerPanelProps> = ({
  prompt,
  onPromptChange,
  aspectRatio,
  onAspectRatioChange,
  useSearchGrounding,
  onSearchGroundingChange,
  animationStyle,
  onAnimationStyleChange,
  visualEngine,
  onVisualEngineChange,
  durationSeconds,
  onDurationChange,
  voiceName,
  onVoiceNameChange,
  pipeline,
  onGenerateAll,
  project,
  isSamplePreview,
  onScriptChange,
  onRegenerateVoice,
  isRegeneratingVoice,
  onUpdateCueText,
  onUploadVideoFile,
  onOmniFollowUpEdit,
  isEditingVideo,
  onClearBackdrop,
  onClearMusic,
  onClearLocation,
  userEmail,
  authReady,
  onSignIn,
  onSignOut,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'setup' | 'script'>('setup');
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<'all' | 'Male' | 'Female'>('all');
  const [editInstruction, setEditInstruction] = useState('');
  const [isDictating, setIsDictating] = useState(false);
  const [isTranscribingPrompt, setIsTranscribingPrompt] = useState(false);
  const [dictateError, setDictateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const filteredVoices = VOICE_PERSONAS.filter((v) =>
    voiceGenderFilter === 'all' ? true : v.gender === voiceGenderFilter
  );

  const isRunning =
    pipeline.step === 'planning' ||
    pipeline.step === 'generating-media' ||
    pipeline.step === 'syncing-captions';

  const handleVideoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadVideoFile(file);
    }
  };

  const handleToggleDictate = async () => {
    if (isDictating) {
      mediaRecorderRef.current?.stop();
      setIsDictating(false);
      return;
    }
    setDictateError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setIsTranscribingPrompt(true);
        try {
          const base64 = await blobToBase64(blob);
          const resp = await fetch('/api/audio/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await resp.json()) as { transcript?: string; error?: string };
          if (!resp.ok || !data.transcript) {
            throw new Error(data.error || 'Voice dictation failed.');
          }
          onPromptChange(data.transcript);
        } catch (err) {
          setDictateError(err instanceof Error ? err.message : 'Transcription error.');
        } finally {
          setIsTranscribingPrompt(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsDictating(true);
    } catch (err) {
      setDictateError(err instanceof Error ? err.message : 'Microphone unavailable.');
    }
  };

  return (
    <aside className="w-full lg:w-[400px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] flex flex-col overflow-hidden">
      {/* Sub-navigation between Prompt Setup and Script/Cue Editor */}
      <div className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setActiveSubTab('setup')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'setup'
                ? 'bg-[#1B1F29] text-[#F4F5F7]'
                : 'text-[#8B93A7] hover:text-[#F4F5F7]'
            }`}
          >
            Prompt &amp; Engine
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('script')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'script'
                ? 'bg-[#1B1F29] text-[#F4F5F7]'
                : 'text-[#8B93A7] hover:text-[#F4F5F7]'
            }`}
          >
            Script &amp; Cues
          </button>
        </div>

        {/* Aspect Ratio Switch */}
        <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.06] shrink-0">
          {(['9:16', '16:9'] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                aspectRatio === ratio
                  ? 'bg-[#2563EB] text-white font-semibold'
                  : 'text-[#8B93A7] hover:text-[#F4F5F7]'
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {activeSubTab === 'setup' ? (
          <>
            {/* Attached Creative Assets from 3D / Image / Lyria / Maps */}
            {(project.backdropImageUrl || project.musicDataUrl || project.locationLabel) && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3 space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#8B93A7]">
                  Attached Studio Assets
                </div>
                {project.backdropImageUrl && (
                  <div className="flex items-center justify-between gap-2 text-xs text-[#F4F5F7]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      {project.visualEngine === '3d-capture' ? (
                        <Box className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                      )}
                      <span className="truncate">
                        {project.visualEngine === '3d-capture' ? '3D Scene Backdrop' : 'Image Backdrop'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onClearBackdrop}
                      className="text-[#8B93A7] hover:text-rose-400 cursor-pointer"
                      aria-label="Remove backdrop"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {project.musicDataUrl && (
                  <div className="flex items-center justify-between gap-2 text-xs text-[#F4F5F7]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Music className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                      <span className="truncate">
                        Score: {project.musicTitle || 'Lyria Track'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onClearMusic}
                      className="text-[#8B93A7] hover:text-rose-400 cursor-pointer"
                      aria-label="Remove background music"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {project.locationLabel && (
                  <div className="flex items-center justify-between gap-2 text-xs text-[#F4F5F7]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                      <span className="truncate">{project.locationLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={onClearLocation}
                      className="text-[#8B93A7] hover:text-rose-400 cursor-pointer"
                      aria-label="Remove scouted location"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Prompt Input + Inline Voice Dictation */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="clip-prompt"
                  className="text-xs font-semibold text-[#F4F5F7]"
                >
                  Clip Prompt
                </label>
                <button
                  type="button"
                  onClick={handleToggleDictate}
                  disabled={isTranscribingPrompt}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    isDictating
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'text-[#60A5FA] hover:text-white'
                  }`}
                >
                  {isTranscribingPrompt ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Transcribing...</span>
                    </>
                  ) : isDictating ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop Voice</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3 h-3" />
                      <span>Dictate Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <textarea
                id="clip-prompt"
                rows={3}
                value={prompt}
                onChange={(e) => onPromptChange(e.target.value)}
                placeholder="Describe your clip idea, topic, or visual story..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6378] resize-none transition-colors"
              />
              {dictateError && (
                <p className="text-[11px] text-rose-400 mt-1">{dictateError}</p>
              )}

              {/* Search Grounding Toggle */}
              <label className="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.08] cursor-pointer">
                <span className="inline-flex items-center gap-2 text-xs text-[#D1D5E0]">
                  <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>Ground script with Google Search data</span>
                </span>
                <input
                  type="checkbox"
                  checked={useSearchGrounding}
                  onChange={(e) => onSearchGroundingChange(e.target.checked)}
                  className="accent-[#2563EB]"
                />
              </label>

              {/* Starter Prompt Buttons */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      onPromptChange(item.prompt);
                      onAnimationStyleChange(item.style);
                    }}
                    className="px-2.5 py-1 text-xs text-[#A3ACBE] hover:text-[#F4F5F7] bg-[#1B1F29] hover:bg-[#232836] border border-white/[0.07] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Engine Selection */}
            <div className="pt-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-[#F4F5F7]">Visual Engine</span>
                <span className="text-xs text-[#8B93A7] font-mono">{aspectRatio} Output</span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => onVisualEngineChange('omni')}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    visualEngine === 'omni'
                      ? 'bg-[#3B82F6]/12 border-[#3B82F6] text-[#F4F5F7]'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#A3ACBE] hover:border-white/[0.18]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      Gemini Omni / Veo Video
                    </span>
                    <span className="text-[11px] font-mono text-[#8B93A7] whitespace-nowrap">
                      gemini-omni-1.2-flash
                    </span>
                  </div>
                  <p className="text-xs text-[#8B93A7] mt-1">
                    Full 720p AI video synthesis. Requires a billing-enabled API key in Settings &gt; Secrets.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onVisualEngineChange('motion')}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    visualEngine === 'motion'
                      ? 'bg-[#3B82F6]/12 border-[#3B82F6] text-[#F4F5F7]'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#A3ACBE] hover:border-white/[0.18]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      AI Motion Choreography
                    </span>
                    <span className="text-[11px] font-mono text-[#8B93A7] whitespace-nowrap">
                      Standard Tier
                    </span>
                  </div>
                  <p className="text-xs text-[#8B93A7] mt-1">
                    Beat-synced animated {aspectRatio} motion canvas driven by Gemini 4 Hydrogen scene direction.
                  </p>
                </button>

                {(visualEngine === 'image' || visualEngine === '3d-capture') &&
                  project.backdropImageUrl && (
                    <div className="px-3 py-2.5 rounded-xl border bg-[#3B82F6]/12 border-[#3B82F6] text-[#F4F5F7]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">
                          {visualEngine === '3d-capture'
                            ? '3D Scene Snapshot Backdrop'
                            : 'Nano Banana Image Backdrop'}
                        </span>
                        <span className="text-[11px] font-mono text-[#60A5FA]">Active</span>
                      </div>
                      <p className="text-xs text-[#9BA3B8] mt-1">
                        Rendering your captured frame with subtle Ken Burns drift and synced captions.
                      </p>
                    </div>
                  )}

                <button
                  type="button"
                  onClick={() => {
                    onVisualEngineChange('upload');
                    fileInputRef.current?.click();
                  }}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    visualEngine === 'upload'
                      ? 'bg-[#3B82F6]/12 border-[#3B82F6] text-[#F4F5F7]'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#A3ACBE] hover:border-white/[0.18]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      Custom Base Clip
                    </span>
                    <span className="text-[11px] font-mono text-[#8B93A7] whitespace-nowrap">
                      MP4 / WebM
                    </span>
                  </div>
                  <p className="text-xs text-[#8B93A7] mt-1">
                    Upload your own video clip and auto-generate AI voiceover and burned-in captions.
                  </p>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleVideoFileSelect}
                  className="hidden"
                />
              </div>
            </div>

            {/* Animation Style */}
            <div className="pt-4 border-t border-white/[0.06]">
              <label className="block text-xs font-semibold text-[#F4F5F7] mb-2">
                Animation Style
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ANIMATION_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onAnimationStyleChange(style.id)}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      animationStyle === style.id
                        ? 'bg-[#1B1F29] border-[#3B82F6] text-[#F4F5F7]'
                        : 'bg-[#0B0D11] border-white/[0.07] text-[#A3ACBE] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{style.label}</div>
                    <div className="text-[11px] text-[#7D8599] truncate mt-0.5">
                      {style.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Duration & 15 Expressive Male/Female Voices */}
            <div className="pt-4 border-t border-white/[0.06] space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-[#F4F5F7]">
                    Clip Duration
                  </label>
                  <span className="text-[11px] font-mono text-[#8B93A7] tabular-nums">
                    {durationSeconds}s
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
                  {([6, 10, 15, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onDurationChange(sec)}
                      className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                        durationSeconds === sec
                          ? 'bg-[#1B1F29] text-[#F4F5F7]'
                          : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="voice-select"
                    className="text-xs font-semibold text-[#F4F5F7]"
                  >
                    AI Voiceover (15 Expressive Voices)
                  </label>
                  <div className="flex items-center gap-1 p-0.5 bg-[#0B0D11] rounded-md border border-white/[0.08]">
                    {(
                      [
                        { id: 'all', label: 'All (15)' },
                        { id: 'Male', label: 'Male (10)' },
                        { id: 'Female', label: 'Female (5)' },
                      ] as const
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setVoiceGenderFilter(g.id);
                          const matching = VOICE_PERSONAS.filter((v) =>
                            g.id === 'all' ? true : v.gender === g.id
                          );
                          if (!matching.some((v) => v.id === voiceName) && matching[0]) {
                            onVoiceNameChange(matching[0].id);
                          }
                        }}
                        className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          voiceGenderFilter === g.id
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <select
                  id="voice-select"
                  value={voiceName}
                  onChange={(e) => onVoiceNameChange(e.target.value as VoiceName)}
                  className="w-full h-[38px] rounded-lg bg-[#0B0D11] border border-white/[0.08] focus:border-[#3B82F6] focus:outline-none px-2.5 text-xs text-[#F4F5F7] cursor-pointer"
                >
                  {filteredVoices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({v.gender}) — {v.tone}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#7D8599] mt-1.5 leading-snug">
                  Situational Expression: automatically adapts emotion, breath, and cadence to match your video prompt.
                </p>
              </div>
            </div>

            {/* Generate CTA */}
            <div className="pt-2">
              <button
                type="button"
                onClick={onGenerateAll}
                disabled={isRunning || !prompt.trim()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 disabled:pointer-events-none text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Clip...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Generate Clip, Voice &amp; Captions</span>
                  </>
                )}
              </button>
            </div>

            {/* Search Grounding Sources if present */}
            {project.groundingSources.length > 0 && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-[#F4F5F7]">
                  Search Grounding Sources
                </div>
                <div className="space-y-1">
                  {project.groundingSources.slice(0, 4).map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 text-xs text-[#60A5FA] hover:underline"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Pipeline Stepper */}
            {pipeline.step !== 'idle' && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A3ACBE]">01. Script &amp; Visual Plan</span>
                  {pipeline.planDone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : pipeline.step === 'planning' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3B82F6]" />
                  ) : (
                    <span className="text-[#5B6378] font-mono">Pending</span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A3ACBE]">
                    02.{' '}
                    {visualEngine === 'omni'
                      ? `Gemini Omni ${aspectRatio} Video`
                      : visualEngine === 'upload'
                      ? 'Uploaded Base Clip'
                      : visualEngine === 'image' || visualEngine === '3d-capture'
                      ? 'Attached Backdrop Frame'
                      : 'Motion Choreography'}
                  </span>
                  {pipeline.videoDone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : pipeline.step === 'generating-media' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3B82F6]" />
                  ) : (
                    <span className="text-[#5B6378] font-mono">Pending</span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A3ACBE]">03. Voiceover &amp; Caption Sync</span>
                  {pipeline.voiceDone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : pipeline.step === 'generating-media' || pipeline.step === 'syncing-captions' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3B82F6]" />
                  ) : (
                    <span className="text-[#5B6378] font-mono">Pending</span>
                  )}
                </div>

                {pipeline.errorMessage && (
                  <div className="mt-2 pt-2.5 border-t border-white/[0.08] flex items-start gap-2 text-xs text-rose-300">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p className="leading-relaxed">{pipeline.errorMessage}</p>
                      {pipeline.isPaidModelError && visualEngine === 'omni' && (
                        <button
                          type="button"
                          onClick={() => onVisualEngineChange('motion')}
                          className="text-xs font-medium text-[#60A5FA] hover:text-white underline cursor-pointer"
                        >
                          Switch to AI Motion Choreography (Standard Tier)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* Script & Cue Editor Sub-Tab */
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="narration-editor"
                  className="text-xs font-semibold text-[#F4F5F7]"
                >
                  Narration Script
                </label>
                {!isSamplePreview && (
                  <span className="text-[11px] font-mono text-[#8B93A7]">
                    {project.voiceName}
                  </span>
                )}
              </div>
              <textarea
                id="narration-editor"
                rows={4}
                value={project.narrationScript}
                onChange={(e) => onScriptChange(e.target.value)}
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
              />
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-[#8B93A7]">
                  Editing script updates live captions
                </span>
                <button
                  type="button"
                  onClick={onRegenerateVoice}
                  disabled={isRegeneratingVoice || !project.narrationScript.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1B1F29] hover:bg-[#252B3B] text-[#F4F5F7] border border-white/[0.08] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isRegeneratingVoice ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Synthesizing...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3 h-3" />
                      <span>Re-Voice Script</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Individual Timed Cues */}
            <div className="pt-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-[#F4F5F7]">
                  Timed Caption Cues ({project.captionCues.length})
                </span>
                <span className="text-[11px] font-mono text-[#8B93A7]">
                  Auto-aligned
                </span>
              </div>

              <div className="space-y-2">
                {project.captionCues.map((cue: CaptionCue, index: number) => (
                  <div
                    key={cue.id}
                    className="rounded-lg bg-[#0B0D11] border border-white/[0.07] px-3 py-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#7D8599] mb-1">
                      <span>Cue {String(index + 1).padStart(2, '0')}</span>
                      <span>
                        {formatTimecode(cue.startTime)} → {formatTimecode(cue.endTime)}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={cue.text}
                      onChange={(e) => onUpdateCueText(cue.id, e.target.value)}
                      className="w-full bg-transparent text-xs text-[#F4F5F7] focus:outline-none border-b border-transparent focus:border-[#3B82F6] py-0.5"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Multi-Turn Omni Video Edit if Omni Interaction ID exists */}
            {project.interactionId && (
              <div className="pt-4 border-t border-white/[0.06]">
                <label
                  htmlFor="omni-edit-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7] mb-2"
                >
                  <Film className="w-3.5 h-3.5 text-[#3B82F6]" />
                  <span>Edit Generated Omni Video</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="omni-edit-input"
                    type="text"
                    value={editInstruction}
                    onChange={(e) => setEditInstruction(e.target.value)}
                    placeholder="e.g. Shift lighting to golden dusk..."
                    className="flex-1 rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-1.5 text-xs text-[#F4F5F7]"
                  />
                  <button
                    type="button"
                    disabled={isEditingVideo || !editInstruction.trim()}
                    onClick={() => {
                      onOmniFollowUpEdit(editInstruction);
                      setEditInstruction('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isEditingVideo ? 'Updating...' : 'Apply'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Account Sync Footer */}
      {authReady && (
        <div className="px-5 py-3 border-t border-white/[0.08] bg-[#0B0D11]/60 flex items-center justify-between gap-3 shrink-0">
          {userEmail ? (
            <>
              <span className="text-xs text-[#8B93A7] truncate" title={userEmail}>
                {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <span className="text-xs text-[#8B93A7] truncate">
                Local workspace only
              </span>
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs font-medium text-[#60A5FA] hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In to Sync</span>
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
