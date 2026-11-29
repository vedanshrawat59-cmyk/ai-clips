import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Download,
  ExternalLink,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { AspectRatio, GroundingSource } from '../types/clip';
import { ThreeDStudio } from './ThreeDStudio';

type VisualSubMode = '3d' | 'image' | 'video';

interface VisualsWorkspaceProps {
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onSendImageToClip: (dataUrl: string, titleHint: string, ratio: AspectRatio) => void;
  onSendVideoToClip: (
    videoDataUrl: string,
    interactionId: string | null,
    promptHint: string,
    ratio: AspectRatio
  ) => void;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const VisualsWorkspace: React.FC<VisualsWorkspaceProps> = ({
  aspectRatio,
  onAspectRatioChange,
  onSendImageToClip,
  onSendVideoToClip,
}) => {
  const [subMode, setSubMode] = useState<VisualSubMode>('3d');

  // Nano Banana 2.1 Image Studio state
  const [imgPrompt, setImgPrompt] = useState(
    'Atmospheric neon Tokyo alleyway after rainfall, reflective wet asphalt, cinematic depth of field, zero text.'
  );
  const [imgRatio, setImgRatio] = useState<'9:16' | '16:9' | '1:1'>(aspectRatio);
  const [imgSize, setImgSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [imgSearchGrounding, setImgSearchGrounding] = useState(false);
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [imgSources, setImgSources] = useState<GroundingSource[]>([]);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  // Omni Video Lab state (Text-to-Video & Image-to-Video)
  const [vidMode, setVidMode] = useState<'text' | 'animate'>('text');
  const [vidPrompt, setVidPrompt] = useState(
    'Smooth slow-motion camera glide over glowing deep-sea coral reefs with bioluminescent particles.'
  );
  const [vidDuration, setVidDuration] = useState<6 | 10 | 15>(6);
  const [animateSeedDataUrl, setAnimateSeedDataUrl] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [vidInteractionId, setVidInteractionId] = useState<string | null>(null);
  const [vidEditPrompt, setVidEditPrompt] = useState('');
  const [vidLoading, setVidLoading] = useState(false);
  const [vidError, setVidError] = useState<string | null>(null);
  const vidImageRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setImgRatio(aspectRatio);
  }, [aspectRatio]);

