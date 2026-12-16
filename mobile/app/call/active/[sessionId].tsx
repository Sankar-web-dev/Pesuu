import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { CircularProgress } from '@/components/ui/CircularProgress';
import { Screen } from '@/components/ui/Screen';
import { WaveformIndicator } from '@/components/ui/WaveformIndicator';
import { GENERAL_ICEBREAKERS, getPromptsForTopic } from '@/constants/prompts';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { webrtcService } from '@/services/webrtcService';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import { useCallStore } from '@/stores/callStore';
import { formatTimerMMSS } from '@/utils/date';

export default function ActiveVoiceCallScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);

  const {
    connectionState,
    isMuted,
    isSpeakerOn,
    startedAt,
    maxDurationSeconds,
    warningMessage,
    warningLevel,
    setCallSession,
    setStartedAt,
  } = useCallStore();

  const [nowMs, setNowMs] = useState(Date.now());
  const [promptsOpen, setPromptsOpen] = useState(false);
  const endingRef = useRef(false);

  const sessionQuery = useQuery({
    queryKey: ['active-session', sessionId],
    queryFn: () => api.getSession(sessionId!),
    enabled: Boolean(sessionId),
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    let mounted = true;

    async function initCall() {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert(
            'Microphone Permission Needed',
            'SpeakMate needs microphone access for voice calling.',
            [{ text: 'OK', onPress: () => router.back() }]
          );
          return;
        }
      }

      try {
        const s = await api.getSession(sessionId!);
        if (!mounted) return;
        setCallSession(sessionId!, s.max_duration_seconds);
        if (s.started_at) {
          setStartedAt(s.started_at);
        }
        await webrtcService.startCall(sessionId!);
      } catch (err: any) {
        if (mounted) {
          Alert.alert('Call Connection Failed', err?.message || 'Unable to start audio call.');
        }
      }
    }

    initCall();

    const unsubEnded = wsClient.on('call_ended', async (data) => {
      if (data.session_id !== sessionId || endingRef.current) return;
      endingRef.current = true;
      await webrtcService.cleanup();
      router.replace(`/call/completed/${sessionId}`);
    });

    return () => {
      mounted = false;
      unsubEnded();
      webrtcService.cleanup();
    };
  }, [sessionId, router, setCallSession, setStartedAt]);

  const session = sessionQuery.data;
  const partner = session
    ? session.participant_a.id === user?.id
      ? session.participant_b
      : session.participant_a
    : null;

  const elapsedSeconds = startedAt
    ? Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000))
    : 0;
  const remainingSeconds = Math.max(0, maxDurationSeconds - elapsedSeconds);
  const progressRatio = maxDurationSeconds > 0 ? remainingSeconds / maxDurationSeconds : 1;

  const handleEndCall = () => {
    Alert.alert('End Call', 'Are you sure you want to end the conversation now?', [
      { text: 'Continue Talking', style: 'cancel' },
      {
        text: 'End Call',
        style: 'destructive',
        onPress: async () => {
          if (endingRef.current) return;
          endingRef.current = true;
          try {
            await api.endSession(sessionId!, 'user_ended');
          } catch {
            wsClient.send('end_call', { session_id: sessionId, reason: 'user_ended' });
          }
          await webrtcService.cleanup();
          router.replace(`/call/completed/${sessionId}`);
        },
      },
    ]);
  };

  const topicPrompts = session ? getPromptsForTopic(session.topic) : GENERAL_ICEBREAKERS;

  return (
    <Screen hideOfflineBanner contentStyle={styles.container}>
      <View style={styles.topSection}>
        <Badge label={session?.topic || 'Speaking Practice'} tone="primary" />
        <Text style={[styles.sessionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
          {session?.title || 'Live Voice Session'}
        </Text>
      </View>

      {warningMessage && (
        <View
          style={[
            styles.warningBanner,
            {
              backgroundColor:
                warningLevel === 'ten_seconds' ? colors.errorSoft : colors.warningSoft,
            },
          ]}
        >
          <AlertTriangle
            size={16}
            color={warningLevel === 'ten_seconds' ? colors.error : colors.warning}
          />
          <Text
            style={[
              styles.warningText,
              { color: warningLevel === 'ten_seconds' ? colors.error : colors.textPrimary },
            ]}
          >
            {warningMessage}
          </Text>
        </View>
      )}

      <View style={styles.centerSection}>
        <Avatar name={partner?.full_name} avatarId={partner?.avatar_url} size={86} />
        <Text style={[styles.partnerName, { color: colors.textPrimary }]}>
          {partner?.full_name || 'Connecting Partner...'}
        </Text>
        <Text style={[styles.statusText, { color: connectionState === 'connected' ? colors.success : colors.warning }]}>
          {connectionState === 'connected'
            ? 'Connected'
            : connectionState === 'reconnecting'
            ? 'Reconnecting audio...'
            : 'Establishing audio...'}
        </Text>

        <View style={{ marginVertical: SPACING.md }}>
          <WaveformIndicator active={connectionState === 'connected' && !isMuted} />
        </View>

        <CircularProgress
          size={156}
          strokeWidth={10}
          progress={progressRatio}
          color={remainingSeconds <= 60 ? colors.warning : colors.primary}
          label={formatTimerMMSS(remainingSeconds)}
          sublabel={startedAt ? `Elapsed ${formatTimerMMSS(elapsedSeconds)}` : 'Waiting timer'}
        />
      </View>

      {/* Call Controls */}
      <View style={styles.controlsWrap}>
        <View style={styles.secondaryControls}>
          <Pressable
            onPress={() => webrtcService.setMuted(!isMuted)}
            style={[
              styles.controlBtn,
              {
                backgroundColor: isMuted ? colors.errorSoft : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            {isMuted ? (
              <MicOff size={22} color={colors.error} />
            ) : (
              <Mic size={22} color={colors.textPrimary} />
            )}
            <Text style={[styles.controlLabel, { color: isMuted ? colors.error : colors.textPrimary }]}>
              {isMuted ? 'Unmute' : 'Mute'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => webrtcService.setSpeaker(!isSpeakerOn)}
            style={[
              styles.controlBtn,
              {
                backgroundColor: isSpeakerOn ? colors.primarySoft : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            {isSpeakerOn ? (
              <Volume2 size={22} color={colors.primary} />
            ) : (
              <VolumeX size={22} color={colors.textPrimary} />
            )}
            <Text style={[styles.controlLabel, { color: isSpeakerOn ? colors.primary : colors.textPrimary }]}>
              {isSpeakerOn ? 'Speaker' : 'Earpiece'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setPromptsOpen(true)}
            style={[
              styles.controlBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <MessageSquareText size={22} color={colors.accent} />
            <Text style={[styles.controlLabel, { color: colors.textPrimary }]}>Prompts</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={handleEndCall}
          style={[styles.endCallBtn, { backgroundColor: colors.error }]}
        >
          <PhoneOff size={24} color="#FFFFFF" />
          <Text style={styles.endCallText}>End Call</Text>
        </Pressable>
      </View>

      {/* Non-interrupting Conversation Prompts Bottom Sheet */}
      <Modal visible={promptsOpen} transparent animationType="slide">
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
                Conversation Prompts
              </Text>
              <Pressable onPress={() => setPromptsOpen(false)} style={{ padding: 4 }}>
                <X size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
              Ideas for {session?.topic || 'your conversation'} (offline — your call stays active)
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {[...topicPrompts, ...GENERAL_ICEBREAKERS].map((prompt, idx) => (
                <View
                  key={idx}
                  style={[styles.promptCard, { backgroundColor: colors.elevated }]}
                >
                  <Text style={[styles.promptText, { color: colors.textPrimary }]}>{prompt}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: 'space-between', paddingVertical: SPACING.xl },
  topSection: { alignItems: 'center', gap: 6 },
  sessionTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 10,
    borderRadius: RADIUS.md,
  },
  warningText: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  centerSection: { alignItems: 'center' },
  partnerName: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginTop: 12 },
  statusText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginTop: 4 },
  controlsWrap: { gap: SPACING.lg },
  secondaryControls: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  controlBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  controlLabel: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  endCallBtn: {
    height: 54,
    borderRadius: RADIUS.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  endCallText: { color: '#FFF', fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  sheetSub: { fontSize: TYPOGRAPHY.size.xs, marginTop: 4, marginBottom: SPACING.md },
  promptCard: { padding: 14, borderRadius: RADIUS.md, marginBottom: 10 },
  promptText: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, fontFamily: TYPOGRAPHY.fontFamily.medium },
});
