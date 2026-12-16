import { WS_BASE_URL } from '@/services/api';
import { getAccessToken } from '@/services/secureStorage';

export type WsListener = (data: any) => void;

class SpeakMateWSClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<WsListener>>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private shouldReconnect = false;
  private activeSessionId: string | null = null;
  private reconnectAttempt = 0;

  async connect(): Promise<void> {
    this.shouldReconnect = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const token = await getAccessToken();
    if (!token) return;

    const url = `${WS_BASE_URL}/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.startHeartbeat();
      if (this.activeSessionId) {
        this.send('join_room', { session_id: this.activeSessionId });
        this.send('resync_session', { session_id: this.activeSessionId });
      }
      this.emit('ws_connected', {});
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg?.event) {
          this.emit(msg.event, msg.data ?? {});
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      this.emit('ws_error', {});
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      this.ws = null;
      this.emit('ws_disconnected', {});
      if (this.shouldReconnect) {
        const delay = Math.min(15000, 1000 * Math.pow(2, this.reconnectAttempt));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.connect();
        }, delay);
      }
    };
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.activeSessionId = null;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  joinSessionRoom(sessionId: string): void {
    this.activeSessionId = sessionId;
    this.send('join_room', { session_id: sessionId });
  }

  leaveSessionRoom(sessionId: string): void {
    if (this.activeSessionId === sessionId) {
      this.activeSessionId = null;
    }
    this.send('leave_room', { session_id: sessionId });
  }

  send(event: string, data: Record<string, unknown> = {}): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify({ event, data }));
    return true;
  }

  on(event: string, listener: WsListener): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  private emit(event: string, data: any): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(data);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.send('ping', {});
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}

export const wsClient = new SpeakMateWSClient();
