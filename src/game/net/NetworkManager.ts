import { EmoteId, LanPacket, PlayerCustomization } from '../types';

export type LanConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface LanLobbyState {
  status: LanConnectionStatus;
  serverUrl: string;
  errorMessage: string | null;
  players: Array<{
    playerId: string;
    profile: PlayerCustomization;
    ready: boolean;
  }>;
}

/**
 * Clean LAN WebSocket Client ready to connect to a local company heist server (ws://<ip>:8080).
 * Supports JOIN, LOBBY_UPDATE, INPUT, STATE_SNAPSHOT, EMOTE, and HEIST_END packets.
 */
export class NetworkManager {
  private ws: WebSocket | null = null;
  private status: LanConnectionStatus = 'disconnected';
  private serverUrl = 'ws://localhost:8080';
  private errorMessage: string | null = null;
  private localPlayerId = `thief_${Math.random().toString(36).slice(2, 8)}`;
  private players: LanLobbyState['players'] = [];
  private seq = 0;

  private listeners = new Set<(state: LanLobbyState) => void>();
  private packetListeners = new Set<(packet: LanPacket) => void>();

  public getState(): LanLobbyState {
    return {
      status: this.status,
      serverUrl: this.serverUrl,
      errorMessage: this.errorMessage,
      players: [...this.players],
    };
  }

  public subscribe(fn: (state: LanLobbyState) => void): () => void {
    this.listeners.add(fn);
    fn(this.getState());
    return () => {
      this.listeners.delete(fn);
    };
  }

  public onPacket(fn: (packet: LanPacket) => void): () => void {
    this.packetListeners.add(fn);
    return () => {
      this.packetListeners.delete(fn);
    };
  }

  private emitState(): void {
    const snap = this.getState();
    this.listeners.forEach((fn) => fn(snap));
  }

  public connect(url: string, profile: PlayerCustomization): void {
    this.disconnect();
    const trimmed = url.trim();
    if (!trimmed.startsWith('ws://') && !trimmed.startsWith('wss://')) {
      this.status = 'error';
      this.errorMessage = 'Server URL must start with ws:// or wss:// (e.g. ws://192.168.1.50:8080)';
      this.emitState();
      return;
    }

    this.serverUrl = trimmed;
    this.status = 'connecting';
    this.errorMessage = null;
    this.emitState();

    try {
      const ws = new WebSocket(trimmed);
      this.ws = ws;

      ws.onopen = () => {
        this.status = 'connected';
        this.errorMessage = null;
        this.send({
          type: 'JOIN',
          playerId: this.localPlayerId,
          profile,
        });
        this.emitState();
      };

      ws.onmessage = (evt) => {
        try {
          const packet = JSON.parse(String(evt.data)) as LanPacket;
          if (packet.type === 'LOBBY_UPDATE') {
            this.players = packet.players;
            this.emitState();
          }
          this.packetListeners.forEach((fn) => fn(packet));
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onerror = () => {
        this.status = 'error';
        this.errorMessage = `Unable to reach LAN server at ${trimmed}. You can still play Solo + AI Crew or 2P Local Couch!`;
        this.emitState();
      };

      ws.onclose = () => {
        if (this.status === 'connected' || this.status === 'connecting') {
          this.status = 'disconnected';
          this.emitState();
        }
        this.ws = null;
      };
    } catch {
      this.status = 'error';
      this.errorMessage = `Failed to initialize WebSocket connection to ${trimmed}.`;
      this.emitState();
    }
  }

  public send(packet: LanPacket): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(packet));
  }

  public sendInput(
    moveX: number,
    moveY: number,
    aimAngle: number,
    grabHeld: boolean,
    divePressed: boolean,
    shovePressed: boolean,
    gadgetPressed: boolean
  ): void {
    this.send({
      type: 'INPUT',
      playerId: this.localPlayerId,
      seq: ++this.seq,
      moveX,
      moveY,
      aimAngle,
      grabHeld,
      divePressed,
      shovePressed,
      gadgetPressed,
    });
  }

  public sendEmote(emote: EmoteId): void {
    this.send({
      type: 'EMOTE',
      playerId: this.localPlayerId,
      emote,
    });
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
    this.status = 'disconnected';
    this.players = [];
    this.errorMessage = null;
    this.emitState();
  }
}
