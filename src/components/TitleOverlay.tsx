import React, { useEffect } from 'react';
import { HeistConfig, MapId } from '../game/types';
import { MAP_CATALOG } from '../game/world/HeistMap';

interface TitleOverlayProps {
  config: HeistConfig;
  lobbyOpen: boolean;
  onSelectMap: (mapId: MapId) => void;
  onStartSolo: () => void;
  onStartLocal2P: () => void;
  onOpenLobby: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  config,
  lobbyOpen,
  onSelectMap,
  onStartSolo,
  onStartLocal2P,
  onOpenLobby,
}) => {
  // Bind Enter & Space on Title screen to immediately start the heist (when lobby modal is closed)
  useEffect(() => {
    if (lobbyOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'BUTTON' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartSolo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lobbyOpen, onStartSolo]);

  const activeMap = MAP_CATALOG.find((m) => m.id === config.mapId) ?? MAP_CATALOG[0];

  return (
    <div className="fixed inset-0 pointer-events-none flex flex-col justify-between p-6 md:p-10 z-10">
      {/* Subtle left-side contrast scrim so typography reads cleanly over live museum diorama */}
      <div
        className="fixed inset-y-0 left-0 w-full md:w-[58%] pointer-events-none -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(6,8,14,0.92) 0%, rgba(6,8,14,0.74) 62%, rgba(6,8,14,0) 100%)',
        }}
      />

      {/* Top-left Bespoke Retro-Noir Vault SVG Emblem & Title Lockup */}
      <div className="max-w-lg pointer-events-auto mt-2 md:mt-6">
        <div className="mb-4">
          <svg
            viewBox="0 0 420 118"
            className="w-full max-w-[390px] h-auto overflow-visible"
            role="img"
            aria-label="PANIC VAULT"
          >
            {/* Vault Door Gear Crest */}
            <g transform="translate(8, 14)">
              <rect x="4" y="4" width="68" height="68" fill="#111622" stroke="#f5b82e" strokeWidth="3" />
              <rect x="10" y="10" width="56" height="56" fill="#1b2333" stroke="#475569" strokeWidth="2" />
              <circle cx="38" cy="38" r="19" fill="none" stroke="#f5b82e" strokeWidth="3.5" />
              <circle cx="38" cy="38" r="6" fill="#ef4444" />
              <line x1="38" y1="19" x2="38" y2="57" stroke="#f5b82e" strokeWidth="3" />
              <line x1="19" y1="38" x2="57" y2="38" stroke="#f5b82e" strokeWidth="3" />
              {/* Diagonal spotlight glint */}
              <polygon points="10,10 24,10 10,24" fill="#fef08a" opacity="0.35" />
            </g>

            {/* Stacked Noir Display Wordmark */}
            <text
              x="92"
              y="49"
              fill="#f8fafc"
              stroke="#090b10"
              strokeWidth="5"
              paintOrder="stroke fill"
              fontFamily="'Barlow Condensed', Impact, sans-serif"
              fontWeight="800"
              fontSize="52"
              letterSpacing="3"
            >
              PANIC
            </text>
            {/* Red laser slice accent line */}
            <line x1="92" y1="58" x2="352" y2="58" stroke="#ef4444" strokeWidth="2.5" />
            <circle cx="352" cy="58" r="3" fill="#fca5a5" />
            <text
              x="92"
              y="106"
              fill="#f5b82e"
              stroke="#090b10"
              strokeWidth="5"
              paintOrder="stroke fill"
              fontFamily="'Barlow Condensed', Impact, sans-serif"
              fontWeight="800"
              fontSize="52"
              letterSpacing="5"
            >
              VAULT
            </text>
          </svg>
        </div>

        <p className="text-stone-300 text-sm md:text-base max-w-md leading-relaxed mb-6">
          Grab priceless loot, haul heavy statues with your crew, dodge sweeping lasers, and dive into the getaway van before lockdown hits.
        </p>

        {/* Map Selector Segmented Strip */}
        <div className="mb-6">
          <div className="text-xs font-medium text-stone-400 mb-2">
            Target Location · <span className="text-amber-300">{activeMap.difficulty}</span>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Select Heist Map">
            {MAP_CATALOG.map((m) => {
              const selected = config.mapId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMap(m.id)}
                  className={`px-3.5 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-[#1a2234] text-amber-300 border-amber-400'
                      : 'bg-[#0e121b] text-stone-300 border-stone-700 hover:border-stone-500 hover:text-white'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-stone-400 mt-2">{activeMap.subtitle}</p>
        </div>

        {/* 3 Clean Primary/Secondary Game Shell Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartSolo();
            }}
            className="px-6 py-3 bg-amber-400 hover:bg-amber-300 active:translate-y-0.5 text-stone-950 font-display font-extrabold text-xl tracking-wide uppercase border-2 border-amber-200 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_4px_0_#92400e]"
          >
            Start Heist
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartLocal2P();
            }}
            className="px-4 py-3 bg-[#151b28] hover:bg-[#1e2738] text-stone-100 font-semibold text-sm border border-stone-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            2P Local Couch
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenLobby();
            }}
            className="px-4 py-3 bg-[#151b28] hover:bg-[#1e2738] text-amber-300 font-semibold text-sm border border-amber-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Crew & LAN Lobby
          </button>
        </div>
      </div>

      {/* Flat Single-Line Control Hint in Bottom Safe Margin */}
      <div className="text-xs text-stone-400 font-mono-num tracking-tight">
        WASD Move · Mouse Aim · E / Click Grab &amp; Throw · Space Dive-Roll · F / R-Click Shove · Q Gadget · 1-4 Emotes · Esc Pause
      </div>
    </div>
  );
};
