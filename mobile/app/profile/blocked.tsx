import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const blockedQuery = useQuery({
    queryKey: ['blocked-users'],
    queryFn: () => api.getBlockedUsers(),
  });

  const unblockMut = useMutation({
    mutationFn: (userId: string) => api.unblockUser(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] });
      queryClient.invalidateQueries({ queryKey: ['explore-conversations'] });
    },
  });

  return (
    <Screen contentStyle={{ paddingHorizontal: 0 }}>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Blocked Users</Text>
        <View style={{ width: 28 }} />
      </View>

      <FlatList
        data={blockedQuery.data?.items ?? []}
        keyExtractor={(i) => i.blocked_user.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <View style={styles.row}>
              <Avatar name={item.blocked_user.full_name} avatarId={item.blocked_user.avatar_url} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: colors.textPrimary }]}>
                  {item.blocked_user.full_name}
                </Text>
                <Text style={[styles.sub, { color: colors.textSecondary }]}>
                  @{item.blocked_user.username}
                </Text>
              </View>
              <Button
                title="Unblock"
                variant="outline"
                onPress={() => unblockMut.mutate(item.blocked_user.id)}
                style={{ height: 36, paddingHorizontal: 12 }}
              />
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<ShieldCheck size={26} color={colors.success} />}
            title="No blocked users"
            description="Users you block will not be able to see or accept your conversation requests."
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
  list: { paddingHorizontal: SPACING.lg, gap: 10 },
  card: {},
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  sub: { fontSize: TYPOGRAPHY.size.xs },
});
