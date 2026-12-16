import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  Bell,
  CalendarPlus,
  Clock,
  Compass,
  Flame,
  Lightbulb,
  MessageSquare,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { getDailyTip } from '@/constants/tips';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import {
  cacheConversations,
  cacheFeedbackReports,
  getCachedConversations,
  getCachedFeedbackReports,
  getCachedProgressStats,
} from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { formatCountdown, formatLocalDateTime } from '@/utils/date';

export default function HomeDashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const user = useAuthStore((s) => s.user);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const statsQuery = useQuery({
    queryKey: ['user-stats', user?.id],
    queryFn: async () => {
      if (!isOnline && user) {
        const cached = await getCachedProgressStats(user.id);
        return {
          today_practice_minutes: 0,
          total_conversations: cached.total_conversations,
          total_practice_minutes: cached.total_practice_minutes,
          total_speaking_minutes: cached.total_speaking_minutes,
          average_score: cached.average_score,
          current_streak_days: 0,
          longest_streak_days: 0,
        };
      }
      return api.getMyStatistics();
    },
    enabled: Boolean(user),
  });

  const upcomingQuery = useQuery({
    queryKey: ['upcoming-conversations', user?.id],
    queryFn: async () => {
      if (!isOnline) {
        const cached = await getCachedConversations();
        return cached.filter((c) => ['OPEN', 'CONFIRMED', 'WAITING', 'IN_PROGRESS'].includes(c.status));
      }
      const res = await api.getUpcomingConversations();
      await cacheConversations(res);
      return res;
    },
    enabled: Boolean(user),
  });

  const feedbackQuery = useQuery({
    queryKey: ['recent-feedback', user?.id],
    queryFn: async () => {
      if (!user) return [];
      if (!isOnline) {
        return getCachedFeedbackReports(user.id);
      }
      const res = await api.listFeedback(1);
      await cacheFeedbackReports(res.items);
      return res.items;
    },
    enabled: Boolean(user),
  });

  const notifQuery = useQuery({
    queryKey: ['notifications-unread', user?.id],
    queryFn: () => api.getNotifications(),
    enabled: Boolean(user && isOnline),
  });

  const nextConv = upcomingQuery.data?.[0];
  const recentReport = feedbackQuery.data?.[0];
  const stats = statsQuery.data;
  const unreadCount = notifQuery.data?.unread_count ?? 0;

  const greeting = (() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  const onRefresh = () => {
    statsQuery.refetch();
    upcomingQuery.refetch();
    feedbackQuery.refetch();
    if (isOnline) notifQuery.refetch();
  };

  return (
    <Screen hideOfflineBanner={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={statsQuery.isRefetching || upcomingQuery.isRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={styles.scrollContent}
      >
        {/* Top Greeting Bar */}
        <View style={styles.topBar}>
          <View style={styles.userRow}>
            <Pressable onPress={() => router.push('/(tabs)/profile')}>
              <Avatar name={user?.full_name} avatarId={user?.avatar_url} size={46} />
            </Pressable>
            <View>
              <Text style={[styles.greeting, { color: colors.textSecondary }]}>{greeting},</Text>
              <Text style={[styles.userName, { color: colors.textPrimary }]}>
                {user?.full_name?.split(' ')[0] || 'Learner'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => router.push('/notifications')}
            style={[styles.bellBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Bell size={20} color={colors.textPrimary} />
            {unreadCount > 0 && (
              <View style={[styles.unreadDot, { backgroundColor: colors.error }]}>
                <Text style={styles.unreadText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {/* Primary Action Buttons */}
        <View style={styles.ctaRow}>
          <Button
            title="Schedule Call"
            icon={<CalendarPlus size={18} color="#FFF" />}
            onPress={() => router.push('/conversations/create')}
            style={styles.ctaBtn}
          />
          <Button
            title="Find Partner"
            variant="outline"
            icon={<Compass size={18} color={colors.primary} />}
            onPress={() => router.push('/(tabs)/explore')}
            style={styles.ctaBtn}
          />
        </View>

        {/* Upcoming Conversation Card */}
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Next Conversation</Text>
        {upcomingQuery.isLoading ? (
          <Skeleton height={132} style={{ marginBottom: SPACING.lg }} />
        ) : nextConv ? (
          <Card style={styles.upcomingCard}>
            <View style={styles.cardTop}>
              <Badge
                label={nextConv.status.replace('_', ' ')}
                tone={nextConv.status === 'CONFIRMED' || nextConv.status === 'WAITING' ? 'success' : 'primary'}
              />
              <View style={styles.countdownPill}>
                <Clock size={13} color={colors.primary} />
                <Text style={[styles.countdownText, { color: colors.primary }]}>
                  {formatCountdown(nextConv.scheduled_at, nowMs)}
                </Text>
              </View>
            </View>
            <Text style={[styles.convTitle, { color: colors.textPrimary }]}>{nextConv.title}</Text>
            <Text style={[styles.convMeta, { color: colors.textSecondary }]}>
              {nextConv.topic} • {formatLocalDateTime(nextConv.scheduled_at)} •{' '}
              {Math.round(nextConv.duration_seconds / 60)} min
            </Text>
            <View style={styles.upcomingActions}>
              <Button
                title="View Details"
                variant="outline"
                onPress={() => router.push(`/conversations/${nextConv.id}`)}
                style={{ flex: 1, height: 42 }}
              />
              {['CONFIRMED', 'WAITING', 'IN_PROGRESS'].includes(nextConv.status) &&
                new Date(nextConv.scheduled_at).getTime() - nowMs <= 10 * 60 * 1000 && (
                  <Button
                    title="Join Room"
                    onPress={() => router.push(`/conversations/${nextConv.id}`)}
                    style={{ flex: 1, height: 42 }}
                  />
                )}
            </View>
          </Card>
        ) : (
          <Card style={styles.upcomingCard}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No upcoming sessions scheduled
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Create a 10-minute practice request or browse open sessions on Explore to start speaking.
            </Text>
          </Card>
        )}

        {/* Stats Grid */}
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Your Activity</Text>
        <View style={styles.statsGrid}>
          <Card style={styles.statCard}>
            <Clock size={18} color={colors.primary} />
            <Text style={[styles.statVal, { color: colors.textPrimary }]}>
              {stats ? `${stats.today_practice_minutes}m` : '0m'}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Today&apos;s Practice</Text>
          </Card>
          <Card style={styles.statCard}>
            <MessageSquare size={18} color={colors.accent} />
            <Text style={[styles.statVal, { color: colors.textPrimary }]}>
              {stats?.total_conversations ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Completed Calls</Text>
          </Card>
          <Card style={styles.statCard}>
            <TrendingUp size={18} color={colors.secondary} />
            <Text style={[styles.statVal, { color: colors.textPrimary }]}>
              {stats?.average_score != null ? `${stats.average_score}` : '—'}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Avg Score</Text>
          </Card>
          <Card style={styles.statCard}>
            <Flame size={18} color={colors.warning} />
            <Text style={[styles.statVal, { color: colors.textPrimary }]}>
              {stats?.current_streak_days ?? 0}d
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Current Streak</Text>
          </Card>
        </View>

        {/* Recent AI Feedback */}
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Recent AI Feedback</Text>
        {recentReport ? (
          <Pressable onPress={() => router.push(`/feedback/${recentReport.id}`)}>
            <Card style={styles.feedbackCard}>
              <View style={styles.feedbackHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.convTitle, { color: colors.textPrimary }]}>
                    {recentReport.conversation_title}
                  </Text>
                  <Text style={[styles.convMeta, { color: colors.textSecondary }]}>
                    {recentReport.topic}
                  </Text>
                </View>
                <View style={[styles.scoreBubble, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.scoreNum, { color: colors.primary }]}>
                    {recentReport.overall_score ?? '—'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.feedbackSummary, { color: colors.textSecondary }]} numberOfLines={2}>
                {recentReport.feedback?.summary ||
                  recentReport.metrics.insufficient_audio_reason ||
                  'Tap to view communication metrics and analysis.'}
              </Text>
            </Card>
          </Pressable>
        ) : (
          <Card style={styles.feedbackCard}>
            <View style={styles.tipRow}>
              <Sparkles size={18} color={colors.primary} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                Your first AI report awaits
              </Text>
            </View>
            <Text style={[styles.emptySub, { color: colors.textSecondary, marginTop: 6 }]}>
              After your first voice conversation, SpeakMate analyses your speech and provides personalised grammar, vocabulary, and fluency coaching.
            </Text>
          </Card>
        )}

        {/* Daily English Tip */}
        <Card style={[styles.tipCard, { backgroundColor: colors.primarySoft, borderColor: 'transparent' }]}>
          <View style={styles.tipRow}>
            <Lightbulb size={18} color={colors.primary} />
            <Text style={[styles.tipTitle, { color: colors.primary }]}>Daily Communication Tip</Text>
          </View>
          <Text style={[styles.tipBody, { color: colors.textPrimary }]}>{getDailyTip()}</Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: SPACING.xxxl, paddingTop: SPACING.sm },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.lg },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.medium },
  userName: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  unreadText: { color: '#FFF', fontSize: 10, fontFamily: TYPOGRAPHY.fontFamily.bold },
  ctaRow: { flexDirection: 'row', gap: 10, marginBottom: SPACING.xl },
  ctaBtn: { flex: 1 },
  sectionTitle: {
    fontSize: TYPOGRAPHY.size.lg,
    fontFamily: TYPOGRAPHY.fontFamily.bold,
    marginBottom: SPACING.sm,
  },
  upcomingCard: { marginBottom: SPACING.xl },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  countdownPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  countdownText: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  convTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 4 },
  convMeta: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.regular },
  upcomingActions: { flexDirection: 'row', gap: 10, marginTop: SPACING.md },
  emptyTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 4 },
  emptySub: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: SPACING.xl },
  statCard: { width: '48.4%', gap: 4 },
  statVal: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginTop: 4 },
  statLabel: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.medium },
  feedbackCard: { marginBottom: SPACING.xl },
  feedbackHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  scoreBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNum: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  feedbackSummary: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20 },
  tipCard: { marginBottom: SPACING.lg },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.bold },
  tipBody: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21, marginTop: 6 },
});
