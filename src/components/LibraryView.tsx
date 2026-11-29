import React from 'react';
import { ArrowUpRight, FileText, Trash2, Video } from 'lucide-react';
import { SavedClipSummary } from '../types/clip';
import { generateSrtContent } from '../utils/captions';

interface LibraryViewProps {
  items: SavedClipSummary[];
  onLoadClip: (item: SavedClipSummary) => void;
  onDeleteClip: (id: string) => void;
  onGoToStudio: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  items,
  onLoadClip,
  onDeleteClip,
  onGoToStudio,
}) => {
  const handleDownloadSrt = (item: SavedClipSummary) => {
    const srt = generateSrtContent(item.captionCues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'captions'}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 overflow-y-auto px-6 py-8 bg-[#0B0D11]">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
              Saved Clip Library
            </h1>
            <p className="text-sm text-[#8B93A7] mt-1">
              Reopen past scripts, caption styles, and motion choreography in the studio.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToStudio}
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Back to Studio
          </button>
        </div>

        {items.length === 0 ? (
          <div className="py-20 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#13161D] border border-white/[0.08] flex items-center justify-center mx-auto mb-4 text-[#8B93A7]">
              <Video className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
              No saved clips yet
            </h2>
            <p className="text-sm text-[#8B93A7] mt-1 max-w-md mx-auto">
              Generate your first 9:16 AI clip in the studio and it will appear here with its script, voice settings, and caption cues.
            </p>
            <button
              type="button"
              onClick={onGoToStudio}
              className="mt-5 px-4 py-2 rounded-lg bg-[#1B1F29] hover:bg-[#252B3B] border border-white/[0.08] text-xs font-medium text-[#F4F5F7] transition-colors cursor-pointer"
            >
              Create First Clip
            </button>
          </div>
        ) : (
          <div className="mt-6 divide-y divide-white/[0.08] border border-white/[0.08] rounded-2xl bg-[#13161D] overflow-hidden">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0 space-y-1.5">
                  <h3 className="font-display text-sm font-semibold text-[#F4F5F7] truncate">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#9BA3B8] line-clamp-2">
                    {item.narrationScript}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#7D8599] font-mono">
                    <span>9:16</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.durationSeconds}s</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.voiceName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.captionStyle.preset}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadSrt(item)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#8B93A7]" />
                    <span>SRT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadClip(item)}
                    className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Load</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteClip(item.id)}
                    aria-label="Delete saved clip"
                    className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[#7D8599] hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
};
