import { useEffect, useState } from 'react';
import {
  AnimationStyleId,
  CaptionStyleConfig,
  ClipPlan,
  ClipProject,
  ExportState,
  PipelineProgress,
  SavedClipSummary,
  VisualEngine,
  VoiceName,
} from './types/clip';
import {
  ANIMATION_STYLES,
  DEFAULT_CAPTION_STYLE,
  SAMPLE_STAGE_PROJECT,
} from './utils/presets';
import {
  buildSynchronizedCues,
  generateSrtContent,
  measureAudioDuration,
  recomputeCueWords,
  recomputeCuesFromText,
} from './utils/captions';
import { exportClipToWebm } from './utils/webmExporter';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { ComposerPanel } from './components/ComposerPanel';
import { VideoStage } from './components/VideoStage';
import { CaptionStylePanel } from './components/CaptionStylePanel';
import { LibraryView } from './components/LibraryView';

const LIBRARY_STORAGE_KEY = 'clipforge_saved_library_v1';

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');

  // Composer inputs
  const [prompt, setPrompt] = useState(
    'Explain why 76% of deep-sea creatures create their own bioluminescent light in the midnight zone.'
  );
  const [animationStyle, setAnimationStyle] = useState<AnimationStyleId>('surreal-scifi');
  const [visualEngine, setVisualEngine] = useState<VisualEngine>('motion');
  const [durationSeconds, setDurationSeconds] = useState<6 | 10 | 15>(10);
  const [voiceName, setVoiceName] = useState<VoiceName>('Kore');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);

  // Active project & caption style
  const [project, setProject] = useState<ClipProject>(SAMPLE_STAGE_PROJECT);
  const [isSamplePreview, setIsSamplePreview] = useState(true);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleConfig>(DEFAULT_CAPTION_STYLE);

  // Pipeline & export states
  const [pipeline, setPipeline] = useState<PipelineProgress>({
    step: 'idle',
    planDone: false,
    videoDone: false,
    voiceDone: false,
  });
  const [isRegeneratingVoice, setIsRegeneratingVoice] = useState(false);
  const [isEditingVideo, setIsEditingVideo] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({
    status: 'idle',
    progress: 0,
  });

  // Saved library
  const [savedLibrary, setSavedLibrary] = useState<SavedClipSummary[]>(() => {
    try {
      const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedClipSummary[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(savedLibrary));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedLibrary]);

  const saveToLibrary = (clip: ClipProject, style: CaptionStyleConfig) => {
    const summary: SavedClipSummary = {
      id: clip.id,
      title: clip.title,
      prompt: clip.prompt,
      animationStyle: clip.animationStyle,
      visualEngine: clip.visualEngine,
      durationSeconds: clip.durationSeconds,
      voiceName: clip.voiceName,
      narrationScript: clip.narrationScript,
      segments: clip.segments,
      captionCues: clip.captionCues,
      captionStyle: style,
      createdAt: clip.createdAt,
    };
    setSavedLibrary((prev) => [summary, ...prev.filter((i) => i.id !== clip.id)].slice(0, 20));
  };

  const handleUploadVideoFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setUploadedVideoUrl(objectUrl);
    setVisualEngine('upload');
    setProject((prev) => ({
      ...prev,
      visualEngine: 'upload',
      videoDataUrl: objectUrl,
      interactionId: null,
    }));
  };

  const handleGenerateAll = async () => {
    if (!prompt.trim()) return;

    setPipeline({
      step: 'planning',
      planDone: false,
      videoDone: false,
      voiceDone: false,
    });

    try {
      const styleMeta = ANIMATION_STYLES.find((s) => s.id === animationStyle);

      // Step 1: Plan script, visual direction, and motion choreography
      const planResp = await fetch('/api/clip/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          animationStyle: styleMeta?.promptHint || animationStyle,
          durationSeconds,
        }),
      });
      const planData = (await planResp.json()) as {
        plan?: ClipPlan;
        error?: string;
        isPaidModelError?: boolean;
      };

      if (!planResp.ok || !planData.plan) {
        setPipeline({
          step: 'error',
          planDone: false,
          videoDone: false,
          voiceDone: false,
          errorMessage: planData.error || 'Failed to generate clip script and plan.',
          isPaidModelError: planData.isPaidModelError,
        });
        return;
      }

      const plan = planData.plan;
      const fullNarration = plan.segments.map((s) => s.narration.trim()).join(' ');

      setPipeline({
        step: 'generating-media',
        planDone: true,
        videoDone: visualEngine === 'motion' || (visualEngine === 'upload' && Boolean(uploadedVideoUrl)),
        voiceDone: false,
      });

      // Step 2: Generate Voiceover + (if Omni selected) Animated 9:16 Video
      const voicePromise = fetch('/api/clip/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fullNarration,
          voiceName,
          voiceStyle: plan.voiceStyle,
        }),
      }).then(async (r) => {
        const d = (await r.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
          isPaidModelError?: boolean;
        };
        if (!r.ok || !d.audioBase64) {
          throw Object.assign(new Error(d.error || 'Failed to synthesize voiceover.'), {
            isPaidModelError: d.isPaidModelError,
          });
        }
        return d;
      });

      const videoPromise =
        visualEngine === 'omni'
          ? fetch('/api/clip/video', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                visualPrompt: `${plan.visualPrompt}. ${styleMeta?.promptHint || ''}. Vertical 9:16 animated video, no text or subtitles.`,
                durationSeconds,
              }),
            }).then(async (r) => {
              const d = (await r.json()) as {
                videoBase64?: string;
                mimeType?: string;
                interactionId?: string | null;
                error?: string;
                isPaidModelError?: boolean;
              };
              if (!r.ok || !d.videoBase64) {
                throw Object.assign(
                  new Error(d.error || 'Failed to generate video with Gemini Omni.'),
                  { isPaidModelError: d.isPaidModelError }
                );
              }
              return d;
            })
          : Promise.resolve(null);

      const [voiceResult, videoResult] = await Promise.all([voicePromise, videoPromise]);

      setPipeline({
        step: 'syncing-captions',
        planDone: true,
        videoDone: true,
        voiceDone: true,
      });

      const audioUrl = base64ToBlobUrl(
        voiceResult.audioBase64!,
        voiceResult.mimeType || 'audio/wav'
      );
      const measuredDuration = await measureAudioDuration(audioUrl);
      const effectiveDuration = Math.max(2, measuredDuration || durationSeconds);

      let finalVideoUrl: string | null = null;
      let interactionId: string | null = null;

      if (visualEngine === 'omni' && videoResult?.videoBase64) {
        finalVideoUrl = base64ToBlobUrl(
          videoResult.videoBase64,
          videoResult.mimeType || 'video/mp4'
        );
        interactionId = videoResult.interactionId ?? null;
      } else if (visualEngine === 'upload' && uploadedVideoUrl) {
        finalVideoUrl = uploadedVideoUrl;
      }

      const syncedCues = buildSynchronizedCues(plan.segments, effectiveDuration);

      const newClip: ClipProject = {
        id: `clip-${Date.now()}`,
        prompt: prompt.trim(),
        title: plan.title,
        animationStyle,
        visualEngine,
        durationSeconds,
        visualPrompt: plan.visualPrompt,
        narrationScript: fullNarration,
        voiceName,
        voiceStyle: plan.voiceStyle,
        segments: plan.segments,
        captionCues: syncedCues,
        videoDataUrl: finalVideoUrl,
        interactionId,
        audioDataUrl: audioUrl,
        audioDuration: effectiveDuration,
        createdAt: new Date().toISOString(),
      };

      setProject(newClip);
      setIsSamplePreview(false);
      saveToLibrary(newClip, captionStyle);

      setPipeline({
        step: 'ready',
        planDone: true,
        videoDone: true,
        voiceDone: true,
      });
    } catch (err) {
      const e = err as { message?: string; isPaidModelError?: boolean };
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: e.message || 'An unexpected error occurred during generation.',
        isPaidModelError: Boolean(e.isPaidModelError),
      }));
    }
  };

  const handleScriptChange = (newScript: string) => {
    const duration = project.audioDuration || project.durationSeconds;
    const updatedCues = recomputeCuesFromText(newScript, duration);
    setProject((prev) => ({
      ...prev,
      narrationScript: newScript,
      captionCues: updatedCues,
    }));
  };

  const handleUpdateCueText = (cueId: string, newText: string) => {
    setProject((prev) => {
      const nextCues = prev.captionCues.map((c) =>
        c.id === cueId ? recomputeCueWords({ ...c, text: newText }) : c
      );
      return {
        ...prev,
        captionCues: nextCues,
        narrationScript: nextCues.map((c) => c.text.trim()).join(' '),
      };
    });
  };

  const handleRegenerateVoice = async () => {
    if (!project.narrationScript.trim()) return;
    setIsRegeneratingVoice(true);
    try {
      const resp = await fetch('/api/clip/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: project.narrationScript,
          voiceName,
          voiceStyle: project.voiceStyle,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voiceover regeneration failed.');
      }
      const audioUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      const measuredDuration = await measureAudioDuration(audioUrl);
      const nextCues = recomputeCuesFromText(project.narrationScript, measuredDuration);

      const updated: ClipProject = {
        ...project,
        voiceName,
        audioDataUrl: audioUrl,
        audioDuration: measuredDuration,
        captionCues: nextCues,
      };
      setProject(updated);
      setIsSamplePreview(false);
      saveToLibrary(updated, captionStyle);
    } catch (err) {
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: err instanceof Error ? err.message : 'Failed to regenerate voiceover.',
      }));
    } finally {
      setIsRegeneratingVoice(false);
    }
  };

  const handleOmniFollowUpEdit = async (instruction: string) => {
    if (!project.interactionId || !instruction.trim()) return;
    setIsEditingVideo(true);
    try {
      const resp = await fetch('/api/clip/video/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: project.interactionId,
          instruction: instruction.trim(),
          durationSeconds: project.durationSeconds,
        }),
      });
      const data = (await resp.json()) as {
        videoBase64?: string;
        mimeType?: string;
        interactionId?: string | null;
        error?: string;
      };
      if (!resp.ok || !data.videoBase64) {
        throw new Error(data.error || 'Failed to update video.');
      }
      const videoUrl = base64ToBlobUrl(data.videoBase64, data.mimeType || 'video/mp4');
      setProject((prev) => ({
        ...prev,
        videoDataUrl: videoUrl,
        interactionId: data.interactionId ?? prev.interactionId,
      }));
    } catch (err) {
      setPipeline((prev) => ({
        ...prev,
        step: 'error',
        errorMessage: err instanceof Error ? err.message : 'Failed to edit video.',
      }));
    } finally {
      setIsEditingVideo(false);
    }
  };

  const handleExportWebm = async () => {
    setExportState({ status: 'rendering', progress: 0 });
    try {
      const blob = await exportClipToWebm({
        duration: project.audioDuration || project.durationSeconds,
        videoUrl: project.videoDataUrl,
        audioUrl: project.audioDataUrl,
        segments: project.segments,
        cues: project.captionCues,
        styleConfig: captionStyle,
        visualEngine: project.visualEngine,
        onProgress: (pct) => {
          setExportState({ status: 'rendering', progress: pct });
        },
      });

      const url = URL.createObjectURL(blob);
      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'clipforge-9x16';
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      setExportState({ status: 'complete', progress: 100 });
      setTimeout(() => {
        setExportState({ status: 'idle', progress: 0 });
      }, 2000);
    } catch (err) {
      setExportState({
        status: 'error',
        progress: 0,
        errorMessage: err instanceof Error ? err.message : 'Failed to render WebM export.',
      });
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtContent(project.captionCues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'captions';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleDownloadWav = () => {
    if (!project.audioDataUrl) return;
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'voiceover';
    const a = document.createElement('a');
    a.href = project.audioDataUrl;
    a.download = `${slug}-voiceover.wav`;
    a.click();
  };

  const handleLoadFromLibrary = (item: SavedClipSummary) => {
    setPrompt(item.prompt);
    setAnimationStyle(item.animationStyle);
    setVisualEngine(item.visualEngine === 'omni' ? 'motion' : item.visualEngine);
    setDurationSeconds(item.durationSeconds);
    setVoiceName(item.voiceName);
    setCaptionStyle(item.captionStyle);
    setProject({
      id: item.id,
      prompt: item.prompt,
      title: item.title,
      animationStyle: item.animationStyle,
      visualEngine: 'motion',
      durationSeconds: item.durationSeconds,
      visualPrompt: '',
      narrationScript: item.narrationScript,
      voiceName: item.voiceName,
      voiceStyle: 'Clear storyteller',
      segments: item.segments,
      captionCues: item.captionCues,
      videoDataUrl: null,
      interactionId: null,
      audioDataUrl: null,
      audioDuration: item.durationSeconds,
      createdAt: item.createdAt,
    });
    setIsSamplePreview(false);
    setActiveTab('studio');
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B0D11] text-[#F4F5F7]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportWebm={handleExportWebm}
        isExporting={exportState.status === 'rendering'}
        exportProgress={exportState.progress}
        hasActiveClip={project.captionCues.length > 0}
        savedCount={savedLibrary.length}
      />

      {activeTab === 'library' ? (
        <LibraryView
          items={savedLibrary}
          onLoadClip={handleLoadFromLibrary}
          onDeleteClip={(id) =>
            setSavedLibrary((prev) => prev.filter((item) => item.id !== id))
          }
          onGoToStudio={() => setActiveTab('studio')}
        />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          {activeTab === 'studio' && (
            <ComposerPanel
              prompt={prompt}
              onPromptChange={setPrompt}
              animationStyle={animationStyle}
              onAnimationStyleChange={setAnimationStyle}
              visualEngine={visualEngine}
              onVisualEngineChange={setVisualEngine}
              durationSeconds={durationSeconds}
              onDurationChange={setDurationSeconds}
              voiceName={voiceName}
              onVoiceNameChange={setVoiceName}
              pipeline={pipeline}
              onGenerateAll={handleGenerateAll}
              project={project}
              isSamplePreview={isSamplePreview}
              onScriptChange={handleScriptChange}
              onRegenerateVoice={handleRegenerateVoice}
              isRegeneratingVoice={isRegeneratingVoice}
              onUpdateCueText={handleUpdateCueText}
              onUploadVideoFile={handleUploadVideoFile}
              onOmniFollowUpEdit={handleOmniFollowUpEdit}
              isEditingVideo={isEditingVideo}
            />
          )}

          <VideoStage
            project={project}
            captionStyle={captionStyle}
            isSamplePreview={isSamplePreview}
          />

          <CaptionStylePanel
            captionStyle={captionStyle}
            onChangeStyle={setCaptionStyle}
            project={project}
            exportState={exportState}
            onExportWebm={handleExportWebm}
            onDownloadSrt={handleDownloadSrt}
            onDownloadWav={handleDownloadWav}
          />
        </div>
      )}
    </div>
  );
}
