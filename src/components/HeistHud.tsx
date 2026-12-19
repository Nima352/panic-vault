import React from 'react';
import { EMOTE_CATALOG, EmoteId, GADGET_CATALOG, HudSnapshot } from '../game/types';

interface HeistHudProps {
  hud: HudSnapshot;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleScanlines: () => void;
  onExtractNow: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const HeistHud: React.FC<HeistHudProps> = ({
  hud,
  onPause,
  onToggleMute,
  onToggleScanlines,
  onExtractNow,
}) => {
  const gadgetMeta = GADGET_CATALOG[hud.p1.gadget];
  const gadgetReady = hud.p1.gadgetCooldown <= 0.05;
  const gadgetFillPct = gadgetReady
    ? 100
    : Math.max(0, Math.min(100, (1 - hud.p1.gadgetCooldown / hud.p1.gadgetMaxCooldown) * 100));

  const isEscape = hud.phase === 'escape';
  const isAlarm = hud.alarmTripped;

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-3 md:p-4">
      {/* Crisp peripheral red border flash during Red Alert (zero blur overhead) */}
      {isAlarm && (
        <div className="fixed inset-0 pointer-events-none border-4 border-red-600/70 -z-10" />
      )}

      {/* TOP PERIMETER ROW (3 compact corner/center clusters, >= 85% clear center!) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Cash Haul + Alarm Meter */}
        <div className="flex flex-col gap-2">
          <div className="bg-[#0b0f18]/92 border-2 border-amber-500/70 px-3.5 py-2 shadow-[0_3px_0_#05070c]">
            <div className="flex items-baseline gap-2">
              <span className="text-[10px] font-bold tracking-widest uppercase text-amber-400">
                HAUL
              </span>
              <span className="font-mono-num text-[11px] text-stone-400">
                Goal ${hud.targetCash.toLocaleString()}
              </span>
            </div>
            <div className="font-mono-num text-2xl md:text-3xl font-extrabold text-amber-300 leading-none mt-0.5 hud-text-stroke">
              ${hud.cashDeposited.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono-num text-stone-400 mt-1">
              {hud.lootDepositedCount}/{hud.lootTotalCount} Bagged
              {hud.cashCarried > 0 ? ` · +$${hud.cashCarried.toLocaleString()} In Hand` : ''}
            </div>
          </div>

          {/* Alarm Status Bar */}
          <div
            className={`px-3 py-1.5 border shadow-[0_2px_0_#05070c] ${
              isAlarm
                ? 'bg-[#2a0c10]/95 border-red-500'
                : 'bg-[#0b0f18]/90 border-stone-700'
            }`}
          >
            <div className="flex items-center justify-between gap-3 text-[10px] font-bold tracking-wider uppercase">
              <span className={isAlarm ? 'text-red-300' : 'text-emerald-300'}>
                {isAlarm ? 'RED ALERT' : hud.powerOut ? 'BLACKOUT' : 'STEALTH'}
              </span>
              <span className="font-mono-num text-stone-200">{hud.alarmLevel}%</span>
            </div>
            <div className="w-full min-w-[144px] h-1.5 bg-stone-900 mt-1 overflow-hidden">
              <div
                className="h-full w-full origin-left"
                style={{
                  transform: `scaleX(${hud.alarmLevel / 100})`,
                  backgroundColor: isAlarm ? '#ef4444' : hud.alarmLevel > 40 ? '#f59e0b' : '#34d399',
                }}
              />
            </div>
          </div>
        </div>

        {/* Top-Center: Heist Clock & Ephemeral Event Callout */}
        <div className="flex flex-col items-center">
          <div
            className={`px-4 py-1.5 border-2 shadow-[0_3px_0_#05070c] text-center ${
              isEscape
                ? 'bg-red-950/95 border-red-400'
                : isAlarm
                ? 'bg-[#220c10]/95 border-red-500/80'
                : 'bg-[#0b0f18]/92 border-stone-600'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
              {isEscape ? 'VAN LEAVING' : isAlarm ? 'LOCKDOWN' : hud.mapName}
            </div>
            <div
              className={`font-mono-num text-2xl md:text-3xl font-extrabold leading-none mt-0.5 hud-text-stroke ${
                isEscape ? 'text-red-300' : isAlarm ? 'text-amber-300' : 'text-stone-100'
              }`}
            >
              {formatClock(hud.timeRemaining)}
            </div>
          </div>

          {hud.alertBanner && (
            <div className="mt-2 px-3 py-1 bg-[#141926]/95 border border-amber-400/80 text-xs font-display font-bold tracking-wider uppercase text-amber-200 shadow-lg">
              {hud.alertBanner}
            </div>
          )}
        </div>

        {/* Top-Right: Compact Square Utility Buttons (pointer-events-auto) */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {hud.cashDeposited > 0 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onExtractNow();
              }}
              aria-label="Extract Now"
              className="h-9 px-3 bg-emerald-700/95 hover:bg-emerald-600 text-emerald-50 text-xs font-bold border border-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              Extract Van
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
            title={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
            className="w-9 h-9 flex items-center justify-center bg-[#0b0f18]/92 hover:bg-[#1a2234] border border-stone-600 text-stone-200 cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              {hud.muted ? (
                <path d="M23 9l-6 6M17 9l6 6" stroke="#f87171" />
              ) : (
                <path d="M15.5 8.5a5 5 0 010 7M19 5a9 9 0 010 14" stroke="#34d399" />
              )}
            </svg>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleScanlines();
            }}
            aria-label="Toggle Noir Scanlines"
            title="Toggle Noir Scanlines"
            className={`w-9 h-9 flex items-center justify-center border cursor-pointer text-[10px] font-mono-num font-bold ${
              hud.scanlines
                ? 'bg-[#1a2234]/95 border-amber-400 text-amber-300'
                : 'bg-[#0b0f18]/92 border-stone-600 text-stone-400 hover:text-stone-200'
            }`}
          >
            CRT
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause Game"
            title="Pause [Esc]"
            className="w-9 h-9 flex items-center justify-center bg-[#0b0f18]/92 hover:bg-[#1a2234] border border-stone-600 text-stone-100 cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
          </button>
        </div>
      </div>

      {/* BOTTOM PERIMETER ROW: P1 Gadget + Context Prompt + Emote Strip / P2 */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: P1 Gadget Slot + Stamina + Carry Info */}
        <div className="flex items-end gap-2.5">
          <div className="bg-[#0b0f18]/92 border-2 border-stone-600 px-3 py-2 min-w-[180px] shadow-[0_3px_0_#05070c]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-stone-100 whitespace-nowrap">
                [Q] {gadgetMeta.name}
              </span>
              <span
                className={`font-mono-num text-[11px] font-bold ${
                  gadgetReady ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {gadgetReady ? 'READY' : `${hud.p1.gadgetCooldown.toFixed(1)}s`}
              </span>
            </div>
            <div className="w-full h-1.5 bg-stone-900 mt-1.5 overflow-hidden">
              <div
                className="h-full w-full origin-left"
                style={{ transform: `scaleX(${gadgetFillPct / 100})`, backgroundColor: gadgetMeta.color }}
              />
            </div>

            {/* Stamina + Coffee Boost */}
            <div className="flex items-center justify-between text-[10px] text-stone-400 mt-2">
              <span>DIVE STAMINA</span>
              {hud.p1.coffeeTimer > 0 && (
                <span className="text-amber-300 font-mono-num font-bold">
                  ESPRESSO {hud.p1.coffeeTimer.toFixed(1)}s
                </span>
              )}
            </div>
            <div className="w-full h-1.5 bg-stone-900 mt-1 overflow-hidden">
              <div
                className="h-full w-full origin-left bg-amber-400"
                style={{ transform: `scaleX(${hud.p1.stamina / 100})` }}
              />
            </div>
          </div>

          {/* Context Action Prompt / Carrying Readout */}
          {(hud.p1.carryingName || hud.p1.nearPrompt) && (
            <div className="bg-[#0b0f18]/92 border border-stone-600 px-3 py-1.5 text-xs text-stone-100 shadow-[0_2px_0_#05070c]">
              {hud.p1.carryingName && (
                <div className="font-semibold text-amber-300">
                  Carrying: {hud.p1.carryingName}
                  {hud.p1.carryingHeavy
                    ? hud.p1.carryingHelpers >= 2
                      ? ' (2P Co-Op Haul!)'
                      : ' (Heavy · 38% Speed)'
                    : hud.p1.carryingFragile
                    ? ' (Fragile!)'
                    : ''}
                </div>
              )}
              {hud.p1.nearPrompt && (
                <div className="text-[11px] text-stone-300">{hud.p1.nearPrompt}</div>
              )}
            </div>
          )}
        </div>

        {/* Bottom-Right: Emote Key Legend (+ P2 indicator in 2P Local Couch mode) */}
        <div className="flex flex-col items-end gap-1.5">
          {hud.p2 && (
            <div className="bg-[#0b0f18]/92 border border-stone-600 px-3 py-1.5 text-xs text-stone-200">
              <span className="font-bold text-amber-300">P2 {hud.p2.name}</span>
              <span className="text-stone-400"> · [M] {GADGET_CATALOG[hud.p2.gadget].name}</span>
              {hud.p2.carryingName ? ` · Carrying ${hud.p2.carryingName}` : ''}
            </div>
          )}
          <div className="bg-[#0b0f18]/88 border border-stone-700 px-2.5 py-1 text-[11px] font-mono-num text-stone-300 flex items-center gap-2.5">
            {([1, 2, 3, 4] as EmoteId[]).map((id) => (
              <span key={id} className="whitespace-nowrap">
                <span className="text-stone-500">[{id}]</span> {EMOTE_CATALOG[id].symbol}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
