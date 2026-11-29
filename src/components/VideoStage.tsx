import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { CaptionStyleConfig, ClipProject } from '../types/clip';
import {
  drawCaptionsOnCanvas,
  drawVideoFrameCover,
  renderMotionGraphicsFrame,
} from '../utils/canvasRenderer';
import { formatTimecode } from '../utils/captions';

interface VideoStageProps {
  project: ClipProject;
  captionStyle: CaptionStyleConfig;
  isSamplePreview: boolean;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  project,
  captionStyle,
  isSamplePreview,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const duration = Math.max(1, project.audioDuration || project.durationSeconds || 10);
  const hasRealVideo =
    (project.visualEngine === 'omni' || project.visualEngine === 'upload') &&
    Boolean(project.videoDataUrl);

  const playStartPerfRef = useRef<number>(0);
  const playOffsetRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);

  // Reset playback state when project media changes
  useEffect(() => {
    setIsPlaying(false);
    isPlayingRef.current = false;
    setCurrentTime(0);
    playOffsetRef.current = 0;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, [project.id, project.videoDataUrl, project.audioDataUrl]);

  // Sync mute state
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Render loop for 9:16 stage (motion graphics OR video cover + live captions)
  useEffect(() => {
    let rafId = 0;

    const drawFrame = (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (hasRealVideo && videoRef.current && videoRef.current.readyState >= 2) {
        drawVideoFrameCover(ctx, videoRef.current, width, height);
      } else {
        renderMotionGraphicsFrame(
          ctx,
          width,
          height,
          timeSec,
          duration,
          project.segments
        );
      }

      drawCaptionsOnCanvas(
        ctx,
        width,
        height,
        timeSec,
        project.captionCues,
        captionStyle
      );
    };

    const tick = () => {
      let nextTime = playOffsetRef.current;

      if (isPlayingRef.current) {
        if (project.audioDataUrl && audioRef.current && !audioRef.current.paused) {
          nextTime = audioRef.current.currentTime;
        } else {
          nextTime = playOffsetRef.current + (performance.now() - playStartPerfRef.current) / 1000;
        }

        if (nextTime >= duration) {
          // Loop cleanly during studio preview
          nextTime = 0;
          playOffsetRef.current = 0;
          playStartPerfRef.current = performance.now();
          if (audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          }
          if (videoRef.current) {
            videoRef.current.currentTime = 0;
            videoRef.current.play().catch(() => {});
          }
        }
        setCurrentTime(nextTime);
      }

      drawFrame(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    duration,
    hasRealVideo,
    project.segments,
    project.captionCues,
    project.audioDataUrl,
    captionStyle,
  ]);

  const handleTogglePlay = async () => {
    if (isPlaying) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      playOffsetRef.current = currentTime;
      audioRef.current?.pause();
      videoRef.current?.pause();
    } else {
      const startAt = currentTime >= duration - 0.05 ? 0 : currentTime;
      playOffsetRef.current = startAt;
      playStartPerfRef.current = performance.now();
      isPlayingRef.current = true;
      setIsPlaying(true);

      if (audioRef.current && project.audioDataUrl) {
        audioRef.current.currentTime = Math.min(startAt, audioRef.current.duration || duration);
        await audioRef.current.play().catch(() => {});
      }
      if (videoRef.current && hasRealVideo) {
        videoRef.current.currentTime = startAt % Math.max(0.5, videoRef.current.duration || duration);
        await videoRef.current.play().catch(() => {});
      }
    }
  };

  const handleRestart = async () => {
    playOffsetRef.current = 0;
    playStartPerfRef.current = performance.now();
    setCurrentTime(0);
    if (audioRef.current && project.audioDataUrl) {
      audioRef.current.currentTime = 0;
      if (isPlayingRef.current) {
        await audioRef.current.play().catch(() => {});
      }
    }
    if (videoRef.current && hasRealVideo) {
      videoRef.current.currentTime = 0;
      if (isPlayingRef.current) {
        await videoRef.current.play().catch(() => {});
      }
    }
  };

  const handleSeek = (val: number) => {
    const clamped = Math.min(duration, Math.max(0, val));
    playOffsetRef.current = clamped;
    playStartPerfRef.current = performance.now();
    setCurrentTime(clamped);

    if (audioRef.current && project.audioDataUrl) {
      audioRef.current.currentTime = Math.min(clamped, audioRef.current.duration || duration);
    }
    if (videoRef.current && hasRealVideo) {
      videoRef.current.currentTime = clamped % Math.max(0.5, videoRef.current.duration || duration);
    }
  };

  return (
    <section className="flex-1 flex flex-col items-center justify-center px-6 py-5 min-w-0 bg-[#0B0D11]">
      {/* Quiet unboxed metadata header */}
      <div className="w-full max-w-[360px] flex items-center justify-between mb-3 text-xs text-[#8B93A7]">
        <span className="font-medium text-[#F4F5F7] truncate pr-3">
          {project.title || 'Untitled Clip'}
        </span>
        <div className="flex items-center gap-1.5 font-mono shrink-0 whitespace-nowrap">
          <span>9:16</span>
          <span aria-hidden="true">·</span>
          <span>{duration.toFixed(1)}s</span>
          <span aria-hidden="true">·</span>
          <span>720p</span>
          <span aria-hidden="true">·</span>
          <span>{isSamplePreview ? 'Preview' : project.voiceName}</span>
        </div>
      </div>

      {/* 9:16 Vertical Canvas Frame */}
      <div className="relative w-full max-w-[340px] aspect-[9/16] rounded-2xl overflow-hidden border border-white/[0.1] bg-[#06080C] shadow-2xl shadow-black/60">
        {hasRealVideo && project.videoDataUrl && (
          <video
            ref={videoRef}
            src={project.videoDataUrl}
            muted
            playsInline
            loop
            className="hidden"
          />
        )}
        {project.audioDataUrl && (
          <audio ref={audioRef} src={project.audioDataUrl} preload="auto" />
        )}

        <canvas
          ref={canvasRef}
          width={720}
          height={1280}
          onClick={handleTogglePlay}
          className="w-full h-full block cursor-pointer"
        />

        {!isPlaying && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Play preview"
            className="absolute inset-0 flex items-center justify-center bg-black/15 hover:bg-black/25 transition-colors cursor-pointer group"
          >
            <span className="w-12 h-12 rounded-full bg-[#13161D]/90 border border-white/15 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </button>
        )}
      </div>

      {/* Transport & Scrubber Bar */}
      <div className="w-full max-w-[360px] mt-4 bg-[#13161D] border border-white/[0.08] rounded-xl px-3.5 py-2.5">
        <div className="relative flex items-center mb-2">
          <input
            type="range"
            min={0}
            max={duration}
            step={0.05}
            value={currentTime}
            onChange={(e) => handleSeek(parseFloat(e.target.value))}
            aria-label="Seek timeline"
            className="w-full studio-slider"
          />
        </div>

        {/* Cue boundary tick markers */}
        <div className="relative h-1.5 w-full mb-2 bg-white/[0.04] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#3B82F6] transition-[width] duration-75"
            style={{ width: `${Math.min(100, (currentTime / duration) * 100)}%` }}
          />
          {project.captionCues.map((cue) => (
            <div
              key={cue.id}
              className="absolute top-0 bottom-0 w-px bg-white/30"
              style={{ left: `${(cue.startTime / duration) * 100}%` }}
              title={cue.text}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="w-8 h-8 rounded-lg bg-[#1B1F29] hover:bg-[#242938] text-[#F4F5F7] flex items-center justify-center transition-colors cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="w-8 h-8 rounded-lg hover:bg-[#1B1F29] text-[#8B93A7] hover:text-[#F4F5F7] flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Restart clip"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-xs font-mono text-[#8B93A7]">
            <span className="text-[#F4F5F7]">{formatTimecode(currentTime)}</span>
            <span className="mx-1">/</span>
            <span>{formatTimecode(duration)}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            disabled={!project.audioDataUrl}
            className="w-8 h-8 rounded-lg hover:bg-[#1B1F29] disabled:opacity-35 text-[#8B93A7] hover:text-[#F4F5F7] flex items-center justify-center transition-colors cursor-pointer"
            aria-label={isMuted ? 'Unmute voiceover' : 'Mute voiceover'}
            title={project.audioDataUrl ? 'Toggle voiceover audio' : 'Generate clip for voiceover audio'}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </section>
  );
};
