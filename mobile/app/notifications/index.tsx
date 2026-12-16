import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, Bell, CheckCheck } from 'lucide-react-native';
import React from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { cacheNotifications, getCachedNotifications } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { NotificationItem } from '@/types/api';
import { formatLocalDateTime } from '@/utils/date';

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const queryClient = useQueryClient();

  const notifQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      if (!isOnline) {
        const items = await getCachedNotifications();
        return { items, unread_count: items.filter((i) => !i.is_read).length, total: items.length };
      }
      const res = await api.getNotifications();
      await cacheNotifications(res.items);
      return res;
    },
  });

  const readAllMut = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    },
  });

  const handleTap = async (item: NotificationItem) => {
    if (!item.is_read && isOnline) {
      await api.markNotificationRead(item.id).catch(() => {});
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    }
    if (item.type === 'ai_feedback_ready' && item.reference_id) {
      router.push(`/feedback/${item.reference_id}`);
    } else if (item.reference_id && item.type.includes('conversation') || item.type === 'request_accepted' || item.type === 'participant_joined') {
      if (item.reference_id) {
        router.push(`/conversations/${item.reference_id}`);
      }
    }
  };

  return (
    <Screen contentStyle={{ paddingHorizontal: 0 }}>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Notifications</Text>
        <Pressable onPress={() => isOnline && readAllMut.mutate()} style={styles.backBtn}>
          <CheckCheck size={20} color={colors.primary} />
        </Pressable>
      </View>

      <FlatList
        data={notifQuery.data?.items ?? []}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={notifQuery.isRefetching}
            onRefresh={() => {
              notifQuery.refetch();
            }}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => handleTap(item)}>
            <Card
              style={{
                borderColor: item.is_read ? colors.border : colors.primary,
                backgroundColor: item.is_read ? colors.card : colors.primarySoft,
              }}
            >
              <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
              <Text style={[styles.msg, { color: colors.textSecondary }]}>{item.message}</Text>
              <Text style={[styles.time, { color: colors.textMuted }]}>
                {formatLocalDateTime(item.created_at)}
              </Text>
            </Card>
          </Pressable>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<Bell size={26} color={colors.primary} />}
            title="All caught up"
            description="Notifications about accepted requests, upcoming call reminders, and AI feedback reports appear here."
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: SPACING.lg },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  list: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxxl, gap: 10 },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  msg: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, marginTop: 4 },
  time: { fontSize: 11, marginTop: 6 },
});
