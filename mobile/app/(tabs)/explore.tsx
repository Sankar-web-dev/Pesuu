import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Calendar, Compass, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { CONVERSATION_TOPICS, PROFICIENCY_LEVELS } from '@/constants/topics';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';
import { scheduleLocalConversationReminders } from '@/services/notifications';
import { Conversation } from '@/types/api';
import { formatLocalDateTime } from '@/utils/date';

const DATE_FILTERS = [
  { key: undefined, label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'upcoming', label: 'Upcoming' },
] as const;

export default function ExploreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const queryClient = useQueryClient();

  const [dateFilter, setDateFilter] = useState<string | undefined>(undefined);
  const [levelFilter, setLevelFilter] = useState<string | undefined>(undefined);
  const [topicFilter, setTopicFilter] = useState<string | undefined>(undefined);

  const exploreQuery = useQuery({
    queryKey: ['explore-conversations', dateFilter, levelFilter, topicFilter],
    queryFn: () =>
      api.exploreConversations({
        date_filter: dateFilter,
        level: levelFilter,
        topic: topicFilter,
        page: 1,
      }),
    enabled: isOnline,
  });

  const acceptMutation = useMutation({
    mutationFn: (conversationId: string) => api.acceptConversation(conversationId),
    onSuccess: async (res) => {
      await scheduleLocalConversationReminders(res.conversation).catch(() => {});
      queryClient.invalidateQueries({ queryKey: ['explore-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['upcoming-conversations'] });
      Alert.alert(
        'Request Accepted!',
        `You are confirmed for "${res.conversation.title}".`,
        [
          {
            text: 'View Schedule',
            onPress: () => router.push(`/conversations/${res.conversation.id}`),
          },
          { text: 'OK' },
        ]
      );
    },
    onError: (err) => {
      Alert.alert('Cannot Accept', err instanceof ApiError ? err.message : 'Please try again.');
    },
  });

  const renderCard = ({ item }: { item: Conversation }) => (
    <Pressable onPress={() => router.push(`/conversations/${item.id}`)}>
      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.creatorRow}>
            <Avatar name={item.creator.full_name} avatarId={item.creator.avatar_url} size={40} />
            <View>
              <Text style={[styles.creatorName, { color: colors.textPrimary }]}>
                {item.creator.full_name}
              </Text>
              <Text style={[styles.creatorUser, { color: colors.textSecondary }]}>
                @{item.creator.username}
              </Text>
            </View>
          </View>
          <Badge label={item.preferred_level} tone="secondary" />
        </View>

        <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
        {item.description ? (
          <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Badge label={item.topic} tone="accent" />
          <View style={styles.timeRow}>
            <Calendar size={13} color={colors.textSecondary} />
            <Text style={[styles.timeText, { color: colors.textSecondary }]}>
              {formatLocalDateTime(item.scheduled_at)} • {Math.round(item.duration_seconds / 60)}m
            </Text>
          </View>
        </View>

        <Button
          title="Accept Request"
          onPress={() => acceptMutation.mutate(item.id)}
          loading={acceptMutation.isPending && acceptMutation.variables === item.id}
          disabled={!isOnline}
          style={{ marginTop: SPACING.md, height: 42 }}
        />
      </Card>
    </Pressable>
  );

  return (
    <Screen contentStyle={{ paddingHorizontal: 0 }}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Explore Partners</Text>
          <Text style={[styles.screenSub, { color: colors.textSecondary }]}>
            Join an open 10-minute English session
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/conversations/create')}
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
        >
          <Plus size={20} color="#FFF" />
        </Pressable>
      </View>

      {/* Date & Level Filter Pills */}
      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterBar}
      >
        {DATE_FILTERS.map((df) => {
          const active = dateFilter === df.key;
          return (
            <Pressable
              key={df.label}
              onPress={() => setDateFilter(df.key)}
              style={[
                styles.pill,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.2}
                style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontFamily: TYPOGRAPHY.fontFamily.medium }}
              >
                {df.label}
              </Text>
            </Pressable>
          );
        })}
        {PROFICIENCY_LEVELS.map((lvl) => {
          const active = levelFilter === lvl;
          return (
            <Pressable
              key={lvl}
              onPress={() => setLevelFilter(active ? undefined : lvl)}
              style={[
                styles.pill,
                {
                  backgroundColor: active ? colors.secondary : colors.card,
                  borderColor: active ? colors.secondary : colors.border,
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.2}
                style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontFamily: TYPOGRAPHY.fontFamily.medium }}
              >
                {lvl}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.topicBar}
      >
        {CONVERSATION_TOPICS.map((t) => {
          const active = topicFilter === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTopicFilter(active ? undefined : t)}
              style={[
                styles.topicPill,
                {
                  backgroundColor: active ? colors.accentSoft : colors.card,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.2}
                style={{
                  color: active ? colors.accent : colors.textSecondary,
                  fontSize: 12,
                  fontFamily: TYPOGRAPHY.fontFamily.medium,
                }}
              >
                {t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!isOnline ? (
        <EmptyState
          icon={<Compass size={26} color={colors.primary} />}
          title="Internet connection required"
          description="Connect to the internet to browse open conversation requests from other learners."
        />
      ) : exploreQuery.isLoading ? (
        <View style={{ padding: SPACING.lg, gap: 12 }}>
          <Skeleton height={160} />
          <Skeleton height={160} />
        </View>
      ) : (
        <FlatList
          data={exploreQuery.data?.items ?? []}
          keyExtractor={(item) => item.id}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={exploreQuery.isRefetching}
              onRefresh={() => {
                exploreQuery.refetch();
              }}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={<Compass size={26} color={colors.primary} />}
              title="No matching requests yet"
              description="Try clearing filters or create your own conversation request for others to join."
              actionLabel="Schedule a Call"
              onAction={() => router.push('/conversations/create')}
            />
          }
        />
      )}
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
  screenSub: { fontSize: TYPOGRAPHY.size.xs, marginTop: 2 },
  addBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  filterBar: { paddingHorizontal: SPACING.lg, gap: 8, paddingBottom: 8 },
  topicBar: { paddingHorizontal: SPACING.lg, gap: 8, paddingBottom: 12 },
  pill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicPill: {
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxxl, gap: 12 },
  card: {},
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  creatorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  creatorName: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  creatorUser: { fontSize: TYPOGRAPHY.size.xs },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 4 },
  desc: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, marginBottom: 8 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeText: { fontSize: TYPOGRAPHY.size.xs },
});
