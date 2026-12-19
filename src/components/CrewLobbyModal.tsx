import React, { useState } from 'react';
import { LanLobbyState } from '../game/net/NetworkManager';
import {
  GADGET_CATALOG,
  GadgetId,
  HeistConfig,
  MASK_CATALOG,
  MaskStyleId,
  SUIT_PALETTES,
  SuitColorId,
} from '../game/types';
import { MAP_CATALOG } from '../game/world/HeistMap';

interface CrewLobbyModalProps {
  config: HeistConfig;
  lanState: LanLobbyState;
  onChangeConfig: (next: HeistConfig) => void;
  onConnectLan: (url: string) => void;
  onDisconnectLan: () => void;
  onStartHeist: () => void;
  onClose: () => void;
}

const SUIT_LIST = Object.values(SUIT_PALETTES);
const GADGET_LIST = Object.values(GADGET_CATALOG);

const ThiefPreviewSvg: React.FC<{ suit: SuitColorId; mask: MaskStyleId }> = ({ suit, mask }) => {
  const pal = SUIT_PALETTES[suit];
  return (
    <svg viewBox="0 0 36 36" className="w-16 h-16 shrink-0 bg-[#0d111a] border border-stone-700" shapeRendering="crispEdges">
      {/* Ground shadow */}
      <rect x="10" y="29" width="16" height="3" fill="rgba(0,0,0,0.5)" />
      {/* Scarf tail */}
      <rect x="22" y="18" width="6" height="3" fill={pal.scarf} />
      <rect x="26" y="20" width="4" height="3" fill={pal.scarf} />
      {/* Shoes */}
      <rect x="12" y="27" width="4" height="3" fill="#090b10" />
      <rect x="20" y="27" width="4" height="3" fill="#090b10" />
      {/* Suit Torso */}
      <rect x="11" y="17" width="14" height="11" fill={pal.bodyDark} />
      <rect x="12" y="18" width="12" height="9" fill={pal.body} />
      <rect x="16" y="18" width="4" height="4" fill="#f8fafc" />
      <rect x="15" y="18" width="6" height="2" fill={pal.scarf} />
      {/* Head */}
      <rect x="12" y="7" width="12" height="10" fill={mask === 'paperbag' ? '#c29b6b' : '#f1c29b'} />
      {mask === 'domino' && (
        <>
          <rect x="12" y="6" width="12" height="3" fill="#18181b" />
          <rect x="12" y="10" width="12" height="4" fill="#18181b" />
        </>
      )}
      {mask === 'balaclava' && (
        <>
          <rect x="12" y="6" width="12" height="11" fill="#18181b" />
          <rect x="14" y="11" width="8" height="3" fill="#f1c29b" />
        </>
      )}
      {mask === 'cat' && (
        <>
          <rect x="12" y="4" width="3" height="4" fill="#0f172a" />
          <rect x="21" y="4" width="3" height="4" fill="#0f172a" />
          <rect x="12" y="8" width="12" height="7" fill="#0f172a" />
          <rect x="14" y="9" width="8" height="1" fill={pal.scarf} />
        </>
      )}
      {mask === 'visor' && (
        <>
          <rect x="12" y="6" width="12" height="10" fill="#1e293b" />
          <rect x="13" y="10" width="10" height="3" fill="#38bdf8" />
          <rect x="14" y="10" width="3" height="1" fill="#e0f2fe" />
        </>
      )}
      {mask === 'paperbag' && (
        <>
          <rect x="11" y="5" width="14" height="12" fill="#b08654" />
          <rect x="12" y="6" width="12" height="10" fill="#d4ad7d" />
        </>
      )}
      {mask !== 'visor' && (
        <>
          <rect x="14" y="11" width="3" height="2" fill={mask === 'paperbag' ? '#18181b' : '#ffffff'} />
          <rect x="19" y="11" width="3" height="2" fill={mask === 'paperbag' ? '#18181b' : '#ffffff'} />
          {mask !== 'paperbag' && (
            <>
              <rect x="15" y="11" width="1" height="2" fill="#090b10" />
              <rect x="20" y="11" width="1" height="2" fill="#090b10" />
            </>
          )}
        </>
      )}
    </svg>
  );
};

