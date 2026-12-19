import { useCallback, useEffect, useRef, useState } from 'react';
import { CrewLobbyModal } from './components/CrewLobbyModal';
import { HeistHud } from './components/HeistHud';
import { NewspaperModal } from './components/NewspaperModal';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { GameEngine } from './game/GameEngine';
import { LanLobbyState } from './game/net/NetworkManager';
import { loadLeaderboard } from './game/rules';
import {
  AppScreen,
  HeistConfig,
  HeistSummary,
  HudSnapshot,
  LeaderboardEntry,
  MapId,
} from './game/types';

const DEFAULT_CONFIG: HeistConfig = {
  mapId: 'museum',
  mode: 'solo_ai',
  botCount: 2,
  player1: {
    name: 'Shadow',
    suit: 'midnight',
    mask: 'domino',
    gadget: 'grapple',
  },
  player2: {
    name: 'Velvet',
    suit: 'crimson',
    mask: 'cat',
    gadget: 'emp',
  },
  scanlines: true,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [config, setConfig] = useState<HeistConfig>(DEFAULT_CONFIG);
  const [screen, setScreen] = useState<AppScreen>('title');
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<HeistSummary | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [lanState, setLanState] = useState<LanLobbyState>({
    status: 'disconnected',
    serverUrl: 'ws://localhost:8080',
    errorMessage: null,
    players: [],
  });

  const configRef = useRef(config);
  configRef.current = config;

  // Mount GameEngine strictly once so HUD state updates never recreate the canvas!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, configRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onScreenChange: (nextScreen) => setScreen(nextScreen),
      onHeistComplete: (sum) => {
        setSummary(sum);
        setLeaderboard(loadLeaderboard());
      },
    });

    engineRef.current = engine;
    const unsubLan = engine.net.subscribe((st) => setLanState(st));

    // Support ?autostart=1 to jump directly into active gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startHeist(configRef.current, false);
    }

    return () => {
      unsubLan();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const updateConfig = useCallback((next: HeistConfig) => {
    setConfig(next);
    engineRef.current?.updateConfig(next);
  }, []);

  const handleSelectMap = useCallback(
    (mapId: MapId) => {
      updateConfig({ ...configRef.current, mapId });
    },
    [updateConfig]
  );

  const handleStartSolo = useCallback(() => {
    const next: HeistConfig = {
      ...configRef.current,
      mode: 'solo_ai',
      botCount: Math.max(1, configRef.current.botCount),
    };
    setConfig(next);
    setLobbyOpen(false);
    setSummary(null);
    engineRef.current?.startHeist(next);
  }, []);

  const handleStartLocal2P = useCallback(() => {
    const next: HeistConfig = {
      ...configRef.current,
      mode: 'local_2p',
      botCount: Math.min(2, configRef.current.botCount),
    };
    setConfig(next);
    setLobbyOpen(false);
    setSummary(null);
    engineRef.current?.startHeist(next);
  }, []);

  const handleLaunchFromLobby = useCallback(() => {
    setLobbyOpen(false);
    setSummary(null);
    engineRef.current?.startHeist(configRef.current);
  }, []);

  const handlePlayAgain = useCallback(() => {
    setSummary(null);
    engineRef.current?.startHeist(configRef.current);
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setSummary(null);
    engineRef.current?.returnToTitle();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#06080c] flex items-center justify-center">
      {/* Isolated Native 480x270 Pixel Canvas upscaled crisply */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        width={480}
        height={270}
        className="block w-full h-full object-contain pixel-canvas cursor-crosshair"
      />

      {/* Title Screen Overlay over Live Animated Museum Diorama */}
      {screen === 'title' && (
        <TitleOverlay
          config={config}
          lobbyOpen={lobbyOpen}
          onSelectMap={handleSelectMap}
          onStartSolo={handleStartSolo}
          onStartLocal2P={handleStartLocal2P}
          onOpenLobby={() => setLobbyOpen(true)}
        />
      )}

      {/* Crew Customizer & LAN WebSocket Lobby Modal */}
      {screen === 'title' && lobbyOpen && (
        <CrewLobbyModal
          config={config}
          lanState={lanState}
          onChangeConfig={updateConfig}
          onConnectLan={(url) => engineRef.current?.net.connect(url, configRef.current.player1)}
          onDisconnectLan={() => engineRef.current?.net.disconnect()}
          onStartHeist={handleLaunchFromLobby}
          onClose={() => setLobbyOpen(false)}
        />
      )}

      {/* Diegetic Corner HUD during Active Gameplay */}
      {screen === 'playing' && hud && (
        <HeistHud
          hud={hud}
          onPause={() => engineRef.current?.pause()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onToggleScanlines={() => engineRef.current?.toggleScanlines()}
          onExtractNow={() => engineRef.current?.finishHeistEarly()}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && hud && (
        <PauseModal
          hud={hud}
          onResume={() => engineRef.current?.resume()}
          onRestart={handlePlayAgain}
          onExtractNow={() => engineRef.current?.finishHeistEarly()}
          onReturnToTitle={handleReturnToTitle}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onToggleScanlines={() => engineRef.current?.toggleScanlines()}
        />
      )}

      {/* THE DAILY PIXEL Post-Heist Newspaper Screen */}
      {screen === 'gameover' && summary && (
        <NewspaperModal
          summary={summary}
          leaderboard={leaderboard}
          onPlayAgain={handlePlayAgain}
          onReturnToTitle={handleReturnToTitle}
        />
      )}
    </main>
  );
}
