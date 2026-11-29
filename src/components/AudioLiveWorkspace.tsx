import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Check,
  Download,
  FileAudio,
  Loader2,
  Mic,
  MicOff,
  Music,
  PhoneCall,
  PhoneOff,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { VoiceName } from '../types/clip';
import { VOICE_PERSONAS } from '../utils/presets';

type AudioSubMode = 'music' | 'transcribe' | 'live';

interface AudioLiveWorkspaceProps {
  onAttachMusicToClip: (musicUrl: string, title: string) => void;
  onSendTranscriptToClip: (text: string, target: 'prompt' | 'script') => void;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export const AudioLiveWorkspace: React.FC<AudioLiveWorkspaceProps> = ({
  onAttachMusicToClip,
  onSendTranscriptToClip,
}) => {
  const [subMode, setSubMode] = useState<AudioSubMode>('music');

  // 1. Lyria Music Studio state
  const [musicPrompt, setMusicPrompt] = useState(
    'Atmospheric ambient electronic underscore with warm analog synth pads, subtle pulse, 108 BPM.'
  );
  const [musicTier, setMusicTier] = useState<'clip' | 'pro'>('clip');
  const [musicImageDataUrl, setMusicImageDataUrl] = useState<string | null>(null);
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | null>(null);
  const [musicLyrics, setMusicLyrics] = useState<string>('');
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicAttached, setMusicAttached] = useState(false);
  const musicImgInputRef = useRef<HTMLInputElement | null>(null);

