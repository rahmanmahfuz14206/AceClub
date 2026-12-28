import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'pill' | 'menu';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'pill',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never show the install button if already running as an installed web app
  if (isInstalled) {
    return null;
  }

  // Only show when browser supports install prompt or on iOS Safari
  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600/30 to-amber-500/20 hover:from-emerald-600/40 hover:to-amber-500/30 border border-amber-400/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-2 transition active:scale-98 ${className}`}
        >
          <Download className="w-4 h-4 text-amber-300" />
          <span>Install AceClub Web App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 font-bold text-[11px] shadow-md transition active:scale-95 ${className}`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install App</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-gradient-to-b from-slate-900 via-emerald-950 to-slate-950 border border-amber-400/50 p-4 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-black text-amber-300">Install AceClub</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-200 space-y-2 py-2 leading-relaxed">
              <p className="flex items-center justify-center gap-1.5">
                <span>1. Tap the</span>
                <Share className="w-3.5 h-3.5 text-amber-300 inline" />
                <strong className="text-amber-300">Share</strong>
                <span>button in Safari.</span>
              </p>
              <p>
                2. Scroll down and tap{' '}
                <strong className="text-emerald-300">Add to Home Screen</strong>.
              </p>
              <p className="text-[11px] text-slate-400">
                3. Tap <strong className="text-white">Add</strong> to launch AceClub full-screen!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-2 w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
