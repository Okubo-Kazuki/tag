import Peer, { type DataConnection } from 'peerjs';
import type { NetMessage } from '../game/types';

const ROOM_PREFIX = 'onitag-arena-2026-';

export type ConnectionStatus = 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'error';

export interface PeerCallbacks {
  onStatusChange: (status: ConnectionStatus, detail?: string) => void;
  onMessage: (msg: NetMessage) => void;
  onDisconnect: () => void;
}

export function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export class PeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: PeerCallbacks;
  public roomCode = '';
  public isHost = false;

  constructor(callbacks: PeerCallbacks) {
    this.callbacks = callbacks;
  }

  public createRoom(): void {
    this.cleanup();
    this.isHost = true;
    this.roomCode = generateRoomCode();
    this.callbacks.onStatusChange('creating', 'ルームを作成中...');

    const peerId = ROOM_PREFIX + this.roomCode;
    const peer = new Peer(peerId, {
      debug: 0,
    });
    this.peer = peer;

    peer.on('open', () => {
      this.callbacks.onStatusChange('waiting', '相手の参加を待っています');
    });

    peer.on('connection', (connection) => {
      // Only allow 1v1 (first guest wins)
      if (this.conn && this.conn.open) {
        connection.close();
        return;
      }
      this.attachConnection(connection);
    });

    peer.on('error', (err) => {
      const msg =
        err.type === 'unavailable-id'
          ? 'ルーム番号が重複しました。もう一度お試しください。'
          : `通信エラー: ${err.message || err.type}`;
      this.callbacks.onStatusChange('error', msg);
    });
  }

  public joinRoom(code: string): void {
    const cleaned = code.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      this.callbacks.onStatusChange('error', '4桁のルーム番号を入力してください');
      return;
    }

    this.cleanup();
    this.isHost = false;
    this.roomCode = cleaned;
    this.callbacks.onStatusChange('connecting', `ルーム ${cleaned} に接続中...`);

    const peer = new Peer({
      debug: 0,
    });
    this.peer = peer;

    peer.on('open', () => {
      const targetId = ROOM_PREFIX + cleaned;
      const conn = peer.connect(targetId, { reliable: true });
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      const msg =
        err.type === 'peer-unavailable'
          ? `ルーム ${cleaned} が見つかりませんでした。番号を確認してください。`
          : `接続エラー: ${err.message || err.type}`;
      this.callbacks.onStatusChange('error', msg);
    });
  }

  private attachConnection(conn: DataConnection): void {
    this.conn = conn;

    conn.on('open', () => {
      this.callbacks.onStatusChange('connected', 'マッチング完了！');
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in data) {
        this.callbacks.onMessage(data as NetMessage);
      }
    });

    conn.on('close', () => {
      this.callbacks.onDisconnect();
    });

    conn.on('error', () => {
      this.callbacks.onStatusChange('error', '相手との接続が切れました');
    });
  }

  public send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      this.conn.send(msg);
    }
  }

  public isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  public cleanup(): void {
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}