  // 2. Audio Transcription state
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [transcribeLoading, setTranscribeLoading] = useState(false);
  const [transcriptText, setTranscriptText] = useState('');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  // 3. Gemini 3.8 Live Voice Conversation state
  const [liveVoice, setLiveVoice] = useState<VoiceName>('Zephyr');
  const [liveGoal, setLiveGoal] = useState('Brainstorm a hook and visual beat breakdown');
  const [liveStatus, setLiveStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveTurns, setLiveTurns] = useState<
    Array<{ id: string; role: 'user' | 'assistant'; text: string }>
  >([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim()) return;
    setMusicLoading(true);
    setMusicError(null);
    setMusicAttached(false);

    try {
      const resp = await fetch('/api/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          mode: musicTier,
          imageBase64: musicImageDataUrl || undefined,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        mimeType?: string;
        lyrics?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || 'Music generation failed.');
      }
      const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/mpeg');
      setMusicAudioUrl(url);
      setMusicLyrics(data.lyrics || '');
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Unexpected error generating music.');
    } finally {
      setMusicLoading(false);
    }
  };

  const runTranscribeRequest = async (audioBase64: string, mimeType: string) => {
    setTranscribeLoading(true);
    setTranscribeError(null);
    try {
      const resp = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      const data = (await resp.json()) as { transcript?: string; error?: string };
      if (!resp.ok || !data.transcript) {
        throw new Error(data.error || 'Audio transcription failed.');
      }
      setTranscriptText(data.transcript);
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Unexpected transcription error.');
    } finally {
      setTranscribeLoading(false);
    }
  };

  const toggleMicRecording = async () => {
    if (isRecordingClip) {
      mediaRecorderRef.current?.stop();
      setIsRecordingClip(false);
      return;
    }

    setTranscribeError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const base64 = await blobToBase64(blob);
        await runTranscribeRequest(base64, blob.type || 'audio/webm');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingClip(true);
    } catch (err) {
      setTranscribeError(
        err instanceof Error ? err.message : 'Microphone access denied or unavailable.'
      );
    }
  };

  const stopLiveSession = () => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    });
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    processorRef.current?.disconnect();
    processorRef.current = null;

    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;

    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      void inputAudioCtxRef.current.close();
    }
    inputAudioCtxRef.current = null;

    if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
      void outputAudioCtxRef.current.close();
    }
    outputAudioCtxRef.current = null;

    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) {
      wsRef.current.close();
    }
    wsRef.current = null;
    setLiveStatus('disconnected');
  };

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, []);

  const schedulePcmPlayback = (base64Audio: string) => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx) return;
    const samples = base64Pcm16ToFloat32(base64Audio);
    const buffer = outCtx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = outCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outCtx.destination);

    const startAt = Math.max(outCtx.currentTime, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  };

  const startLiveSession = async () => {
    if (liveStatus !== 'disconnected') return;
    setLiveError(null);
    setLiveStatus('connecting');

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inCtx = new AudioCtx({ sampleRate: 16000 });
      const outCtx = new AudioCtx({ sampleRate: 24000 });
      if (outCtx.state === 'suspended') await outCtx.resume();
      inputAudioCtxRef.current = inCtx;
      outputAudioCtxRef.current = outCtx;
      nextStartTimeRef.current = outCtx.currentTime;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        voice: liveVoice,
        goal: liveGoal.trim(),
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          audio?: string;
          interrupted?: boolean;
          inputTranscript?: string;
          outputTranscript?: string;
          error?: string;
        };

        if (msg.ready) {
          setLiveStatus('connected');
        }
        if (msg.error) {
          setLiveError(msg.error);
          stopLiveSession();
          return;
        }
        if (msg.interrupted) {
          activeSourcesRef.current.forEach((src) => {
            try {
              src.stop();
            } catch {
              // Ignore
            }
          });
          activeSourcesRef.current = [];
          if (outputAudioCtxRef.current) {
            nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
          }
        }
        if (msg.audio) {
          schedulePcmPlayback(msg.audio);
        }
        if (msg.inputTranscript) {
          setLiveTurns((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'user') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text} ${msg.inputTranscript}`.trim() }];
            }
            return [...prev, { id: `u-${Date.now()}`, role: 'user', text: msg.inputTranscript! }];
          });
        }
        if (msg.outputTranscript) {
          setLiveTurns((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant') {
              return [...prev.slice(0, -1), { ...last, text: `${last.text} ${msg.outputTranscript}`.trim() }];
            }
            return [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: msg.outputTranscript! }];
          });
        }
      };

      ws.onerror = () => {
        setLiveError('Live voice WebSocket connection failed.');
        stopLiveSession();
      };

      ws.onclose = () => {
        if (wsRef.current) stopLiveSession();
      };

      const source = inCtx.createMediaStreamSource(stream);
      const processor = inCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (ev) => {
        const currentWs = wsRef.current;
        if (!currentWs || currentWs.readyState !== WebSocket.OPEN) return;
        const base64 = float32ToBase64Pcm16(ev.inputBuffer.getChannelData(0));
        currentWs.send(JSON.stringify({ audio: base64 }));
      };

      source.connect(processor);
      processor.connect(inCtx.destination);
    } catch (err) {
      setLiveError(
        err instanceof Error ? err.message : 'Could not start live voice session.'
      );
      stopLiveSession();
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0B0D11] overflow-hidden">
      {/* Sub-mode Switcher */}
      <div className="px-6 py-2.5 border-b border-white/[0.08] bg-[#13161D] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setSubMode('music')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
              subMode === 'music' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Music Score (Lyria 3)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('transcribe')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
              subMode === 'transcribe' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <FileAudio className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Audio Transcriber</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('live')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
              subMode === 'live' ? 'bg-[#1B1F29] text-white' : 'text-[#8B93A7] hover:text-white'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Live Voice Partner</span>
          </button>
        </div>
      </div>

      {subMode === 'music' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <aside className="w-full lg:w-[400px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] p-5 overflow-y-auto space-y-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
                Lyria 3 Music Studio
              </h2>
              <p className="text-xs text-[#8B93A7] mt-1">
                Generate original MP3 soundtracks or songs from text and optional visual inspiration.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Track Length &amp; Model
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMusicTier('clip')}
                  className={`p-2.5 text-left rounded-xl border cursor-pointer ${
                    musicTier === 'clip'
                      ? 'bg-[#3B82F6]/12 border-[#3B82F6] text-white'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#A3ACBE]'
                  }`}
                >
                  <div className="text-xs font-semibold">Lyria Clip (30s)</div>
                  <div className="text-[11px] font-mono text-[#8B93A7]">lyria-3-clip-preview</div>
                </button>
                <button
                  type="button"
                  onClick={() => setMusicTier('pro')}
                  className={`p-2.5 text-left rounded-xl border cursor-pointer ${
                    musicTier === 'pro'
                      ? 'bg-[#3B82F6]/12 border-[#3B82F6] text-white'
                      : 'bg-[#0B0D11] border-white/[0.08] text-[#A3ACBE]'
                  }`}
                >
                  <div className="text-xs font-semibold">Lyria Pro (Full)</div>
                  <div className="text-[11px] font-mono text-[#8B93A7]">lyria-3-pro-preview</div>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="lyria-prompt" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Music &amp; Mood Prompt
              </label>
              <textarea
                id="lyria-prompt"
                rows={4}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                placeholder="Describe genre, instrumentation, tempo, vocals or instrumental..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-[#F4F5F7]">
                  Visual Mood Reference (Optional)
                </span>
                {musicImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setMusicImageDataUrl(null)}
                    className="text-xs text-rose-400 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                ref={musicImgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setMusicImageDataUrl(String(reader.result || ''));
                  reader.readAsDataURL(file);
                }}
                className="hidden"
              />
              {musicImageDataUrl ? (
                <div className="p-2 rounded-xl bg-[#0B0D11] border border-white/[0.08] flex items-center gap-3">
                  <img
                    src={musicImageDataUrl}
                    alt="Music reference"
                    className="w-12 h-12 rounded-lg object-cover"
                  />
                  <span className="text-xs text-[#A3ACBE]">Scoring inspired by this image</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => musicImgInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-dashed border-white/[0.16] text-xs text-[#A3ACBE] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Add Inspiration Image</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleGenerateMusic}
              disabled={musicLoading || !musicPrompt.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {musicLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Composing Track...</span>
                </>
              ) : (
                <>
                  <Music className="w-4 h-4" />
                  <span>Generate Music Track</span>
                </>
              )}
            </button>

            {musicError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{musicError}</span>
              </div>
            )}
          </aside>

          <section className="flex-1 p-6 flex flex-col items-center justify-center overflow-y-auto">
            {musicAudioUrl ? (
              <div className="max-w-lg w-full rounded-2xl bg-[#13161D] border border-white/[0.1] p-6 space-y-5">
                <div>
                  <span className="text-xs font-mono text-[#60A5FA]">
                    {musicTier === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview'}
                  </span>
                  <h3 className="font-display text-base font-semibold text-[#F4F5F7] mt-1">
                    Generated Soundtrack
                  </h3>
                </div>
                <audio controls src={musicAudioUrl} className="w-full" />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onAttachMusicToClip(musicAudioUrl, musicPrompt.slice(0, 42));
                      setMusicAttached(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {musicAttached ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{musicAttached ? 'Attached to Clip Studio' : 'Attach as Background Score'}</span>
                  </button>
                  <a
                    href={musicAudioUrl}
                    download="clipforge-soundtrack.mp3"
                    className="px-3.5 py-2 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MP3</span>
                  </a>
                </div>
                {musicLyrics && (
                  <div className="pt-3 border-t border-white/[0.08]">
                    <div className="text-xs font-semibold text-[#F4F5F7] mb-1.5">
                      Lyrics &amp; Track Notes
                    </div>
                    <pre className="text-xs text-[#9BA3B8] whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                      {musicLyrics}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center max-w-sm space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#13161D] border border-white/[0.08] flex items-center justify-center mx-auto text-[#8B93A7]">
                  <Music className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Score Your Clips with Lyria 3
                </h3>
                <p className="text-xs text-[#8B93A7]">
                  Generate custom underscores or vocal tracks and mix them automatically behind your voiceover in Clip Studio &amp; WebM export.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {subMode === 'transcribe' && (
        <div className="flex-1 p-6 overflow-y-auto">
          <div className="max-w-3xl mx-auto space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F5F7]">
                Audio Transcription Studio
              </h2>
              <p className="text-xs text-[#8B93A7] mt-1">
                Record voice notes or upload MP3, WAV, or WebM audio to transcribe with{' '}
                <span className="font-mono text-[#A3ACBE]">gemini-3.5-transcribe</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={toggleMicRecording}
                className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                  isRecordingClip
                    ? 'bg-rose-500/15 border-rose-500 text-white'
                    : 'bg-[#13161D] border-white/[0.08] hover:border-white/[0.2]'
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm font-semibold">
                  {isRecordingClip ? (
                    <>
                      <Square className="w-4 h-4 text-rose-400 fill-current" />
                      <span>Stop Recording &amp; Transcribe</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-[#60A5FA]" />
                      <span>Record Microphone</span>
                    </>
                  )}
                </div>
                <p className="text-xs text-[#8B93A7] mt-1.5">
                  Speak your narration or clip idea naturally; stops and transcribes in one click.
                </p>
              </button>

              <button
                type="button"
                onClick={() => audioFileInputRef.current?.click()}
                className="p-5 rounded-2xl border bg-[#13161D] border-white/[0.08] hover:border-white/[0.2] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#F4F5F7]">
                  <Upload className="w-4 h-4 text-[#60A5FA]" />
                  <span>Upload Audio File</span>
                </div>
                <p className="text-xs text-[#8B93A7] mt-1.5">
                  Select MP3, WAV, M4A, or WebM voice memos to convert directly into timed script text.
                </p>
              </button>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const base64 = await blobToBase64(file);
                  await runTranscribeRequest(base64, file.type || 'audio/mp3');
                }}
                className="hidden"
              />
            </div>

            {transcribeLoading && (
              <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-4 flex items-center gap-3 text-xs text-[#F4F5F7]">
                <Loader2 className="w-4 h-4 animate-spin text-[#3B82F6]" />
                <span>Transcribing audio with Gemini 3.5 Transcribe...</span>
              </div>
            )}

            {transcribeError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{transcribeError}</span>
              </div>
            )}

            <div className="rounded-2xl bg-[#13161D] border border-white/[0.08] p-5 space-y-3">
              <label htmlFor="transcript-box" className="block text-xs font-semibold text-[#F4F5F7]">
                Transcript Output
              </label>
              <textarea
                id="transcript-box"
                rows={6}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                placeholder="Your transcribed audio will appear here..."
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none p-3.5 text-sm text-[#F4F5F7] resize-none"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!transcriptText.trim()}
                  onClick={() => onSendTranscriptToClip(transcriptText.trim(), 'prompt')}
                  className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 text-xs font-semibold text-white cursor-pointer"
                >
                  Send to Clip Prompt
                </button>
                <button
                  type="button"
                  disabled={!transcriptText.trim()}
                  onClick={() => onSendTranscriptToClip(transcriptText.trim(), 'script')}
                  className="px-3.5 py-2 rounded-lg bg-[#1B1F29] hover:bg-[#252B3B] border border-white/[0.08] disabled:opacity-45 text-xs font-medium text-[#F4F5F7] cursor-pointer"
                >
                  Apply as Narration Script
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {subMode === 'live' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <aside className="w-full lg:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#13161D] p-5 space-y-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F5F7]">
                Live Voice Creative Partner
              </h2>
              <p className="text-xs text-[#8B93A7] mt-1">
                Real-time bidirectional voice brainstorming powered by{' '}
                <span className="font-mono text-[#A3ACBE]">gemini-3.8-live</span>. Interrupt anytime mid-sentence.
              </p>
            </div>

            <div>
              <label htmlFor="live-voice" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Director Voice
              </label>
              <select
                id="live-voice"
                disabled={liveStatus !== 'disconnected'}
                value={liveVoice}
                onChange={(e) => setLiveVoice(e.target.value as VoiceName)}
                className="w-full h-9 rounded-lg bg-[#0B0D11] border border-white/[0.1] px-3 text-xs text-[#F4F5F7]"
              >
                {VOICE_PERSONAS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="live-goal" className="block text-xs font-semibold text-[#F4F5F7] mb-1.5">
                Session Focus
              </label>
              <input
                id="live-goal"
                type="text"
                disabled={liveStatus !== 'disconnected'}
                value={liveGoal}
                onChange={(e) => setLiveGoal(e.target.value)}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </div>

            {liveStatus === 'disconnected' ? (
              <button
                type="button"
                onClick={startLiveSession}
                className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Start Voice Conversation</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopLiveSession}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{liveStatus === 'connecting' ? 'Connecting...' : 'End Voice Session'}</span>
              </button>
            )}

            <div className="rounded-xl bg-[#0B0D11] border border-white/[0.08] p-3 text-xs text-[#9BA3B8] flex items-center gap-2.5">
              {liveStatus === 'connected' ? (
                <Mic className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <MicOff className="w-4 h-4 text-[#5B6378] shrink-0" />
              )}
              <span>
                {liveStatus === 'connected'
                  ? 'Microphone live (16kHz PCM) · Listening'
                  : liveStatus === 'connecting'
                  ? 'Opening Gemini Live WebSocket bridge...'
                  : 'Microphone idle'}
              </span>
            </div>

            {liveError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{liveError}</span>
              </div>
            )}
          </aside>

          <section className="flex-1 p-6 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-[#F4F5F7]">
                Live Brainstorming Transcript
              </span>
              {liveTurns.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const combined = liveTurns
                      .filter((t) => t.role === 'assistant')
                      .map((t) => t.text)
                      .slice(-2)
                      .join(' ');
                    if (combined.trim()) {
                      onSendTranscriptToClip(combined.trim(), 'prompt');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white cursor-pointer"
                >
                  Send Latest Idea to Clip Studio
                </button>
              )}
            </div>

            <div className="flex-1 rounded-2xl bg-[#13161D] border border-white/[0.08] p-4 overflow-y-auto space-y-3">
              {liveTurns.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#8B93A7] text-center max-w-md mx-auto">
                  Start a voice conversation to bounce hook ideas, pacing, and visual concepts aloud with Gemini 3.8 Live.
                </div>
              ) : (
                liveTurns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`p-3 rounded-xl text-xs leading-relaxed max-w-2xl ${
                      turn.role === 'user'
                        ? 'ml-auto bg-[#2563EB]/20 border border-[#3B82F6]/30 text-[#F4F5F7]'
                        : 'bg-[#0B0D11] border border-white/[0.08] text-[#D1D5E0]'
                    }`}
                  >
                    <div className="text-[10px] font-mono uppercase text-[#8B93A7] mb-1">
                      {turn.role === 'user' ? 'You' : `Director (${liveVoice})`}
                    </div>
                    <div>{turn.text}</div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
