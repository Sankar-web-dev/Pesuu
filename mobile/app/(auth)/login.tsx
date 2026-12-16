import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { Mic } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { LoginFormValues, loginSchema } from '@/schemas/validation';
import { api, ApiError } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setAuthSession = useAuthStore((s) => s.setAuthSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email_or_username: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const auth = await api.login(values);
      await setAuthSession(auth);
      if (!auth.user.profile_completed) {
        router.replace('/(auth)/profile-setup');
      } else {
        router.replace('/(tabs)');
      }
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Login failed. Please try again.');
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
          <Mic size={26} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Sign in to continue your English speaking practice
        </Text>
      </View>

      {serverError && (
        <View style={[styles.errBox, { backgroundColor: colors.errorSoft }]}>
          <Text style={[styles.errText, { color: colors.error }]}>{serverError}</Text>
        </View>
      )}

      <Controller
        control={control}
        name="email_or_username"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Email or Username"
            placeholder="alex@example.com or alex_learner"
            autoCapitalize="none"
            value={value}
            onChangeText={onChange}
            error={errors.email_or_username?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Password"
            placeholder="Enter your password"
            isPassword
            value={value}
            onChangeText={onChange}
            error={errors.password?.message}
          />
        )}
      />

      <Button
        title="Sign In"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        style={styles.submitBtn}
      />

      <View style={styles.footerRow}>
        <Text style={[styles.footerText, { color: colors.textSecondary }]}>
          New to SpeakMate?{' '}
        </Text>
        <Link href="/(auth)/register" asChild>
          <Pressable>
            <Text style={[styles.linkText, { color: colors.primary }]}>Create Account</Text>
          </Pressable>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: SPACING.xxxl, marginBottom: SPACING.xxl },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  title: { fontSize: TYPOGRAPHY.size.xxxl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  subtitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.regular, marginTop: 6 },
  errBox: { padding: 12, borderRadius: 10, marginBottom: SPACING.md },
  errText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.medium },
  submitBtn: { marginTop: SPACING.sm },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: SPACING.xxl },
  footerText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.regular },
  linkText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
});
