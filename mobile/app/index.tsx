import { useRouter } from 'expo-router';
import { Mic } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/stores/authStore';

export default function SplashRoute() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isInitialized, isAuthenticated, user, onboardingCompleted } = useAuthStore();

  useEffect(() => {
    if (!isInitialized) return;

    const timer = setTimeout(() => {
      if (!onboardingCompleted && !isAuthenticated) {
        router.replace('/(auth)/onboarding');
      } else if (!isAuthenticated) {
        router.replace('/(auth)/login');
      } else if (user && !user.profile_completed) {
        router.replace('/(auth)/profile-setup');
      } else {
        router.replace('/(tabs)');
      }
    }, 550);

    return () => clearTimeout(timer);
  }, [isInitialized, isAuthenticated, user, onboardingCompleted, router]);

  return (
    <View style={[styles.container, { backgroundColor: colors.primary }]}>
      <View style={styles.logoCircle}>
        <Mic size={42} color="#6366F1" />
      </View>
      <Text style={styles.title}>SpeakMate</Text>
      <Text style={styles.subtitle}>Real Conversations. Personalised AI Coaching.</Text>
      <ActivityIndicator color="#FFFFFF" size="small" style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  logoCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 32,
    fontFamily: TYPOGRAPHY.fontFamily.bold,
  },
  subtitle: {
    color: '#E0E7FF',
    fontSize: TYPOGRAPHY.size.md,
    fontFamily: TYPOGRAPHY.fontFamily.medium,
    marginTop: 8,
    textAlign: 'center',
  },
  loader: { marginTop: 32 },
});
