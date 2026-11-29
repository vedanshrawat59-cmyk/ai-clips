import React from 'react';
import { Download, Loader2 } from 'lucide-react';

export type WorkspaceTab =
  | 'studio'
  | 'clipper'
  | 'visuals'
  | 'audio'
  | 'scout'
  | 'library'
  | 'profile';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onExportWebm: () => void;
  isExporting: boolean;
  exportProgress: number;
  hasActiveClip: boolean;
  savedCount: number;
  profileLabel: string | null;
  onOpenAuthModal: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportWebm,
  isExporting,
  exportProgress,
  hasActiveClip,
  savedCount,
  profileLabel,
  onOpenAuthModal,
}) => {
  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'clipper', label: 'Clipper' },
    { id: 'visuals', label: 'Visuals & 3D' },
    { id: 'audio', label: 'Audio & Live' },
    { id: 'scout', label: 'Scout' },
    { id: 'library', label: savedCount > 0 ? `History (${savedCount})` : 'History' },
    { id: 'profile', label: profileLabel ? 'Profile' : 'Profile' },
  ];

  return (
    <header className="h-14 border-b border-white/[0.08] bg-[#0B0D11]/95 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
      {/* Zone 1: Single wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('studio')}
        className="font-display text-base font-bold tracking-tight text-[#F4F5F7] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        ClipForge Studio
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav className="flex items-center gap-4 lg:gap-5 text-sm font-medium shrink-0">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === item.id
                ? 'text-[#F4F5F7] border-[#3B82F6]'
                : 'text-[#8B93A7] border-transparent hover:text-[#F4F5F7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Zone 3: Primary export action + compact sign-in link when signed out */}
      <div className="flex items-center gap-3 shrink-0">
        {!profileLabel && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        )}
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
