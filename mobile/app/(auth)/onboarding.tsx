import { useRouter } from 'expo-router';
import { Award, Mic, Sparkles, Users } from 'lucide-react-native';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/stores/authStore';

const SLIDES = [
  {
    icon: Users,
    title: 'Practise With Real People',
    body: 'Schedule or join short 10-minute English voice conversations with learners who share your goals.',
  },
  {
    icon: Mic,
    title: 'Clear Internet Voice Calls',
    body: 'Speak directly over Wi-Fi or mobile data with built-in topic prompts whenever you need inspiration.',
  },
  {
    icon: Sparkles,
    title: 'Personalised AI Feedback',
    body: 'Receive grammar corrections, vocabulary upgrades, speaking speed insights, and custom exercises after every call.',
  },
  {
    icon: Award,
    title: 'Track Your Progress Offline',
    body: 'Build streaks, unlock achievements, and review your feedback reports anytime—even without internet.',
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);
  const [index, setIndex] = useState(0);

  const slide = SLIDES[index];
  const Icon = slide.icon;
  const isLast = index === SLIDES.length - 1;

  const finish = async () => {
    await completeOnboarding();
    router.replace('/(auth)/login');
  };

  return (
    <Screen hideOfflineBanner contentStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={[styles.brand, { color: colors.primary }]}>SpeakMate</Text>
        {!isLast && (
          <Button
            title="Skip"
            variant="ghost"
            onPress={finish}
            style={{ height: 36, paddingHorizontal: 10 }}
          />
        )}
      </View>

      <View style={styles.center}>
        <View style={[styles.iconWrap, { backgroundColor: colors.primarySoft }]}>
          <Icon size={48} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{slide.title}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>{slide.body}</Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: i === index ? colors.primary : colors.border,
                  width: i === index ? 24 : 8,
                },
              ]}
            />
          ))}
        </View>
        <Button
          title={isLast ? 'Get Started' : 'Next'}
          onPress={() => (isLast ? finish() : setIndex((i) => i + 1))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { justifyContent: 'space-between', paddingVertical: SPACING.xl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  center: { alignItems: 'center', paddingHorizontal: SPACING.md },
  iconWrap: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xxl,
  },
  title: {
    fontSize: TYPOGRAPHY.size.xxl,
    fontFamily: TYPOGRAPHY.fontFamily.bold,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  body: {
    fontSize: TYPOGRAPHY.size.md,
    fontFamily: TYPOGRAPHY.fontFamily.regular,
    textAlign: 'center',
    lineHeight: 23,
  },
  footer: { gap: SPACING.xl },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { height: 8, borderRadius: RADIUS.full },
});
