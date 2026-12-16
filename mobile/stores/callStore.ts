import { create } from 'zustand';

interface CallState {
  sessionId: string | null;
  connectionState: string;
  isMuted: boolean;
  isSpeakerOn: boolean;
  startedAt: string | null;
  maxDurationSeconds: number;
  warningMessage: string | null;
  warningLevel: 'one_minute' | 'ten_seconds' | null;
  remoteActive: boolean;
  setCallSession: (sessionId: string, maxDurationSeconds: number) => void;
  setConnectionState: (state: string) => void;
  setMuted: (muted: boolean) => void;
  setSpeakerOn: (speaker: boolean) => void;
  setStartedAt: (iso: string | null) => void;
  setWarning: (level: 'one_minute' | 'ten_seconds' | null, message: string | null) => void;
  setRemoteActive: (active: boolean) => void;
  resetCall: () => void;
}

export const useCallStore = create<CallState>((set) => ({
  sessionId: null,
  connectionState: 'connecting',
  isMuted: false,
  isSpeakerOn: false,
  startedAt: null,
  maxDurationSeconds: 600,
  warningMessage: null,
  warningLevel: null,
  remoteActive: false,

  setCallSession: (sessionId, maxDurationSeconds) =>
    set({ sessionId, maxDurationSeconds }),
  setConnectionState: (connectionState) => set({ connectionState }),
  setMuted: (isMuted) => set({ isMuted }),
  setSpeakerOn: (isSpeakerOn) => set({ isSpeakerOn }),
  setStartedAt: (startedAt) => set({ startedAt }),
  setWarning: (warningLevel, warningMessage) => set({ warningLevel, warningMessage }),
  setRemoteActive: (remoteActive) => set({ remoteActive }),
  resetCall: () =>
    set({
      sessionId: null,
      connectionState: 'connecting',
      isMuted: false,
      isSpeakerOn: false,
      startedAt: null,
      maxDurationSeconds: 600,
      warningMessage: null,
      warningLevel: null,
      remoteActive: false,
    }),
}));
