import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Award, CalendarDays, Flame, Target, TrendingUp } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LineChartCard } from '@/components/ui/LineChartCard';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { getCachedFeedbackReports, getCachedProgressStats } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

const RANGES: { label: string; days?: number }[] = [
  { label: '7 Days', days: 7 },
  { label: '30 Days', days: 30 },
  { label: '90 Days', days: 90 },
  { label: 'All Time', days: undefined },
];

export default function ProgressDashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const user = useAuthStore((s) => s.user);
  const [rangeDays, setRangeDays] = useState<number | undefined>(30);

  const overviewQuery = useQuery({
    queryKey: ['progress-overview', rangeDays, user?.id],
    queryFn: async () => {
      if (!isOnline && user) {
        const cached = await getCachedProgressStats(user.id);
        return {
          range_days: rangeDays,
          total_conversations: cached.total_conversations,
          total_practice_minutes: cached.total_practice_minutes,
          total_speaking_minutes: cached.total_speaking_minutes,
          average_score: cached.average_score,
          recent_score: cached.recent_score,
          highest_score: cached.highest_score,
          current_streak_days: 0,
          longest_streak_days: 0,
          weekly_conversations: 0,
          weekly_goal_sessions: user.weekly_goal_sessions,
          today_practice_minutes: 0,
          daily_goal_minutes: user.daily_goal_minutes,
          daily_challenge: 'Review your cached feedback reports offline.',
          daily_challenge_completed: false,
        };
      }
      return api.getProgressOverview(rangeDays);
    },
    enabled: Boolean(user),
  });

  const historyQuery = useQuery({
    queryKey: ['progress-history', rangeDays, user?.id],
    queryFn: async () => {
      if (!isOnline && user) {
        const reps = await getCachedFeedbackReports(user.id);
        return {
          items: reps
            .filter((r) => r.overall_score != null)
            .reverse()
            .map((r) => ({
              session_id: r.session_id,
              report_id: r.id,
              date: r.created_at,
              topic: r.topic,
              overall_score: r.overall_score ?? 0,
              grammar_score: r.scores.grammar ?? 0,
              vocabulary_score: r.scores.vocabulary ?? 0,
              fluency_score: r.scores.fluency ?? 0,
              sentence_formation_score: r.scores.sentence_formation ?? 0,
              practice_minutes: Math.round(((r.metrics?.session_duration_seconds ?? 0) / 60) * 10) / 10,
              speaking_minutes: Math.round(((r.metrics?.speaking_duration_seconds ?? 0) / 60) * 10) / 10,
              filler_word_count: r.metrics?.filler_word_count ?? 0,
            })),
        };
      }
      return api.getProgressHistory(rangeDays);
    },
    enabled: Boolean(user),
  });

  const ov = overviewQuery.data;
  const history = historyQuery.data?.items ?? [];

  const toPoints = (pick: (p: (typeof history)[0]) => number) =>
    history.map((p) => ({
      label: new Date(p.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      value: pick(p),
    }));

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={overviewQuery.isRefetching}
            onRefresh={() => {
              overviewQuery.refetch();
              historyQuery.refetch();
            }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Your Progress</Text>
          <View style={styles.quickLinks}>
            <Pressable
              onPress={() => router.push('/progress/calendar')}
              style={[styles.iconPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <CalendarDays size={18} color={colors.primary} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/progress/achievements')}
              style={[styles.iconPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Award size={18} color={colors.warning} />
            </Pressable>
          </View>
        </View>

        {/* Time Range Filters */}
        <View style={styles.rangeRow}>
          {RANGES.map((r) => {
            const active = rangeDays === r.days;
            return (
              <Pressable
                key={r.label}
                onPress={() => setRangeDays(r.days)}
                style={[
                  styles.rangePill,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFF' : colors.textPrimary,
                    fontSize: 12,
                    fontFamily: TYPOGRAPHY.fontFamily.semibold,
                  }}
                >
                  {r.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {overviewQuery.isLoading || !ov ? (
          <Skeleton height={180} />
        ) : (
          <>
            <View style={styles.statsGrid}>
              <Card style={styles.statCard}>
                <Text style={[styles.statVal, { color: colors.primary }]}>{ov.total_conversations}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Conversations</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={[styles.statVal, { color: colors.accent }]}>{ov.total_speaking_minutes}m</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Speaking Time</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={[styles.statVal, { color: colors.secondary }]}>
                  {ov.average_score != null ? ov.average_score : '—'}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Average Score</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={[styles.statVal, { color: colors.success }]}>
                  {ov.highest_score != null ? ov.highest_score : '—'}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Highest Score</Text>
              </Card>
            </View>

            {/* Streaks & Weekly/Daily Goals */}
            <Card style={styles.card}>
              <View style={styles.streakRow}>
                <View style={styles.streakItem}>
                  <Flame size={20} color={colors.warning} />
                  <View>
                    <Text style={[styles.streakNum, { color: colors.textPrimary }]}>
                      {ov.current_streak_days} days
                    </Text>
                    <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Current Streak</Text>
                  </View>
                </View>
                <View style={styles.streakItem}>
                  <TrendingUp size={20} color={colors.primary} />
                  <View>
                    <Text style={[styles.streakNum, { color: colors.textPrimary }]}>
                      {ov.longest_streak_days} days
                    </Text>
                    <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Longest Streak</Text>
                  </View>
                </View>
              </View>

              <ProgressBar
                label={`Daily Practice Goal (${ov.today_practice_minutes}/${ov.daily_goal_minutes} min)`}
                value={ov.today_practice_minutes}
                max={ov.daily_goal_minutes}
                suffix="m"
                color={colors.primary}
              />
              <ProgressBar
                label={`Weekly Goal (${ov.weekly_conversations}/${ov.weekly_goal_sessions} sessions)`}
                value={ov.weekly_conversations}
                max={ov.weekly_goal_sessions}
                suffix=""
                color={colors.accent}
              />
            </Card>

            {/* Daily Challenge */}
            <Card style={[styles.card, { backgroundColor: colors.primarySoft, borderColor: 'transparent' }]}>
              <View style={styles.challengeHeader}>
                <Target size={18} color={colors.primary} />
                <Text style={[styles.challengeTitle, { color: colors.primary }]}>
                  Today&apos;s Challenge {ov.daily_challenge_completed ? '✓ Completed' : ''}
                </Text>
              </View>
              <Text style={[styles.challengeBody, { color: colors.textPrimary }]}>
                {ov.daily_challenge}
              </Text>
            </Card>

            <View style={styles.navButtons}>
              <Button
                title="Practice Calendar"
                variant="outline"
                icon={<CalendarDays size={16} color={colors.primary} />}
                onPress={() => router.push('/progress/calendar')}
                style={{ flex: 1 }}
              />
              <Button
                title="Achievements"
                variant="outline"
                icon={<Award size={16} color={colors.primary} />}
                onPress={() => router.push('/progress/achievements')}
                style={{ flex: 1 }}
              />
            </View>

            {/* Charts */}
            <LineChartCard
              title="Overall Score Improvement"
              points={toPoints((p) => p.overall_score)}
              color={colors.primary}
              maxVal={100}
            />
            <LineChartCard
              title="Grammar Improvement"
              points={toPoints((p) => p.grammar_score)}
              color={colors.secondary}
              maxVal={100}
            />
            <LineChartCard
              title="Vocabulary Improvement"
              points={toPoints((p) => p.vocabulary_score)}
              color={colors.accent}
              maxVal={100}
            />
            <LineChartCard
              title="Fluency Improvement"
              points={toPoints((p) => p.fluency_score)}
              color={colors.success}
              maxVal={100}
            />
            <LineChartCard
              title="Practice Duration (minutes)"
              points={toPoints((p) => p.practice_minutes)}
              color={colors.primaryDark}
              unit="m"
            />
            <LineChartCard
              title="Filler Word Usage Trend"
              points={toPoints((p) => p.filler_word_count)}
              color={colors.warning}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: SPACING.sm, paddingBottom: SPACING.xxxl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  title: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  quickLinks: { flexDirection: 'row', gap: 8 },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: SPACING.lg },
  rangePill: { flex: 1, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, alignItems: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: SPACING.md },
  statCard: { width: '48.4%' },
  statVal: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  statLbl: { fontSize: TYPOGRAPHY.size.xs, marginTop: 2 },
  card: { marginBottom: SPACING.md },
  streakRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: SPACING.lg },
  streakItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  streakNum: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  challengeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  challengeTitle: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.bold },
  challengeBody: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20 },
  navButtons: { flexDirection: 'row', gap: 10, marginBottom: SPACING.lg },
});