export const CrewLobbyModal: React.FC<CrewLobbyModalProps> = ({
  config,
  lanState,
  onChangeConfig,
  onConnectLan,
  onDisconnectLan,
  onStartHeist,
  onClose,
}) => {
  const [serverUrl, setServerUrl] = useState(lanState.serverUrl || 'ws://localhost:8080');
  const [editingPlayer, setEditingPlayer] = useState<1 | 2>(1);

  const activeProfile = editingPlayer === 1 ? config.player1 : config.player2;
  const updateProfile = (patch: Partial<typeof activeProfile>) => {
    if (editingPlayer === 1) {
      onChangeConfig({ ...config, player1: { ...config.player1, ...patch } });
    } else {
      onChangeConfig({ ...config, player2: { ...config.player2, ...patch } });
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Crew Customizer and LAN Lobby"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#10141e] border-2 border-stone-700 p-5 md:p-6 text-stone-100 shadow-2xl">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-4 border-b border-stone-800 pb-4 mb-5">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-wide text-amber-300">
              CREW CUSTOMIZER &amp; LAN LOBBY
            </h2>
            <p className="text-xs text-stone-400">
              Configure your bandit loadout, AI teammates, or connect to a local company WebSocket server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold bg-[#1a202e] hover:bg-[#252e42] border border-stone-700 text-stone-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Left Column: Thief Customizer */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-300">Customize Thief</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setEditingPlayer(1)}
                  className={`px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                    editingPlayer === 1
                      ? 'bg-amber-400 text-stone-950 border-amber-300'
                      : 'bg-[#171d2b] text-stone-300 border-stone-700'
                  }`}
                >
                  Player 1
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPlayer(2)}
                  className={`px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                    editingPlayer === 2
                      ? 'bg-amber-400 text-stone-950 border-amber-300'
                      : 'bg-[#171d2b] text-stone-300 border-stone-700'
                  }`}
                >
                  Player 2
                </button>
              </div>
            </div>

            {/* Live Pixel Preview + Name */}
            <div className="flex items-center gap-3">
              <ThiefPreviewSvg suit={activeProfile.suit} mask={activeProfile.mask} />
              <div className="flex-1">
                <label htmlFor="thief-name-input" className="block text-xs text-stone-400 mb-1">
                  Codename
                </label>
                <input
                  id="thief-name-input"
                  type="text"
                  maxLength={14}
                  value={activeProfile.name}
                  onChange={(e) => updateProfile({ name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#0b0e15] border border-stone-700 focus:border-amber-400 outline-none text-white"
                  placeholder="Shadow"
                />
              </div>
            </div>

            {/* Suit Color Picker */}
            <div>
              <div className="text-xs text-stone-400 mb-1.5">
                Suit Color · <span className="text-stone-200">{SUIT_PALETTES[activeProfile.suit].name}</span>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {SUIT_LIST.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={s.name}
                    onClick={() => updateProfile({ suit: s.id })}
                    className={`h-8 border-2 cursor-pointer transition-transform ${
                      activeProfile.suit === s.id
                        ? 'border-white scale-105'
                        : 'border-stone-800 hover:border-stone-500'
                    }`}
                    style={{ backgroundColor: s.body }}
                  />
                ))}
              </div>
            </div>

            {/* Mask Style Picker */}
            <div>
              <div className="text-xs text-stone-400 mb-1.5">Mask Style</div>
              <div className="grid grid-cols-2 gap-1.5">
                {MASK_CATALOG.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateProfile({ mask: m.id as MaskStyleId })}
                    className={`px-2.5 py-2 text-left text-xs border cursor-pointer transition-colors ${
                      activeProfile.mask === m.id
                        ? 'bg-[#1c2538] border-amber-400 text-amber-200'
                        : 'bg-[#0d111a] border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    <div className="font-semibold">{m.name}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Starting Gadget Picker */}
            <div>
              <div className="text-xs text-stone-400 mb-1.5">Starting Gadget ([Q] Cooldown)</div>
              <div className="grid grid-cols-2 gap-1.5">
                {GADGET_LIST.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => updateProfile({ gadget: g.id as GadgetId })}
                    className={`px-2.5 py-2 text-left border cursor-pointer transition-colors ${
                      activeProfile.gadget === g.id
                        ? 'bg-[#1c2538] border-amber-400 text-white'
                        : 'bg-[#0d111a] border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    <div className="text-xs font-semibold flex items-center justify-between">
                      <span>{g.name}</span>
                      <span className="font-mono-num text-[10px] text-stone-400">{g.cooldown}s</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">{g.shortRole}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Heist Setup & LAN WebSocket */}
          <div className="space-y-4">
            {/* Map Selection */}
            <div>
              <label htmlFor="lobby-map-select" className="block text-xs text-stone-400 mb-1.5">
                Heist Location
              </label>
              <select
                id="lobby-map-select"
                value={config.mapId}
                onChange={(e) => onChangeConfig({ ...config, mapId: e.target.value as HeistConfig['mapId'] })}
                className="w-full px-3 py-2 text-sm bg-[#0b0e15] border border-stone-700 text-stone-100 focus:border-amber-400 outline-none"
              >
                {MAP_CATALOG.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.difficulty})
                  </option>
                ))}
              </select>
            </div>

            {/* Play Mode & AI Crew Count */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-stone-400 mb-1.5">Game Mode</div>
                <select
                  aria-label="Game Mode"
                  value={config.mode}
                  onChange={(e) =>
                    onChangeConfig({ ...config, mode: e.target.value as HeistConfig['mode'] })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-[#0b0e15] border border-stone-700 text-stone-100"
                >
                  <option value="solo_ai">Solo + AI Crew</option>
                  <option value="local_2p">2P Local Couch</option>
                  <option value="lan">LAN WebSocket</option>
                </select>
              </div>
              <div>
                <div className="text-xs text-stone-400 mb-1.5">AI Crewmates ({config.botCount})</div>
                <div className="flex gap-1">
                  {[0, 1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => onChangeConfig({ ...config, botCount: n })}
                      className={`flex-1 py-2 text-xs font-mono-num font-bold border cursor-pointer ${
                        config.botCount === n
                          ? 'bg-amber-400 text-stone-950 border-amber-300'
                          : 'bg-[#0b0e15] text-stone-300 border-stone-700 hover:border-stone-500'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* LAN WebSocket Connection */}
            <div className="border border-stone-800 bg-[#0b0e15] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-200">LAN WebSocket Server</span>
                <span className="text-[11px] font-mono-num text-stone-400">
                  {lanState.status === 'connected'
                    ? 'Connected'
                    : lanState.status === 'connecting'
                    ? 'Connecting...'
                    : lanState.status === 'error'
                    ? 'Offline'
                    : 'Not Connected'}
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="LAN WebSocket Server URL"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="ws://192.168.1.50:8080"
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono-num bg-[#111622] border border-stone-700 text-stone-100 focus:border-amber-400 outline-none"
                />
                {lanState.status === 'connected' ? (
                  <button
                    type="button"
                    onClick={onDisconnectLan}
                    className="px-3 py-1.5 text-xs font-semibold bg-red-900/80 hover:bg-red-800 text-red-100 border border-red-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onConnectLan(serverUrl)}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#1c2538] hover:bg-[#27344f] text-amber-300 border border-amber-500/60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Connect
                  </button>
                )}
              </div>
              {lanState.errorMessage && (
                <p className="text-[11px] text-amber-300 leading-snug">{lanState.errorMessage}</p>
              )}
              {lanState.players.length > 0 && (
                <div className="pt-1 text-xs text-stone-300">
                  Connected Crew: {lanState.players.map((p) => p.profile.name).join(' · ')}
                </div>
              )}
            </div>

            {/* Visual Preferences */}
            <label className="flex items-center justify-between text-xs text-stone-300 cursor-pointer py-1">
              <span>Noir Vignette &amp; CRT Scanlines</span>
              <input
                type="checkbox"
                checked={config.scanlines}
                onChange={(e) => onChangeConfig({ ...config, scanlines: e.target.checked })}
                className="accent-amber-400 w-4 h-4"
              />
            </label>

            <div className="pt-2">
              <button
                type="button"
                onClick={onStartHeist}
                className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-extrabold text-xl tracking-wide uppercase border-2 border-amber-200 cursor-pointer shadow-[0_4px_0_#92400e]"
              >
                Launch Heist
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
