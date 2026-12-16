import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  Download,
  Edit3,
  LogOut,
  Settings,
  ShieldAlert,
  ShieldBan,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';
import { getRefreshToken } from '@/services/secureStorage';
import { useAuthStore } from '@/stores/authStore';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, clearSession } = useAuthStore();

  const statsQuery = useQuery({
    queryKey: ['user-stats-profile', user?.id],
    queryFn: () => api.getMyStatistics(),
    enabled: Boolean(user),
  });

  const handleExport = async () => {
    try {
      const exported = await api.exportMyData();
      await Share.share({
        message: JSON.stringify(exported, null, 2),
        title: 'SpeakMate Personal Data Export',
      });
    } catch (err) {
      Alert.alert('Export Failed', err instanceof ApiError ? err.message : 'Unable to export data.');
    }
  };

  const handleLogout = () => {
    Alert.alert('Log Out', 'Are you sure you want to log out of SpeakMate?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          try {
            const refreshTok = await getRefreshToken();
            await api.logout(refreshTok);
          } catch {
            // Still clear local session
          }
          await clearSession();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account Permanently?',
      'This will delete your profile, personal data, and feedback reports permanently. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteMe();
              await clearSession();
              router.replace('/(auth)/register');
            } catch (err) {
              Alert.alert('Error', err instanceof ApiError ? err.message : 'Failed to delete account.');
            }
          },
        },
      ]
    );
  };

  const menuItems = [
    { icon: Edit3, label: 'Edit Profile', onPress: () => router.push('/profile/edit') },
    { icon: Settings, label: 'Appearance & Notifications', onPress: () => router.push('/profile/settings') },
    { icon: ShieldBan, label: 'Blocked Users', onPress: () => router.push('/profile/blocked') },
    { icon: ShieldAlert, label: 'Privacy, Consent & Guidelines', onPress: () => router.push('/profile/privacy') },
    { icon: Download, label: 'Export Personal Data (JSON)', onPress: handleExport },
  ];

  return (
    <Screen scroll>
      <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Profile</Text>

      <Card style={styles.profileCard}>
        <Avatar name={user?.full_name} avatarId={user?.avatar_url} size={68} />
        <Text style={[styles.name, { color: colors.textPrimary }]}>{user?.full_name}</Text>
        <Text style={[styles.username, { color: colors.textSecondary }]}>@{user?.username}</Text>
        <View style={styles.badges}>
          {user?.proficiency_level && <Badge label={user.proficiency_level} tone="primary" />}
          <Badge label={`${statsQuery.data?.total_conversations ?? 0} Conversations`} tone="accent" />
        </View>
        {user?.communication_goals && user.communication_goals.length > 0 && (
          <Text style={[styles.goals, { color: colors.textSecondary }]}>
            Goals: {user.communication_goals.join(' • ')}
          </Text>
        )}
      </Card>

      <Card style={styles.menuCard}>
        {menuItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              style={[
                styles.menuRow,
                idx < menuItems.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
              ]}
            >
              <View style={styles.menuLeft}>
                <Icon size={18} color={colors.primary} />
                <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>{item.label}</Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>
          );
        })}
      </Card>

      <Card style={styles.menuCard}>
        <Pressable
          onPress={handleLogout}
          style={[styles.menuRow, { borderBottomWidth: 1, borderBottomColor: colors.border }]}
        >
          <View style={styles.menuLeft}>
            <LogOut size={18} color={colors.warning} />
            <Text style={[styles.menuLabel, { color: colors.warning }]}>Log Out</Text>
          </View>
        </Pressable>
        <Pressable onPress={handleDeleteAccount} style={styles.menuRow}>
          <View style={styles.menuLeft}>
            <Trash2 size={18} color={colors.error} />
            <Text style={[styles.menuLabel, { color: colors.error }]}>Delete Account</Text>
          </View>
        </Pressable>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenTitle: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginVertical: SPACING.md },
  profileCard: { alignItems: 'center', marginBottom: SPACING.lg },
  name: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginTop: 10 },
  username: { fontSize: TYPOGRAPHY.size.sm, marginTop: 2 },
  badges: { flexDirection: 'row', gap: 8, marginTop: 12 },
  goals: { fontSize: TYPOGRAPHY.size.xs, textAlign: 'center', marginTop: 10, lineHeight: 18 },
  menuCard: { padding: 0, overflow: 'hidden', marginBottom: SPACING.lg },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 15,
  },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuLabel: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.medium },
});
