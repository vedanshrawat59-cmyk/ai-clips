import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Film,
  Loader2,
  RefreshCw,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  AnimationStyleId,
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
  animationStyle: AnimationStyleId;
  onAnimationStyleChange: (style: AnimationStyleId) => void;
  visualEngine: VisualEngine;
  onVisualEngineChange: (engine: VisualEngine) => void;
  durationSeconds: 6 | 10 | 15;
  onDurationChange: (dur: 6 | 10 | 15) => void;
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
}

export const ComposerPanel: React.FC<ComposerPanelProps> = ({
  prompt,
  onPromptChange,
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
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'setup' | 'script'>('setup');
  const [editInstruction, setEditInstruction] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <aside className="w-full lg:w-[400px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] flex flex-col overflow-hidden">
      {/* Sub-navigation between Prompt Setup and Script/Cue Editor */}
      <div className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-4">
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

        <span className="text-xs font-mono text-[#8B93A7] whitespace-nowrap shrink-0">
          9:16 · {durationSeconds}s
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {activeSubTab === 'setup' ? (
          <>
            {/* Prompt Input */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="clip-prompt"
                  className="text-xs font-semibold text-[#F4F5F7]"
                >
                  Clip Prompt
                </label>
                <span className="text-xs text-[#8B93A7]">
                  Auto-writes script, voice &amp; captions
                </span>
              </div>
              <textarea
                id="clip-prompt"
                rows={3}
                value={prompt}
                onChange={(e) => onPromptChange(e.target.value)}
                placeholder="Describe your vertical clip idea, topic, or visual story..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6378] resize-none transition-colors"
              />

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
                <span className="text-xs text-[#8B93A7]">9:16 Vertical Output</span>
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
                    Beat-synced animated 9:16 motion canvas driven by Gemini 4 Hydrogen scene direction.
                  </p>
                </button>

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

            {/* Duration & Voiceover */}
            <div className="pt-4 border-t border-white/[0.06] grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F4F5F7] mb-2">
                  Clip Duration
                </label>
                <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
                  {([6, 10, 15] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onDurationChange(sec)}
                      className={`flex-1 py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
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
                <label
                  htmlFor="voice-select"
                  className="block text-xs font-semibold text-[#F4F5F7] mb-2"
                >
                  AI Voiceover
                </label>
                <select
                  id="voice-select"
                  value={voiceName}
                  onChange={(e) => onVoiceNameChange(e.target.value as VoiceName)}
                  className="w-full h-[36px] rounded-lg bg-[#0B0D11] border border-white/[0.08] focus:border-[#3B82F6] focus:outline-none px-2.5 text-xs text-[#F4F5F7] cursor-pointer"
                >
                  {VOICE_PERSONAS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.tone}
                    </option>
                  ))}
                </select>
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
                      ? 'Gemini Omni 9:16 Video'
                      : visualEngine === 'upload'
                      ? 'Uploaded Base Clip'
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
    </aside>
  );
};
