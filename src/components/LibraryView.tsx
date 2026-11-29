import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  FileText,
  LogIn,
  LogOut,
  Scissors,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { ClipKind, SavedClipSummary } from '../types/clip';
import { generateSrtContent } from '../utils/captions';

interface LibraryViewProps {
  items: SavedClipSummary[];
  onLoadClip: (item: SavedClipSummary) => void;
  onDeleteClip: (id: string) => void;
  onClearHistory: (scope: 'all' | ClipKind) => void;
  userLabel: string | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  items,
  onLoadClip,
  onDeleteClip,
  onClearHistory,
  userLabel,
  authReady,
  onSignIn,
  onSignOut,
}) => {
  const [historyFilter, setHistoryFilter] = useState<'all' | ClipKind>('clipping');
  const [confirmClearScope, setConfirmClearScope] = useState<'all' | ClipKind | null>(null);

  const clippingCount = useMemo(
    () => items.filter((i) => i.clipKind === 'clipping').length,
    [items]
  );
  const animationCount = useMemo(
    () => items.filter((i) => (i.clipKind || 'animation') === 'animation').length,
    [items]
  );

  const filteredItems = useMemo(() => {
    if (historyFilter === 'all') return items;
    return items.filter((i) => (i.clipKind || 'animation') === historyFilter);
  }, [items, historyFilter]);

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

  const clearButtonLabel =
    historyFilter === 'clipping'
      ? 'Delete Clipping History'
      : historyFilter === 'animation'
      ? 'Delete AI Animation History'
      : 'Delete All History';

  return (
    <main className="flex-1 overflow-y-auto px-6 py-8 bg-[#0B0D11]">
      <div className="max-w-5xl mx-auto">
        {/* Top Bar Category Switcher: Differentiates Clipper History vs Studio AI Animation History in place */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-1.5 rounded-xl bg-[#13161D] border border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setHistoryFilter('clipping');
                setConfirmClearScope(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                historyFilter === 'clipping'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#8B93A7] hover:text-[#F4F5F7]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Clipping ({clippingCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryFilter('animation');
                setConfirmClearScope(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                historyFilter === 'animation'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#8B93A7] hover:text-[#F4F5F7]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Animation · Studio ({animationCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryFilter('all');
                setConfirmClearScope(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                historyFilter === 'all'
                  ? 'bg-[#1B1F29] text-[#F4F5F7]'
                  : 'text-[#8B93A7] hover:text-[#F4F5F7]'
              }`}
            >
              All ({items.length})
            </button>
          </div>

          <div className="flex items-center gap-2 px-2">
            {authReady && (
              userLabel ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.12] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )
            )}
          </div>
        </div>

        <div className="pb-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
              {historyFilter === 'clipping'
                ? 'Clipping History'
                : historyFilter === 'animation'
                ? 'AI Animation (Studio) History'
                : 'All Project History'}
            </h1>
            <p className="text-sm text-[#8B93A7] mt-1">
              {userLabel
                ? `Showing ${
                    historyFilter === 'clipping'
                      ? 'viral clipping projects'
                      : historyFilter === 'animation'
                      ? 'AI animated studio videos'
                      : 'all saved projects'
                  } synced for ${userLabel}.`
                : 'Select Clipping or AI Animation · Studio above to view or delete saved history.'}
            </p>
          </div>

          {filteredItems.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {confirmClearScope === historyFilter ? (
                <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-1.5">
                  <span className="text-xs text-rose-200 font-medium">
                    Delete {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory(historyFilter);
                      setConfirmClearScope(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearScope(null)}
                    className="px-2.5 py-1 rounded-lg bg-[#0B0D11] hover:bg-[#1B1F29] text-xs font-medium text-[#A3ACBE] cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearScope(historyFilter)}
                  className="px-3.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{clearButtonLabel}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-20 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#13161D] border border-white/[0.08] flex items-center justify-center mx-auto mb-4 text-[#8B93A7]">
              <Video className="w-5 h-5" />
            </div>
            <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
              {historyFilter === 'clipping'
                ? 'No clipping projects in history yet'
                : historyFilter === 'animation'
                ? 'No AI animation projects in history yet'
                : 'No saved projects in history yet'}
            </h2>
            <p className="text-sm text-[#8B93A7] mt-1 max-w-md mx-auto">
              {historyFilter === 'clipping'
                ? 'Projects analyzed in the Clipper workspace will automatically appear in this Clipping history tab.'
                : historyFilter === 'animation'
                ? 'Animated videos created in the Studio workspace will automatically appear in this AI Animation history tab.'
                : 'Create a clip in Studio or extract viral moments in Clipper to see your history here.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 divide-y divide-white/[0.08] border border-white/[0.08] rounded-2xl bg-[#13161D] overflow-hidden">
            {filteredItems.map((item) => {
              const isClipping = item.clipKind === 'clipping';
              return (
                <div
                  key={item.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#7D8599]">
                      <span className={isClipping ? 'text-amber-400 font-semibold' : 'text-[#60A5FA] font-semibold'}>
                        {isClipping ? 'CLIPPING' : 'AI ANIMATION · STUDIO'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.aspectRatio || '9:16'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.durationSeconds}s</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.captionStyle.fontFamily || 'Plus Jakarta Sans'}</span>
                    </div>

                    <h3 className="font-display text-sm font-semibold text-[#F4F5F7] truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#9BA3B8] line-clamp-2">
                      {item.narrationScript}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#7D8599] font-mono">
                      <span>Voice: {item.voiceName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.captionStyle.preset}</span>
                      {item.sourceUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[220px] text-[#60A5FA]">{item.sourceUrl}</span>
                        </>
                      )}
                      {item.locationLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#60A5FA]">{item.locationLabel}</span>
                        </>
                      )}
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
                      <span>Open</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteClip(item.id)}
                      aria-label={`Delete ${item.title} from history`}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/30 text-xs font-medium text-[#9BA3B8] hover:text-rose-400 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
};
