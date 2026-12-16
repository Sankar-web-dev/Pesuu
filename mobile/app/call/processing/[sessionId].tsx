import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { wsClient } from '@/services/wsClient';

const STAGES = [
  { key: 'SAVING', label: 'Saving conversation' },
  { key: 'PROCESSING_AUDIO', label: 'Processing audio' },
  { key: 'ANALYSING', label: 'Analysing communication' },
  { key: 'GENERATING_FEEDBACK', label: 'Generating feedback' },
  { key: 'PREPARING_REPORT', label: 'Preparing your report' },
];

const STAGE_ORDER: Record<string, number> = {
  SAVING: 0,
  PROCESSING_AUDIO: 1,
  ANALYSING: 2,
  GENERATING_FEEDBACK: 3,
  PREPARING_REPORT: 4,
  DONE: 5,
};

export default function AIAnalysisProcessingScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { colors } = useTheme();

  const statusQuery = useQuery({
    queryKey: ['analysis-status', sessionId],
    queryFn: () => api.getAnalysisStatus(sessionId!),
    enabled: Boolean(sessionId),
    refetchInterval: 3000,
  });

  useEffect(() => {
    if (!sessionId) return;
    const unsubs = [
      wsClient.on('analysis_progress', (d) => {
        if (d.session_id === sessionId) statusQuery.refetch();
      }),
      wsClient.on('analysis_completed', (d) => {
        if (d.session_id === sessionId && d.report_id) {
          router.replace(`/feedback/${d.report_id}`);
        } else {
          statusQuery.refetch();
        }
      }),
      wsClient.on('analysis_failed', () => statusQuery.refetch()),
    ];
    return () => unsubs.forEach((u) => u());
  }, [sessionId, router, statusQuery]);

  const status = statusQuery.data;
  const activeIdx = STAGE_ORDER[status?.stage || 'SAVING'] ?? 0;
  const isFinished =
    status &&
    ['COMPLETED', 'PARTIAL', 'INSUFFICIENT_AUDIO', 'FAILED'].includes(status.processing_status) &&
    status.job_status !== 'RUNNING' &&
    status.job_status !== 'QUEUED';

  useEffect(() => {
    if (isFinished && status?.report_id && status.job_status !== 'RETRY_WAIT') {
      const t = setTimeout(() => {
        router.replace(`/feedback/${status.report_id}`);
      }, 600);
      return () => clearTimeout(t);
    }
  }, [isFinished, status, router]);

  return (
    <Screen contentStyle={styles.container}>
      <View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Conversation completed!</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          We are independently transcribing and analysing your speech. You can safely leave this screen and return anytime.
        </Text>

        <Card style={styles.card}>
          {STAGES.map((st, idx) => {
            const done = activeIdx > idx || Boolean(isFinished);
            const current = !done && activeIdx === idx;
            return (
              <View key={st.key} style={styles.stageRow}>
                {done ? (
                  <CheckCircle2 size={20} color={colors.success} />
                ) : current ? (
                  <Loader2 size={20} color={colors.primary} />
                ) : (
                  <Circle size={20} color={colors.textMuted} />
                )}
                <Text
                  style={[
                    styles.stageLabel,
                    {
                      color: done || current ? colors.textPrimary : colors.textMuted,
                      fontFamily: current
                        ? TYPOGRAPHY.fontFamily.bold
                        : TYPOGRAPHY.fontFamily.medium,
                    },
                  ]}
                >
                  {st.label}
                </Text>
              </View>
            );
          })}

          {status?.error_message && (
            <Text style={[styles.note, { color: colors.warning }]}>
              {status.error_message}
            </Text>
          )}
        </Card>
      </View>

      <View style={styles.actions}>
        {status?.report_id && (
          <Button
            title="View Report Now"
            onPress={() => router.replace(`/feedback/${status.report_id}`)}
          />
        )}
        <Button
          title="Continue in Background"
          variant="outline"
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: 'space-between', paddingVertical: SPACING.xxl },
  title: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 8 },
  subtitle: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21, marginBottom: SPACING.xl },
  card: { gap: 16 },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stageLabel: { fontSize: TYPOGRAPHY.size.md },
  note: { fontSize: TYPOGRAPHY.size.xs, marginTop: 8, lineHeight: 18 },
  actions: { gap: 12 },
});
