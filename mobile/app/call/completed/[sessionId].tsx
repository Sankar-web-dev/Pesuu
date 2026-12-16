import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Flag, Sparkles } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { formatTimerMMSS } from '@/utils/date';

export default function CallCompletedScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);

  const sessionQuery = useQuery({
    queryKey: ['completed-session', sessionId],
    queryFn: () => api.getSession(sessionId!),
    enabled: Boolean(sessionId),
  });

  const s = sessionQuery.data;
  const partner = s
    ? s.participant_a.id === user?.id
      ? s.participant_b
      : s.participant_a
    : null;

  return (
    <Screen contentStyle={styles.container}>
      <View style={styles.center}>
        <View style={[styles.iconCircle, { backgroundColor: colors.successSoft }]}>
          <CheckCircle2 size={44} color={colors.success} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Conversation Completed!</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Great job practising your spoken English today.
        </Text>

        {s && (
          <Card style={styles.card}>
            <Text style={[styles.topic, { color: colors.textPrimary }]}>{s.title}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Duration: {formatTimerMMSS(s.duration_seconds)} • Status: {s.status.replace('_', ' ')}
            </Text>
          </Card>
        )}
      </View>

      <View style={styles.actions}>
        <Button
          title="View AI Feedback Progress"
          icon={<Sparkles size={18} color="#FFF" />}
          onPress={() => router.replace(`/call/processing/${sessionId}`)}
        />
        <Button
          title="Return to Home"
          variant="outline"
          onPress={() => router.replace('/(tabs)')}
        />
        {partner && (
          <Button
            title="Report an Issue With Partner"
            variant="ghost"
            icon={<Flag size={16} color={colors.textSecondary} />}
            onPress={() =>
              router.push({
                pathname: '/safety/report',
                params: { userId: partner.id, sessionId: sessionId || '' },
              })
            }
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: 'space-between', paddingVertical: SPACING.xxxl },
  center: { alignItems: 'center', marginTop: SPACING.xl },
  iconCircle: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: SPACING.lg },
  title: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold, textAlign: 'center' },
  subtitle: { fontSize: TYPOGRAPHY.size.md, textAlign: 'center', marginTop: 6, marginBottom: SPACING.xl },
  card: { width: '100%' },
  topic: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 4 },
  meta: { fontSize: TYPOGRAPHY.size.sm },
  actions: { gap: 12 },
});