  const handleImageSubmit = async () => {
    if (!imgPrompt.trim()) return;
    setImgLoading(true);
    setImgError(null);
    setImgSources([]);

    try {
      const endpoint = sourceImageDataUrl ? '/api/image/edit' : '/api/image/generate';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imgPrompt.trim(),
          aspectRatio: imgRatio,
          imageSize: imgSize,
          useSearchGrounding: imgSearchGrounding,
          imageBase64: sourceImageDataUrl || undefined,
        }),
      });
      const data = (await resp.json()) as {
        imageBase64?: string;
        mimeType?: string;
        sources?: GroundingSource[];
        error?: string;
      };
      if (!resp.ok || !data.imageBase64) {
        throw new Error(data.error || 'Image generation failed.');
      }
      const dataUrl = `data:${data.mimeType || 'image/png'};base64,${data.imageBase64}`;
      setGeneratedImageUrl(dataUrl);
      if (data.sources) setImgSources(data.sources);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Unexpected error generating image.');
    } finally {
      setImgLoading(false);
    }
  };

  const handleVideoGenerateOrAnimate = async () => {
    if (vidMode === 'animate' && !animateSeedDataUrl) {
      setVidError('Select or capture a starting frame image to animate.');
      return;
    }
    if (!vidPrompt.trim() && vidMode === 'text') return;

    setVidLoading(true);
    setVidError(null);

    try {
      const endpoint =
        vidMode === 'animate' ? '/api/clip/video/animate' : '/api/clip/video';
      const payload =
        vidMode === 'animate'
          ? {
              imageBase64: animateSeedDataUrl,
              visualPrompt: vidPrompt.trim(),
              durationSeconds: vidDuration,
              aspectRatio,
            }
          : {
              visualPrompt: vidPrompt.trim(),
              durationSeconds: vidDuration,
              aspectRatio,
            };

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as {
        videoBase64?: string;
        mimeType?: string;
        interactionId?: string | null;
        error?: string;
      };
      if (!resp.ok || !data.videoBase64) {
        throw new Error(data.error || 'Video generation failed.');
      }
      const blobUrl = base64ToBlobUrl(data.videoBase64, data.mimeType || 'video/mp4');
      setGeneratedVideoUrl(blobUrl);
      setVidInteractionId(data.interactionId ?? null);
    } catch (err) {
      setVidError(err instanceof Error ? err.message : 'Unexpected error generating video.');
    } finally {
      setVidLoading(false);
    }
  };

  const handleVideoFollowUpEdit = async () => {
    if (!vidInteractionId || !vidEditPrompt.trim()) return;
    setVidLoading(true);
    setVidError(null);
    try {
      const resp = await fetch('/api/clip/video/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: vidInteractionId,
          instruction: vidEditPrompt.trim(),
          durationSeconds: vidDuration,
          aspectRatio,
        }),
      });
      const data = (await resp.json()) as {
        videoBase64?: string;
        mimeType?: string;
        interactionId?: string | null;
        error?: string;
      };
      if (!resp.ok || !data.videoBase64) {
        throw new Error(data.error || 'Failed to update generated video.');
      }
      setGeneratedVideoUrl(base64ToBlobUrl(data.videoBase64, data.mimeType || 'video/mp4'));
      setVidInteractionId(data.interactionId ?? vidInteractionId);
      setVidEditPrompt('');
    } catch (err) {
      setVidError(err instanceof Error ? err.message : 'Video follow-up edit failed.');
    } finally {
      setVidLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0B0D11] overflow-hidden">
      {/* Compact Workspace Sub-Mode Bar */}
      <div className="px-6 py-2.5 border-b border-white/[0.08] bg-[#13161D] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setSubMode('3d')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              subMode === '3d' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>3D Scene Studio</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('image')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              subMode === 'image' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Image Lab (Nano Banana 2.1)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('video')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              subMode === 'video' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Omni Video &amp; Animate</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-[#8B93A7]">Studio Ratio:</span>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
            {(['9:16', '16:9'] as AspectRatio[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onAspectRatioChange(r)}
                className={`px-2.5 py-1 font-mono rounded-md transition-colors cursor-pointer ${
                  aspectRatio === r ? 'bg-[#2563EB] text-white' : 'text-[#8B93A7] hover:text-white'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      {subMode === '3d' && (
        <ThreeDStudio
          aspectRatio={aspectRatio}
          onAspectRatioChange={onAspectRatioChange}
          onSendBackdropToClip={onSendImageToClip}
          onSendBackdropToAnimate={(url, titleHint, ratio) => {
            setAnimateSeedDataUrl(url);
            setVidMode('animate');
            setVidPrompt(
              `Slow dramatic camera dolly orbiting the ${titleHint} with soft volumetric lighting.`
            );
            onAspectRatioChange(ratio);
            setSubMode('video');
          }}
        />
      )}

      {subMode === 'image' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <aside className="w-full lg:w-[400px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] p-5 overflow-y-auto space-y-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
                Create &amp; Edit Images
              </h2>
              <p className="text-xs text-[#8B93A7] mt-1">
                Powered by <span className="font-mono text-[#A3ACBE]">gemini-nano-banana-2.1</span>. Generate from text or edit an uploaded reference frame.
              </p>
            </div>

            <div>
              <label htmlFor="nb-prompt" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                {sourceImageDataUrl ? 'Edit Instruction' : 'Image Prompt'}
              </label>
              <textarea
                id="nb-prompt"
                rows={4}
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder="Describe your scene or edit instruction..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
              />
            </div>

            {/* Optional Source Image for Editing */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-[#F4F5F7]">
                  Reference / Base Image (Optional)
                </span>
                {sourceImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setSourceImageDataUrl(null)}
                    className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                ref={imgFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const dataUrl = await readFileAsDataUrl(file);
                    setSourceImageDataUrl(dataUrl);
                  }
                }}
                className="hidden"
              />
              {sourceImageDataUrl ? (
                <div className="rounded-xl overflow-hidden border border-white/[0.1] bg-[#0B0D11] p-2 flex items-center gap-3">
                  <img
                    src={sourceImageDataUrl}
                    alt="Edit source"
                    className="w-14 h-14 object-cover rounded-lg"
                  />
                  <div className="text-xs text-[#A3ACBE]">
                    <div className="font-medium text-[#F4F5F7]">Editing mode active</div>
                    <div>Prompt will modify this image.</div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imgFileRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-dashed border-white/[0.16] text-xs text-[#A3ACBE] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image to Edit</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                  Aspect Ratio
                </label>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
                  {(['9:16', '16:9', '1:1'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setImgRatio(r)}
                      className={`flex-1 py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                        imgRatio === r ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                  Resolution
                </label>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
                  {(['1K', '2K', '4K'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setImgSize(sz)}
                      className={`flex-1 py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                        imgSize === sz ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/[0.08] cursor-pointer">
              <div className="flex items-center gap-2 text-xs text-[#F4F5F7]">
                <Globe className="w-4 h-4 text-[#60A5FA]" />
                <span>Ground with Google Search &amp; Image Search</span>
              </div>
              <input
                type="checkbox"
                checked={imgSearchGrounding}
                onChange={(e) => setImgSearchGrounding(e.target.checked)}
                className="accent-[#2563EB]"
              />
            </label>

            <button
              type="button"
              onClick={handleImageSubmit}
              disabled={imgLoading || !imgPrompt.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {imgLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{sourceImageDataUrl ? 'Editing Image...' : 'Generating Image...'}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>{sourceImageDataUrl ? 'Apply Image Edit' : 'Generate Image'}</span>
                </>
              )}
            </button>

            {imgError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{imgError}</span>
              </div>
            )}
          </aside>

          <section className="flex-1 p-6 flex flex-col items-center justify-center overflow-y-auto">
            {generatedImageUrl ? (
              <div className="max-w-xl w-full space-y-4 flex flex-col items-center">
                <img
                  src={generatedImageUrl}
                  alt="Generated with Nano Banana 2.1"
                  className="max-h-[540px] w-auto rounded-2xl border border-white/[0.12] shadow-2xl"
                />
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceImageDataUrl(generatedImageUrl);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] cursor-pointer"
                  >
                    Use as Edit Base
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAnimateSeedDataUrl(generatedImageUrl);
                      setVidMode('animate');
                      setSubMode('video');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-[#60A5FA]" />
                    <span>Animate into Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendImageToClip(
                        generatedImageUrl,
                        imgPrompt.slice(0, 48),
                        imgRatio === '16:9' ? '16:9' : '9:16'
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Use as Clip Backdrop</span>
                  </button>
                  <a
                    href={generatedImageUrl}
                    download="clipforge-image.png"
                    className="px-3.5 py-2 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG</span>
                  </a>
                </div>
                {imgSources.length > 0 && (
                  <div className="w-full rounded-xl bg-[#13161D] border border-white/[0.08] p-3 text-xs space-y-1">
                    <div className="font-semibold text-[#F4F5F7]">Grounded Search References</div>
                    <div className="flex flex-wrap gap-2">
                      {imgSources.map((s) => (
                        <a
                          key={s.uri}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                        >
                          <span>{s.title}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center max-w-sm space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#13161D] border border-white/[0.08] flex items-center justify-center mx-auto text-[#8B93A7]">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Nano Banana 2.1 Image Studio
                </h3>
                <p className="text-xs text-[#8B93A7]">
                  Create high-resolution artwork or edit uploaded frames, then animate them in Omni or send directly to Clip Studio.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {subMode === 'video' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <aside className="w-full lg:w-[400px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] p-5 overflow-y-auto space-y-5">
            <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setVidMode('text')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  vidMode === 'text' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7]'
                }`}
              >
                Text to Video
              </button>
              <button
                type="button"
                onClick={() => setVidMode('animate')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  vidMode === 'animate' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7]'
                }`}
              >
                Animate Image
              </button>
            </div>

            {vidMode === 'animate' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-[#F4F5F7]">Starting Frame Image</span>
                  {animateSeedDataUrl && (
                    <button
                      type="button"
                      onClick={() => setAnimateSeedDataUrl(null)}
                      className="text-xs text-rose-400 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  ref={vidImageRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setAnimateSeedDataUrl(await readFileAsDataUrl(file));
                  }}
                  className="hidden"
                />
                {animateSeedDataUrl ? (
                  <div className="rounded-xl overflow-hidden border border-white/[0.1] bg-[#0B0D11] p-2 flex items-center gap-3">
                    <img
                      src={animateSeedDataUrl}
                      alt="Start frame"
                      className="w-16 h-16 object-cover rounded-lg"
                    />
                    <div className="text-xs text-[#A3ACBE]">
                      Ready to animate into {aspectRatio} 720p video via <span className="font-mono">gemini-omni-1.2-flash</span>.
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => vidImageRef.current?.click()}
                    className="w-full py-3 px-3 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-dashed border-white/[0.16] text-xs text-[#A3ACBE] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Starting Frame Image</span>
                  </button>
                )}
              </div>
            )}

            <div>
              <label htmlFor="omni-vid-prompt" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                {vidMode === 'animate' ? 'Motion & Camera Direction' : 'Video Scene Prompt'}
              </label>
              <textarea
                id="omni-vid-prompt"
                rows={4}
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                placeholder="Describe camera movement, lighting, and subject motion..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Duration &amp; Aspect Ratio ({aspectRatio})
              </label>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
                {([6, 10, 15] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setVidDuration(sec)}
                    className={`flex-1 py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                      vidDuration === sec ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleVideoGenerateOrAnimate}
              disabled={vidLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {vidLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing {aspectRatio} Video...</span>
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  <span>{vidMode === 'animate' ? 'Animate Image to Video' : 'Generate Omni Video'}</span>
                </>
              )}
            </button>

            {vidInteractionId && (
              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <label className="block text-xs font-semibold text-[#F4F5F7]">
                  Multi-Turn Video Edit
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={vidEditPrompt}
                    onChange={(e) => setVidEditPrompt(e.target.value)}
                    placeholder="e.g. Add falling snow..."
                    className="flex-1 rounded-lg bg-[#0B0D11] border border-white/[0.1] px-3 py-1.5 text-xs text-[#F4F5F7]"
                  />
                  <button
                    type="button"
                    onClick={handleVideoFollowUpEdit}
                    disabled={vidLoading || !vidEditPrompt.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#1B1F29] hover:bg-[#242A38] text-xs font-medium text-white cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            )}

            {vidError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{vidError}</span>
              </div>
            )}
          </aside>

          <section className="flex-1 p-6 flex flex-col items-center justify-center overflow-y-auto">
            {generatedVideoUrl ? (
              <div className="max-w-xl w-full space-y-4 flex flex-col items-center">
                <video
                  src={generatedVideoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="max-h-[540px] w-auto rounded-2xl border border-white/[0.12] bg-black shadow-2xl"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onSendVideoToClip(generatedVideoUrl, vidInteractionId, vidPrompt, aspectRatio)
                    }
                    className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Load into Clip Studio</span>
                  </button>
                  <a
                    href={generatedVideoUrl}
                    download="clipforge-omni.mp4"
                    className="px-3.5 py-2 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MP4</span>
                  </a>
                </div>
              </div>
            ) : (
              <div className="text-center max-w-sm space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#13161D] border border-white/[0.08] flex items-center justify-center mx-auto text-[#8B93A7]">
                  <Film className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Gemini Omni Video Lab
                </h3>
                <p className="text-xs text-[#8B93A7]">
                  Generate {aspectRatio} 720p videos from text prompts or animate 3D captures and Nano Banana frames using <span className="font-mono">gemini-omni-1.2-flash</span>.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
