import React from 'react';
import { HudSnapshot } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onExtractNow: () => void;
  onReturnToTitle: () => void;
  onToggleMute: () => void;
  onToggleScanlines: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onRestart,
  onExtractNow,
  onReturnToTitle,
  onToggleMute,
  onToggleScanlines,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/78"
      role="dialog"
      aria-modal="true"
      aria-label="Heist Paused"
    >
      <div className="w-full max-w-md bg-[#10141e] border-2 border-amber-500/70 p-6 text-stone-100 shadow-2xl">
        <div className="border-b border-stone-800 pb-3 mb-4">
          <div className="text-xs font-mono-num text-amber-400 uppercase tracking-widest">
            {hud.mapName}
          </div>
          <h2 className="font-display text-4xl font-extrabold tracking-wide text-white mt-0.5">
            HEIST PAUSED
          </h2>
        </div>

        {/* Snapshot Stats */}
        <div className="grid grid-cols-3 gap-2 mb-5 text-center">
          <div className="bg-[#0a0d14] border border-stone-800 py-2 px-1">
            <div className="text-[10px] text-stone-400 uppercase">Cash</div>
            <div className="font-mono-num text-base font-bold text-amber-300">
              ${hud.cashDeposited.toLocaleString()}
            </div>
          </div>
          <div className="bg-[#0a0d14] border border-stone-800 py-2 px-1">
            <div className="text-[10px] text-stone-400 uppercase">Clock</div>
            <div className="font-mono-num text-base font-bold text-stone-100">
              {hud.timeRemaining}s
            </div>
          </div>
          <div className="bg-[#0a0d14] border border-stone-800 py-2 px-1">
            <div className="text-[10px] text-stone-400 uppercase">Alarm</div>
            <div className={`font-mono-num text-base font-bold ${hud.alarmTripped ? 'text-red-400' : 'text-emerald-400'}`}>
              {hud.alarmTripped ? 'TRIPPED' : `${hud.alarmLevel}%`}
            </div>
          </div>
        </div>

        {/* Settings Toggles */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onToggleMute}
            className="flex-1 py-2 text-xs font-semibold bg-[#182030] hover:bg-[#222d42] border border-stone-700 text-stone-200 cursor-pointer"
          >
            Audio: {hud.muted ? 'Muted' : 'On'}
          </button>
          <button
            type="button"
            onClick={onToggleScanlines}
            className="flex-1 py-2 text-xs font-semibold bg-[#182030] hover:bg-[#222d42] border border-stone-700 text-stone-200 cursor-pointer"
          >
            Noir CRT: {hud.scanlines ? 'On' : 'Off'}
          </button>
        </div>

        {/* Primary Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-extrabold text-xl uppercase tracking-wide border-2 border-amber-200 cursor-pointer"
          >
            Resume Heist
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onExtractNow();
            }}
            className="w-full py-2 bg-emerald-800/90 hover:bg-emerald-700 text-emerald-50 text-sm font-semibold border border-emerald-500/70 cursor-pointer"
          >
            End &amp; Print Newspaper
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="py-2 bg-[#182030] hover:bg-[#222d42] text-stone-200 text-xs font-semibold border border-stone-700 cursor-pointer"
            >
              Restart Map
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onReturnToTitle();
              }}
              className="py-2 bg-[#182030] hover:bg-[#222d42] text-stone-300 text-xs font-semibold border border-stone-700 cursor-pointer"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
