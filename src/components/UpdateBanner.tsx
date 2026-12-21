import React from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { UpdateInfo, isSafeUpdateUrl } from '../services/updateChecker';

interface UpdateBannerProps {
  update: UpdateInfo;
  onDismiss: () => void;
}

interface ExternalBridgeWindow extends Window {
  electronAPI?: {
    openExternal?: (url: string) => void | Promise<void>;
  };
  shell?: {
    openExternal?: (url: string) => void | Promise<void>;
  };
}

export function UpdateBanner({ update, onDismiss }: UpdateBannerProps) {
  if (!isSafeUpdateUrl(update.url)) {
    return null;
  }

  const handleDownloadClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const win = window as ExternalBridgeWindow;
    const openExternal = win.electronAPI?.openExternal || win.shell?.openExternal;
    if (typeof openExternal === 'function') {
      e.preventDefault();
      try {
        void openExternal(update.url);
      } catch {
        // Si el puente externo falla, se deja el flujo normal del enlace
      }
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print bg-slate-900 text-slate-100 border-b border-slate-800 px-4 py-2"
    >
      <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <RefreshCw className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span className="text-xs font-medium text-white truncate">
            Nueva actualización disponible (v{update.version})
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={update.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleDownloadClick}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar .exe
          </a>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Posponer aviso de actualización"
            title="Posponer"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Posponer</span>
          </button>
        </div>
      </div>
    </div>
  );
}
