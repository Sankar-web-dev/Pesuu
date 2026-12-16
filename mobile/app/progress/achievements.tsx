import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, Award, Lock } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { ACHIEVEMENT_DEFINITIONS } from '@/constants/achievements';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { cacheAchievements, getCachedAchievements } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';

export default function AchievementsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();

  const achQuery = useQuery({
    queryKey: ['achievements'],
    queryFn: async () => {
      if (!isOnline) {
        const cached = await getCachedAchievements();
        if (cached.length > 0) return cached;
        return ACHIEVEMENT_DEFINITIONS.map((d) => ({ ...d, unlocked: false, unlocked_at: null }));
      }
      const res = await api.getAchievements();
      await cacheAchievements(res.items);
      return res.items;
    },
  });

  const items = achQuery.data ?? [];
  const unlockedCount = items.filter((a) => a.unlocked).length;

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Achievements</Text>
        <View style={{ width: 28 }} />
      </View>

      <Text style={[styles.summary, { color: colors.textSecondary }]}>
        {unlockedCount} of {items.length || 8} milestones unlocked through real speaking practice
      </Text>

      {items.map((item) => (
        <Card
          key={item.type}
          style={{
            marginBottom: 12,
            opacity: item.unlocked ? 1 : 0.72,
          }}
        >
          <View style={styles.row}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: item.unlocked ? colors.warningSoft : colors.elevated },
              ]}
            >
              {item.unlocked ? (
                <Award size={22} color={colors.warning} />
              ) : (
                <Lock size={20} color={colors.textMuted} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
                <Badge
                  label={item.unlocked ? 'Unlocked' : 'Locked'}
                  tone={item.unlocked ? 'success' : 'neutral'}
                />
              </View>
              <Text style={[styles.desc, { color: colors.textSecondary }]}>{item.description}</Text>
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  summary: { fontSize: TYPOGRAPHY.size.sm, marginBottom: SPACING.lg },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  iconBox: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, flex: 1 },
  desc: { fontSize: TYPOGRAPHY.size.xs, lineHeight: 18, marginTop: 4 },
});
