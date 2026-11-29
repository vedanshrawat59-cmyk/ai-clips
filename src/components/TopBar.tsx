import React from 'react';
import { Download, Loader2 } from 'lucide-react';

export type WorkspaceTab = 'studio' | 'captions' | 'library';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onExportWebm: () => void;
  isExporting: boolean;
  exportProgress: number;
  hasActiveClip: boolean;
  savedCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportWebm,
  isExporting,
  exportProgress,
  hasActiveClip,
  savedCount,
}) => {
  return (
    <header className="h-14 border-b border-white/[0.08] bg-[#0B0D11]/95 backdrop-blur-sm px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('studio')}
        className="font-display text-base font-bold tracking-tight text-[#F4F5F7] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        ClipForge Studio
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav className="flex items-center gap-6 text-sm font-medium">
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
            activeTab === 'studio'
              ? 'text-[#F4F5F7] border-[#3B82F6]'
              : 'text-[#8B93A7] border-transparent hover:text-[#F4F5F7]'
          }`}
        >
          Studio
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('captions')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
            activeTab === 'captions'
              ? 'text-[#F4F5F7] border-[#3B82F6]'
              : 'text-[#8B93A7] border-transparent hover:text-[#F4F5F7]'
          }`}
        >
          Caption Styles
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('library')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
            activeTab === 'library'
              ? 'text-[#F4F5F7] border-[#3B82F6]'
              : 'text-[#8B93A7] border-transparent hover:text-[#F4F5F7]'
          }`}
        >
          Library{savedCount > 0 ? ` (${savedCount})` : ''}
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportWebm}
          disabled={!hasActiveClip || isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="tabular-nums">Exporting {exportProgress}%</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Export WebM</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
