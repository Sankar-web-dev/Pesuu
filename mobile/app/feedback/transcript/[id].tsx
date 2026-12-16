import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { getCachedFeedbackReportById } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { formatTimerMMSS } from '@/utils/date';

export default function ConversationTranscriptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const user = useAuthStore((s) => s.user);

  const reportQuery = useQuery({
    queryKey: ['feedback-report', id, user?.id],
    queryFn: async () => {
      if (!isOnline && user) {
        const cached = await getCachedFeedbackReportById(id!, user.id);
        if (cached) return cached;
      }
      return api.getFeedbackById(id!);
    },
    enabled: Boolean(id && user),
  });

  const rep = reportQuery.data;

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Your Transcript</Text>
        <View style={{ width: 28 }} />
      </View>

      {!rep ? (
        <Skeleton height={220} />
      ) : (
        <>
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>{rep.conversation_title}</Text>
              {rep.detected_language && (
                <Badge label={`Lang: ${rep.detected_language.toUpperCase()}`} tone="accent" />
              )}
            </View>
            <Text style={[styles.note, { color: colors.textSecondary }]}>
              Only your own spoken speech is shown here. Speech-to-text transcripts may contain minor transcription errors.
            </Text>
          </Card>

          {rep.segments.length > 0 ? (
            rep.segments.map((seg, idx) => (
              <Card key={idx} style={styles.segCard}>
                <Text style={[styles.ts, { color: colors.primary }]}>
                  {formatTimerMMSS(seg.start)} – {formatTimerMMSS(seg.end)}
                </Text>
                <Text style={[styles.segText, { color: colors.textPrimary }]}>{seg.text}</Text>
              </Card>
            ))
          ) : (
            <Card>
              <Text style={[styles.segText, { color: colors.textSecondary }]}>
                {rep.transcript || 'No clear spoken words were transcribed from this recording.'}
              </Text>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  card: { marginBottom: SPACING.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, flex: 1 },
  note: { fontSize: TYPOGRAPHY.size.xs, lineHeight: 18, marginTop: 6 },
  segCard: { marginBottom: 10 },
  ts: { fontSize: 11, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 4 },
  segText: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21 },
});
