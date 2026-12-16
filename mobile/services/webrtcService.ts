import {
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
} from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';
import { api } from '@/services/api';
import { wsClient } from '@/services/wsClient';
import { useCallStore } from '@/stores/callStore';

class WebRTCService {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private unsubscribers: (() => void)[] = [];
  private activeSessionId: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  async startCall(sessionId: string): Promise<void> {
    await this.cleanup(false);
    this.activeSessionId = sessionId;

    const store = useCallStore.getState();
    store.setConnectionState('connecting');

    // Start Android/iOS voice call audio routing (earpiece default, speaker toggleable)
    try {
      InCallManager.start({ media: 'audio', auto: true });
      InCallManager.setForceSpeakerphoneOn(false);
      InCallManager.setKeepScreenOn(true);
    } catch {
      // Safe fallback if native InCallManager is unavailable in tests
    }

    // Request microphone audio only (with echo cancellation & noise suppression)
    const stream = (await mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      } as any,
      video: false,
    })) as MediaStream;
    this.localStream = stream;

    this.subscribeSignaling(sessionId);
    await this.createAndSendOffer(sessionId);
  }

  private subscribeSignaling(sessionId: string): void {
    this.clearListeners();
    const store = useCallStore.getState();

    this.unsubscribers.push(
      wsClient.on('webrtc_answer', async (data) => {
        if (data.session_id !== sessionId || !this.pc) return;
        try {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription({ sdp: data.sdp, type: data.type || 'answer' })
          );
        } catch {
          // Ignore stale answer
        }
      }),
      wsClient.on('ice_candidate', async (data) => {
        if (data.session_id !== sessionId || !this.pc || !data.candidate) return;
        try {
          await this.pc.addIceCandidate(
            new RTCIceCandidate({
              candidate: data.candidate,
              sdpMid: data.sdpMid ?? '0',
              sdpMLineIndex: data.sdpMLineIndex ?? 0,
            })
          );
        } catch {
          // Ignore invalid candidate
        }
      }),
      wsClient.on('call_started', (data) => {
        if (data.session_id !== sessionId) return;
        store.setStartedAt(data.started_at);
        store.setRemoteActive(true);
        store.setConnectionState('connected');
      }),
      wsClient.on('call_warning', (data) => {
        if (data.session_id !== sessionId) return;
        store.setWarning(data.level, data.message);
      }),
      wsClient.on('call_status', (data) => {
        if (data.session_id !== sessionId) return;
        if (data.started_at) {
          store.setStartedAt(data.started_at);
        }
      }),
      wsClient.on('ws_connected', () => {
        if (this.activeSessionId === sessionId) {
          wsClient.joinSessionRoom(sessionId);
          if (this.pc?.connectionState === 'disconnected' || this.pc?.connectionState === 'failed') {
            this.createAndSendOffer(sessionId);
          }
        }
      })
    );
  }

  private async createAndSendOffer(sessionId: string): Promise<void> {
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore
      }
      this.pc = null;
    }

    const iceConfig = await api.getIceConfig(sessionId);
    const pc = new RTCPeerConnection({
      iceServers: iceConfig.ice_servers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    });
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !useCallStore.getState().isMuted;
        pc.addTrack(track, this.localStream);
      }
    }

    (pc as any).onicecandidate = (event: any) => {
      if (event?.candidate) {
        wsClient.send('ice_candidate', {
          session_id: sessionId,
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    (pc as any).ontrack = (event: any) => {
      if (event?.streams?.[0]) {
        this.remoteStream = event.streams[0];
        useCallStore.getState().setRemoteActive(true);
      }
    };

    (pc as any).onconnectionstatechange = () => {
      const state = (pc as any).connectionState || 'connecting';
      useCallStore.getState().setConnectionState(state);
      if (state === 'disconnected' || state === 'failed') {
        this.scheduleReconnect(sessionId);
      }
    };

    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    } as any);
    await pc.setLocalDescription(offer);

    wsClient.joinSessionRoom(sessionId);
    wsClient.send('webrtc_offer', {
      session_id: sessionId,
      sdp: offer.sdp,
      type: offer.type,
    });
  }

  private scheduleReconnect(sessionId: string): void {
    if (this.reconnectTimer || this.activeSessionId !== sessionId) return;
    useCallStore.getState().setConnectionState('reconnecting');
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.activeSessionId === sessionId) {
        try {
          await this.createAndSendOffer(sessionId);
        } catch {
          this.scheduleReconnect(sessionId);
        }
      }
    }, 2500);
  }

  setMuted(muted: boolean): void {
    useCallStore.getState().setMuted(muted);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  setSpeaker(speakerOn: boolean): void {
    useCallStore.getState().setSpeakerOn(speakerOn);
    try {
      InCallManager.setForceSpeakerphoneOn(speakerOn);
    } catch {
      // Ignore if unsupported
    }
  }

  private clearListeners(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
  }

  async cleanup(resetStore = true): Promise<void> {
    this.activeSessionId = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearListeners();
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore
      }
      this.pc = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.remoteStream = null;
    try {
      InCallManager.setKeepScreenOn(false);
      InCallManager.stop();
    } catch {
      // Ignore
    }
    if (resetStore) {
      useCallStore.getState().resetCall();
    }
  }
}

export const webrtcService = new WebRTCService();
