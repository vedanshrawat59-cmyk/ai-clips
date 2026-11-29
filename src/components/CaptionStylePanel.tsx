import React, { useMemo } from 'react';
import { Download, FileText, Loader2, Music, Share2 } from 'lucide-react';
import {
  CaptionFontSize,
  CaptionPosition,
  CaptionStyleConfig,
  ClipProject,
  ExportState,
} from '../types/clip';
import {
  CAPTION_ACCENT_COLORS,
  CAPTION_FONT_OPTIONS,
  CAPTION_PRESETS,
} from '../utils/presets';
import { generateSrtContent } from '../utils/captions';

interface CaptionStylePanelProps {
  captionStyle: CaptionStyleConfig;
  onChangeStyle: (next: CaptionStyleConfig) => void;
  project: ClipProject;
  exportState: ExportState;
  onExportWebm: () => void;
  onSaveToGallery: () => void;
  onDownloadSrt: () => void;
  onDownloadWav: () => void;
}

export const CaptionStylePanel: React.FC<CaptionStylePanelProps> = ({
  captionStyle,
  onChangeStyle,
  project,
  exportState,
  onExportWebm,
  onSaveToGallery,
  onDownloadSrt,
  onDownloadWav,
}) => {
  const srtPreview = useMemo(
    () => generateSrtContent(project.captionCues),
    [project.captionCues]
  );

  return (
    <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#13161D] flex flex-col overflow-hidden">
      <div className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#F4F5F7]">Caption Styles</h2>
        <span className="text-xs text-[#8B93A7]">5 Presets · 12 Fonts</span>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* 5 Visual Caption Preset Cards */}
        <div className="space-y-2">
          {CAPTION_PRESETS.map((preset) => {
            const isSelected = captionStyle.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeStyle({ ...captionStyle, preset: preset.id })}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#3B82F6]/12 border-[#3B82F6]'
                    : 'bg-[#0B0D11] border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-[#F4F5F7]">
                    {preset.name}
                  </span>
                  <span className="text-[11px] leading-none shrink-0">
                    {preset.id === 'kinetic-pop' && (
                      <span className="font-display font-bold text-white">
                        make{' '}
                        <span
                          className="px-1.5 py-0.5 rounded text-[#0B0D11]"
                          style={{ backgroundColor: captionStyle.accentColor }}
                        >
                          living
                        </span>
                      </span>
                    )}
                    {preset.id === 'clean-editorial' && (
                      <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[#F4F5F7]">
                        living light
                      </span>
                    )}
                    {preset.id === 'neon-punch' && (
                      <span
                        className="font-display font-extrabold tracking-tight uppercase"
                        style={{ color: captionStyle.accentColor }}
                      >
                        LIVING LIGHT
                      </span>
                    )}
                    {preset.id === 'typewriter-minimal' && (
                      <span className="font-mono text-[#F4F5F7] bg-white/[0.06] px-1.5 py-0.5 rounded">
                        living_
                      </span>
                    )}
                    {preset.id === 'karaoke-highlight' && (
                      <span
                        className="font-display font-bold underline decoration-2 underline-offset-4"
                        style={{
                          color: '#F4F5F7',
                          textDecorationColor: captionStyle.accentColor,
                        }}
                      >
                        living light
                      </span>
                    )}
                  </span>
                </div>
                <p className="text-xs text-[#8B93A7]">{preset.summary}</p>
              </button>
            );
          })}
        </div>

        {/* 12 Caption Font Families */}
        <div className="pt-4 border-t border-white/[0.06]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#F4F5F7]">Caption Font</span>
            <span className="text-[11px] font-mono text-[#60A5FA]">
              {CAPTION_FONT_OPTIONS.length} Fonts
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
            {CAPTION_FONT_OPTIONS.map((fontOpt) => {
              const active = captionStyle.fontFamily === fontOpt.id;
              return (
                <button
                  key={fontOpt.id}
                  type="button"
                  onClick={() =>
                    onChangeStyle({ ...captionStyle, fontFamily: fontOpt.id })
                  }
                  className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F4F5F7]'
                      : 'bg-[#0B0D11] border-white/[0.07] text-[#A3ACBE] hover:border-white/[0.16]'
                  }`}
                >
                  <div
                    className="text-xs font-semibold truncate text-[#F4F5F7]"
                    style={{ fontFamily: fontOpt.cssFamily }}
                  >
                    {fontOpt.label}
                  </div>
                  <div className="text-[10px] text-[#7D8599] truncate">
                    {fontOpt.tag}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Position & Font Size */}
        <div className="pt-4 border-t border-white/[0.06] grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#F4F5F7] mb-2">
              Position
            </label>
            <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
              {(['top', 'middle', 'bottom'] as CaptionPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onChangeStyle({ ...captionStyle, position: pos })}
                  className={`flex-1 py-1.5 text-xs capitalize rounded-md transition-colors cursor-pointer ${
                    captionStyle.position === pos
                      ? 'bg-[#1B1F29] text-[#F4F5F7] font-medium'
                      : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#F4F5F7] mb-2">
              Text Size
            </label>
            <div className="flex items-center gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/[0.08]">
              {(
                [
                  { id: 'sm', label: 'S' },
                  { id: 'md', label: 'M' },
                  { id: 'lg', label: 'L' },
                ] as Array<{ id: CaptionFontSize; label: string }>
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => onChangeStyle({ ...captionStyle, fontSize: sz.id })}
                  className={`flex-1 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                    captionStyle.fontSize === sz.id
                      ? 'bg-[#1B1F29] text-[#F4F5F7] font-medium'
                      : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Highlight Accent Color */}
        <div className="pt-4 border-t border-white/[0.06]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#F4F5F7]">Highlight Color</span>
            <span className="text-xs font-mono text-[#8B93A7]">
              {captionStyle.accentColor}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {CAPTION_ACCENT_COLORS.map((c) => {
              const active = captionStyle.accentColor === c.hex;
              return (
                <button
                  key={c.hex}
                  type="button"
                  title={c.name}
                  aria-label={`Select ${c.name} caption accent`}
                  onClick={() =>
                    onChangeStyle({ ...captionStyle, accentColor: c.hex })
                  }
                  className={`w-7 h-7 rounded-full border transition-transform cursor-pointer ${
                    active
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#13161D]'
                      : 'border-white/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
          </div>
        </div>

        {/* Export & Save to Gallery */}
        <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
          <span className="block text-xs font-semibold text-[#F4F5F7]">
            Export Clip &amp; Gallery
          </span>

          <button
            type="button"
            onClick={onSaveToGallery}
            disabled={exportState.status === 'rendering'}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {exportState.status === 'rendering' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">
                  Rendering Clip ({exportState.progress}%)
                </span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span>Save {project.aspectRatio} Video to Gallery</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExportWebm}
            disabled={exportState.status === 'rendering'}
            className="w-full py-2 px-3 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.09] disabled:opacity-50 text-[#F4F5F7] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#8B93A7]" />
            <span>Download .WebM File</span>
          </button>

          {exportState.status === 'rendering' && (
            <div className="h-1.5 w-full bg-[#0B0D11] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#3B82F6] transition-[width] duration-150"
                style={{ width: `${exportState.progress}%` }}
              />
            </div>
          )}

          {exportState.notice && (
            <p className="text-xs text-emerald-300 leading-relaxed">{exportState.notice}</p>
          )}

          {exportState.status === 'error' && exportState.errorMessage && (
            <p className="text-xs text-rose-400">{exportState.errorMessage}</p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDownloadSrt}
              disabled={project.captionCues.length === 0}
              className="py-2 px-3 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-[#8B93A7]" />
              <span>Export .SRT</span>
            </button>

            <button
              type="button"
              onClick={onDownloadWav}
              disabled={!project.audioDataUrl}
              className="py-2 px-3 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5 text-[#8B93A7]" />
              <span>Voice .WAV</span>
            </button>
          </div>
        </div>

        {/* Live SRT Output Preview */}
        <div className="pt-4 border-t border-white/[0.06]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#F4F5F7]">SRT Subtitles</span>
            <span className="text-[11px] font-mono text-[#8B93A7]">
              {project.captionCues.length} cues
            </span>
          </div>
          <pre className="p-3 rounded-xl bg-[#0B0D11] border border-white/[0.07] text-[11px] font-mono text-[#9BA3B8] max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {srtPreview || 'No caption cues yet.'}
          </pre>
        </div>
      </div>
    </aside>
  );
};
