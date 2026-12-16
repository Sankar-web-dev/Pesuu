import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Calendar, Clock, History, Plus } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { cacheConversations, getCachedConversations } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Conversation } from '@/types/api';
import { formatCountdown, formatLocalDateTime } from '@/utils/date';

export default function ScheduleScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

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

  const historyQuery = useQuery({
    queryKey: ['history-conversations', user?.id],
    queryFn: async () => {
      if (!isOnline) {
        const cached = await getCachedConversations();
        return cached.filter((c) => !['OPEN', 'CONFIRMED', 'WAITING', 'IN_PROGRESS'].includes(c.status));
      }
      const res = await api.getHistoryConversations(1);
      await cacheConversations(res.items);
      return res.items;
    },
    enabled: Boolean(user),
  });

  const data = tab === 'upcoming' ? upcomingQuery.data ?? [] : historyQuery.data ?? [];
  const refreshing = tab === 'upcoming' ? upcomingQuery.isRefetching : historyQuery.isRefetching;

  const statusTone = (status: string) => {
    if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
    if (status === 'WAITING' || status === 'IN_PROGRESS') return 'accent';
    if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'FAILED') return 'error';
    return 'primary';
  };

  const renderItem = ({ item }: { item: Conversation }) => {
    const partner = item.creator_id === user?.id ? item.accepted_by : item.creator;
    return (
      <Pressable onPress={() => router.push(`/conversations/${item.id}`)}>
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <Badge label={item.status.replace('_', ' ')} tone={statusTone(item.status) as any} />
            {tab === 'upcoming' && (
              <View style={styles.countdownRow}>
                <Clock size={13} color={colors.primary} />
                <Text style={[styles.countdown, { color: colors.primary }]}>
                  {formatCountdown(item.scheduled_at, nowMs)}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {item.topic} • {formatLocalDateTime(item.scheduled_at)} •{' '}
            {Math.round(item.duration_seconds / 60)} min
          </Text>
          <Text style={[styles.partner, { color: colors.textSecondary }]}>
            {partner ? `Partner: ${partner.full_name} (@${partner.username})` : 'Waiting for a speaking partner to accept'}
          </Text>
          {tab === 'history' && item.session_id && ['COMPLETED', 'ENDED_EARLY'].includes(item.status) && (
            <Button
              title="View AI Feedback"
              variant="outline"
              onPress={() => router.push(`/call/processing/${item.session_id}`)}
              style={{ marginTop: 10, height: 38 }}
            />
          )}
        </Card>
      </Pressable>
    );
  };

  return (
    <Screen contentStyle={{ paddingHorizontal: 0 }}>
      <View style={styles.header}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Schedule</Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/conversations/history')}
            style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <History size={18} color={colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/conversations/create')}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Plus size={20} color="#FFF" />
          </Pressable>
        </View>
      </View>

      <View style={[styles.segmentWrap, { backgroundColor: colors.elevated }]}>
        {(['upcoming', 'history'] as const).map((t) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[
                styles.segment,
                active && { backgroundColor: colors.card },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.textPrimary : colors.textSecondary,
                  fontFamily: TYPOGRAPHY.fontFamily.semibold,
                  fontSize: TYPOGRAPHY.size.sm,
                }}
              >
                {t === 'upcoming' ? 'Upcoming' : 'Past Sessions'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={data}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              if (tab === 'upcoming') {
                upcomingQuery.refetch();
              } else {
                historyQuery.refetch();
              }
            }}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon={<Calendar size={26} color={colors.primary} />}
            title={tab === 'upcoming' ? 'No upcoming conversations' : 'No completed conversations yet'}
            description={
              tab === 'upcoming'
                ? 'Schedule a 10-minute session or accept one from Explore.'
                : 'Completed, cancelled, and past sessions will appear here.'
            }
            actionLabel={tab === 'upcoming' ? 'Schedule a Call' : undefined}
            onAction={tab === 'upcoming' ? () => router.push('/conversations/create') : undefined}
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  screenTitle: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  headerActions: { flexDirection: 'row', gap: 10 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  segmentWrap: {
    flexDirection: 'row',
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    padding: 4,
    borderRadius: RADIUS.md,
  },
  segment: { flex: 1, paddingVertical: 8, borderRadius: RADIUS.sm, alignItems: 'center' },
  listContent: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxxl, gap: 12 },
  card: {},
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  countdownRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  countdown: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 4 },
  meta: { fontSize: TYPOGRAPHY.size.xs, marginBottom: 4 },
  partner: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.medium },
});
