import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, History } from 'lucide-react-native';
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { getCachedConversations } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { formatLocalDateTime } from '@/utils/date';

export default function ConversationHistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();

  const historyQuery = useQuery({
    queryKey: ['history-conversations-full'],
    queryFn: async () => {
      if (!isOnline) {
        const cached = await getCachedConversations();
        return cached.filter((c) => !['OPEN', 'CONFIRMED', 'WAITING', 'IN_PROGRESS'].includes(c.status));
      }
      const res = await api.getHistoryConversations(1);
      return res.items;
    },
  });

  return (
    <Screen contentStyle={{ paddingHorizontal: 0 }}>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Conversation History</Text>
        <View style={{ width: 28 }} />
      </View>

      <FlatList
        data={historyQuery.data ?? []}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card>
            <View style={styles.rowBetween}>
              <Badge label={item.status.replace('_', ' ')} tone="neutral" />
              <Text style={[styles.date, { color: colors.textSecondary }]}>
                {formatLocalDateTime(item.scheduled_at)}
              </Text>
            </View>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>{item.topic}</Text>
            {item.session_id && ['COMPLETED', 'ENDED_EARLY'].includes(item.status) && (
              <Button
                title="Open Report"
                variant="outline"
                onPress={() => router.push(`/call/processing/${item.session_id}`)}
                style={{ marginTop: 10, height: 38 }}
              />
            )}
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<History size={26} color={colors.primary} />}
            title="No past conversations yet"
            description="Your completed and past practice calls will appear here."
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
  list: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxxl, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  date: { fontSize: TYPOGRAPHY.size.xs },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  sub: { fontSize: TYPOGRAPHY.size.xs, marginTop: 2 },
});
