import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Download,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Scissors,
  Share2,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AspectRatio,
  CaptionStyleConfig,
  ClipProject,
  ClipSegment,
  GroundingSource,
  ViralClipCandidate,
  VoiceName,
} from '../types/clip';
import { buildSynchronizedCues, formatTimecode, measureAudioDuration } from '../utils/captions';
import { exportClipToWebm } from '../utils/webmExporter';

interface ClippingWorkspaceProps {
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  voiceName: VoiceName;
  captionStyle: CaptionStyleConfig;
  onOpenClipInStudio: (clip: ClipProject) => void;
  onSaveClipsToHistory: (clips: ClipProject[]) => void;
  onSaveBlobToGallery: (blob: Blob, filename: string, title: string) => Promise<'shared' | 'downloaded'>;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected video file.'));
    reader.readAsDataURL(file);
  });
}

function measureVideoDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.preload = 'metadata';
    vid.src = objectUrl;
    vid.onloadedmetadata = () => {
      const dur = Number.isFinite(vid.duration) ? vid.duration : 30;
      resolve(Math.max(10, Math.round(dur)));
    };
    vid.onerror = () => resolve(30);
  });
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export const ClippingWorkspace: React.FC<ClippingWorkspaceProps> = ({
  aspectRatio,
  onAspectRatioChange,
  voiceName,
  captionStyle,
  onOpenClipInStudio,
  onSaveClipsToHistory,
  onSaveBlobToGallery,
}) => {
  const [inputMode, setInputMode] = useState<'url' | 'upload'>('url');
  const [sourceUrl, setSourceUrl] = useState('');
  const [contextHint, setContextHint] = useState('');
  const [clipCount, setClipCount] = useState<number>(3);
  const [clipDuration, setClipDuration] = useState<number>(30);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [uploadedDuration, setUploadedDuration] = useState<number>(0);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceTitle, setSourceTitle] = useState<string>('');
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [candidates, setCandidates] = useState<ViralClipCandidate[]>([]);
  const [builtProjects, setBuiltProjects] = useState<Record<string, ClipProject>>({});
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const objectUrl = URL.createObjectURL(file);
    const dur = await measureVideoDuration(objectUrl);
    setUploadedFile(file);
    setUploadedVideoUrl(objectUrl);
    setUploadedDuration(dur);
  };

  const buildClipProjectFromCandidate = (
    cand: ViralClipCandidate,
    resolvedSourceUrl: string,
    localVideoUrl: string | null,
    audioUrl: string | null,
    measuredDuration: number
  ): ClipProject => {
    const startSec = Math.max(0, Number(cand.startTime || 0));
    const endSec = Math.max(startSec + 5, Number(cand.endTime || startSec + clipDuration));
    const span = Math.min(60, Math.max(10, Math.round(endSec - startSec) || clipDuration));
    const effectiveDur = audioUrl ? Math.max(10, measuredDuration) : span;
    const segments: ClipSegment[] =
      Array.isArray(cand.segments) && cand.segments.length > 0
        ? cand.segments
        : [
            {
              narration: cand.narration,
              sceneVisual: {
                bgStart: '#0B0D11',
                bgEnd: '#172554',
                accent: '#3B82F6',
                motionType: 'aurora-wave',
                motif: cand.hookType || 'Viral Hook',
                intensity: 8,
              },
            },
          ];

    const cues = buildSynchronizedCues(segments, effectiveDur);
    return {
      id: cand.id,
      clipKind: 'clipping',
      prompt: resolvedSourceUrl
        ? `Clipped from ${resolvedSourceUrl}: ${cand.title}`
        : `Clipped from uploaded video: ${cand.title}`,
      title: cand.title,
      aspectRatio,
      animationStyle: 'motion-graphics',
      visualEngine: localVideoUrl ? 'upload' : 'motion',
      durationSeconds: span,
      visualPrompt: cand.reason,
      narrationScript: cand.narration || segments.map((s) => s.narration).join(' '),
      voiceName,
      voiceStyle: 'Crisp high-retention viral narrator',
      segments,
      captionCues: cues,
      videoDataUrl: localVideoUrl,
      backdropImageUrl: null,
      interactionId: null,
      audioDataUrl: audioUrl,
      audioDuration: effectiveDur,
      musicDataUrl: null,
      musicTitle: null,
      locationLabel: '',
      sourceUrl: resolvedSourceUrl,
      sourceStartSec: localVideoUrl ? startSec : 0,
      sourceEndSec: localVideoUrl ? endSec : 0,
      hookReason: `${cand.hookType}: ${cand.reason}`.slice(0, 500),
      groundingSources: [],
      createdAt: new Date().toISOString(),
    };
  };

  const handleAnalyze = async () => {
    setError(null);
    setExportNote(null);

    if (inputMode === 'url' && !sourceUrl.trim()) {
      setError('Paste a YouTube or Instagram video link first.');
      return;
    }
    if (inputMode === 'upload' && !uploadedFile) {
      setError('Choose a video file from your device/album first.');
      return;
    }

    setIsAnalyzing(true);
    try {
      let bodyPayload: Record<string, unknown>;
      if (inputMode === 'upload' && uploadedFile) {
        if (uploadedFile.size > 44 * 1024 * 1024) {
          throw new Error('Please choose a video file under 44 MB for AI upload analysis.');
        }
        const base64 = await fileToBase64(uploadedFile);
        bodyPayload = {
          mode: 'upload',
          videoBase64: base64,
          videoMimeType: uploadedFile.type || 'video/mp4',
          videoDurationSeconds: uploadedDuration || clipDuration,
          clipCount,
          clipDuration,
          aspectRatio,
          contextHint: contextHint.trim(),
        };
      } else {
        bodyPayload = {
          mode: 'url',
          sourceUrl: sourceUrl.trim(),
          clipCount,
          clipDuration,
          aspectRatio,
          contextHint: contextHint.trim(),
        };
      }

      const resp = await fetch('/api/clipping/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json()) as {
        sourceTitle?: string;
        clips?: Array<{
          title?: string;
          startTime?: number;
          endTime?: number;
          hookType?: string;
          reason?: string;
          narration?: string;
          segments?: ClipSegment[];
        }>;
        groundingSources?: GroundingSource[];
        error?: string;
      };

      if (!resp.ok || !Array.isArray(data.clips) || data.clips.length === 0) {
        throw new Error(data.error || 'Could not extract viral hook moments.');
      }

      const normalized: ViralClipCandidate[] = data.clips.map((c, idx) => {
        const start = Math.max(0, Number(c.startTime ?? idx * clipDuration));
        const rawEnd = Number(c.endTime ?? start + clipDuration);
        const end = rawEnd > start ? rawEnd : start + clipDuration;
        return {
          id: `vclip-${Date.now()}-${idx}`,
          title: String(c.title || `Viral Hook #${idx + 1}`).slice(0, 150),
          startTime: start,
          endTime: end,
          durationSeconds: Math.min(60, Math.max(10, Math.round(end - start) || clipDuration)),
          hookType: String(c.hookType || 'Viral Hook'),
          reason: String(c.reason || 'Strong opening curiosity hook'),
          narration: String(c.narration || ''),
          segments: Array.isArray(c.segments) ? c.segments : [],
        };
      });

      setSourceTitle(data.sourceTitle || 'Extracted Viral Moments');
      setGroundingSources(data.groundingSources || []);
      setCandidates(normalized);

      const resolvedUrl = inputMode === 'url' ? sourceUrl.trim() : '';
      const createdMap: Record<string, ClipProject> = {};
      const createdList: ClipProject[] = [];

      for (const cand of normalized) {
        const proj = buildClipProjectFromCandidate(
          cand,
          resolvedUrl,
          uploadedVideoUrl,
          null,
          cand.durationSeconds
        );
        proj.groundingSources = data.groundingSources || [];
        createdMap[cand.id] = proj;
        createdList.push(proj);
      }

      setBuiltProjects(createdMap);
      onSaveClipsToHistory(createdList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze video.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const ensureVoiceForClip = async (proj: ClipProject): Promise<ClipProject> => {
    if (proj.audioDataUrl || proj.visualEngine === 'upload') {
      return proj;
    }
    try {
      const voiceResp = await fetch('/api/clip/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: proj.narrationScript,
          voiceName,
          voiceStyle: proj.voiceStyle,
        }),
      });
      const vData = (await voiceResp.json()) as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (voiceResp.ok && vData.audioBase64) {
        const audioUrl = base64ToBlobUrl(vData.audioBase64, vData.mimeType || 'audio/wav');
        const measured = await measureAudioDuration(audioUrl);
        const eff = Math.max(10, measured || proj.durationSeconds);
        const updated: ClipProject = {
          ...proj,
          audioDataUrl: audioUrl,
          audioDuration: eff,
          captionCues: buildSynchronizedCues(proj.segments, eff),
        };
        setBuiltProjects((prev) => ({ ...prev, [proj.id]: updated }));
        return updated;
      }
    } catch {
      // Proceed gracefully with captions-only export if voice synthesis is unavailable
    }
    return proj;
  };

  const handleOpenCandidateInStudio = async (cand: ViralClipCandidate) => {
    const existing = builtProjects[cand.id];
    if (!existing) return;
    const readyProj = await ensureVoiceForClip(existing);
    onOpenClipInStudio(readyProj);
  };

  const handleDirectGalleryExport = async (cand: ViralClipCandidate) => {
    const existing = builtProjects[cand.id];
    if (!existing) return;
    setExportingId(cand.id);
    setExportNote(null);
    try {
      const readyProj = await ensureVoiceForClip(existing);
      const blob = await exportClipToWebm({
        duration: readyProj.audioDuration || readyProj.durationSeconds,
        aspectRatio: readyProj.aspectRatio,
        videoUrl: readyProj.videoDataUrl,
        backdropImageUrl: readyProj.backdropImageUrl,
        audioUrl: readyProj.audioDataUrl,
        musicUrl: readyProj.musicDataUrl,
        segments: readyProj.segments,
        cues: readyProj.captionCues,
        styleConfig: captionStyle,
        visualEngine: readyProj.visualEngine,
        sourceStartSec: readyProj.sourceStartSec,
        sourceEndSec: readyProj.sourceEndSec,
        onProgress: () => {},
      });
      const slug = readyProj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'viral-clip';
      const filename = `${slug}-${readyProj.aspectRatio.replace(':', 'x')}.webm`;
      const outcome = await onSaveBlobToGallery(blob, filename, readyProj.title);
      setExportNote(
        outcome === 'shared'
          ? `Opened system share sheet for "${readyProj.title}" to save to your device gallery.`
          : `Saved "${filename}" to your device downloads / gallery folder.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export clip.');
    } finally {
      setExportingId(null);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto px-6 py-7 bg-[#0B0D11]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
          <div>
            <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
              AI Viral Clipping Studio
            </h1>
            <p className="text-sm text-[#8B93A7] mt-1">
              Paste a YouTube or Instagram link, or upload a video from your album to extract 10–60s viral hook moments with captions.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#13161D] rounded-lg border border-white/[0.08] shrink-0 self-start">
            {(['9:16', '16:9'] as AspectRatio[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => onAspectRatioChange(ratio)}
                className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer ${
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Configuration Panel */}
          <section className="lg:col-span-5 rounded-2xl bg-[#13161D] border border-white/[0.08] p-5 space-y-5">
            {/* Source Switcher: Link vs Album Upload */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0D11] rounded-xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setInputMode('url')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  inputMode === 'url'
                    ? 'bg-[#1B1F29] text-[#F4F5F7]'
                    : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>YouTube / IG Link</span>
              </button>
              <button
                type="button"
                onClick={() => setInputMode('upload')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  inputMode === 'upload'
                    ? 'bg-[#1B1F29] text-[#F4F5F7]'
                    : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload from Album</span>
              </button>
            </div>

            {inputMode === 'url' ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="clipping-url-input"
                    className="block text-xs font-semibold text-[#F4F5F7] mb-1.5"
                  >
                    YouTube or Instagram Video URL
                  </label>
                  <input
                    id="clipping-url-input"
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://www.instagram.com/reel/..."
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#5B6378]"
                  />
                </div>

                {/* Optional local video attachment for frame-accurate slicing */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F5F7]">
                      {uploadedFile ? uploadedFile.name : 'Optional: Attach local video file'}
                    </div>
                    <div className="text-[11px] text-[#8B93A7] mt-0.5">
                      Attach a saved copy to slice exact video frames directly on canvas.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-[#1B1F29] hover:bg-[#252B3B] text-xs font-medium text-[#F4F5F7] border border-white/[0.08] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {uploadedFile ? 'Replace' : 'Browse'}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                  Upload Video from Device / Album
                </label>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl bg-[#0B0D11] border border-dashed border-white/[0.18] hover:border-[#3B82F6] p-6 text-center transition-colors cursor-pointer"
                >
                  <Film className="w-6 h-6 text-[#60A5FA] mx-auto mb-2" />
                  <div className="text-xs font-semibold text-[#F4F5F7]">
                    {uploadedFile
                      ? `${uploadedFile.name} (${uploadedDuration}s)`
                      : 'Select MP4, WebM, or MOV from your album'}
                  </div>
                  <div className="text-[11px] text-[#8B93A7] mt-1">
                    AI scans audio &amp; video frames for peak hook timestamps (max 44 MB)
                  </div>
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="hidden"
            />

            {/* Optional Focus Topic / Niche Hint */}
            <div>
              <label
                htmlFor="clipping-focus-hint"
                className="block text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                Hook Angle / Topic Focus (Optional)
              </label>
              <input
                id="clipping-focus-hint"
                type="text"
                value={contextHint}
                onChange={(e) => setContextHint(e.target.value)}
                placeholder="e.g. Controversial takes, actionable tutorials, funny reactions..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2 text-xs text-[#F4F5F7] placeholder:text-[#5B6378]"
              />
            </div>

            {/* Number of Clips Selector */}
            <div className="pt-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#F4F5F7]">Number of Clips</span>
                <span className="text-xs font-mono text-[#60A5FA] tabular-nums">
                  {clipCount} {clipCount === 1 ? 'clip' : 'clips'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setClipCount(num)}
                    className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                      clipCount === num
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Duration Selector (10s - 60s) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#F4F5F7]">Clip Duration (10–60s)</span>
                <span className="text-xs font-mono text-[#60A5FA] tabular-nums">
                  {clipDuration}s each
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
                {[10, 15, 30, 45, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setClipDuration(sec)}
                    className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                      clipDuration === sec
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={isAnalyzing}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Finding Viral Hook Moments...</span>
                </>
              ) : (
                <>
                  <Scissors className="w-4 h-4" />
                  <span>Find {clipCount} Viral {clipDuration}s Clips</span>
                </>
              )}
            </button>
          </section>

          {/* Right Results Panel */}
          <section className="lg:col-span-7 space-y-4">
            {exportNote && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-4 py-3 text-xs text-emerald-300">
                {exportNote}
              </div>
            )}

            {candidates.length === 0 ? (
              <div className="rounded-2xl bg-[#13161D] border border-white/[0.08] p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#0B0D11] border border-white/[0.08] flex items-center justify-center mx-auto mb-4 text-[#60A5FA]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Ready to Extract Viral Clips
                </h2>
                <p className="text-sm text-[#8B93A7] mt-1.5 max-w-md mx-auto">
                  Paste any YouTube or Instagram video URL or upload a clip from your gallery. AI identifies the highest-retention hooks, times synced captions, and saves every clip into your Clipping History.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                      {sourceTitle}
                    </h2>
                    <p className="text-xs text-[#8B93A7] mt-0.5">
                      {candidates.length} viral moments detected · Auto-saved to Clipping History · Active caption font: {captionStyle.fontFamily}
                    </p>
                  </div>
                </div>

                {groundingSources.length > 0 && (
                  <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-3 flex flex-wrap gap-3">
                    {groundingSources.slice(0, 4).map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#60A5FA] hover:underline"
                      >
                        <span className="truncate max-w-[200px]">{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-white/[0.08] rounded-2xl bg-[#13161D] border border-white/[0.08] overflow-hidden">
                  {candidates.map((cand, index) => {
                    const isExportingThis = exportingId === cand.id;
                    return (
                      <div key={cand.id} className="p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#8B93A7] tabular-nums">
                              <span className="text-[#60A5FA] font-semibold">
                                CLIP {String(index + 1).padStart(2, '0')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {formatTimecode(cand.startTime)} → {formatTimecode(cand.endTime)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{cand.durationSeconds}s</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#F4F5F7]">{cand.hookType}</span>
                            </div>
                            <h3 className="font-display text-sm font-bold text-[#F4F5F7]">
                              {cand.title}
                            </h3>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleDirectGalleryExport(cand)}
                              disabled={Boolean(exportingId)}
                              className="px-3 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
                            >
                              {isExportingThis ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Rendering...</span>
                                </>
                              ) : (
                                <>
                                  <Share2 className="w-3.5 h-3.5 text-[#60A5FA]" />
                                  <span>Save to Gallery</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleOpenCandidateInStudio(cand)}
                              disabled={Boolean(exportingId)}
                              className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <span>Edit Captions</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="text-xs text-[#9BA3B8] leading-relaxed">
                          <span className="text-[#F4F5F7] font-medium">Why it hooks: </span>
                          {cand.reason}
                        </p>

                        {cand.narration && (
                          <div className="rounded-xl bg-[#0B0D11] border border-white/[0.06] px-3.5 py-2.5 text-xs text-[#D1D5E0] leading-relaxed">
                            “{cand.narration}”
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
};
