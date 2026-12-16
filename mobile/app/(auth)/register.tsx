import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { RegisterFormValues, registerSchema } from '@/schemas/validation';
import { api, ApiError } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setAuthSession = useAuthStore((s) => s.setAuthSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: '',
      username: '',
      email: '',
      password: '',
      confirm_password: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      const auth = await api.register(values);
      await setAuthSession(auth);
      router.replace('/(auth)/profile-setup');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed.');
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Create your account</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Connect with speaking partners and improve your English fluency
        </Text>
      </View>

      {serverError && (
        <View style={[styles.errBox, { backgroundColor: colors.errorSoft }]}>
          <Text style={[styles.errText, { color: colors.error }]}>{serverError}</Text>
        </View>
      )}

      <Controller
        control={control}
        name="full_name"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Full Name"
            placeholder="Alex Sharma"
            value={value}
            onChangeText={onChange}
            error={errors.full_name?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="username"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Username"
            placeholder="alex_sharma"
            autoCapitalize="none"
            value={value}
            onChangeText={onChange}
            error={errors.username?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Email Address"
            placeholder="alex@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={value}
            onChangeText={onChange}
            error={errors.email?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Password"
            placeholder="At least 8 characters"
            isPassword
            value={value}
            onChangeText={onChange}
            error={errors.password?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="confirm_password"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Confirm Password"
            placeholder="Re-enter your password"
            isPassword
            value={value}
            onChangeText={onChange}
            error={errors.confirm_password?.message}
          />
        )}
      />

      <Button
        title="Create Account"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        style={styles.submitBtn}
      />

      <View style={styles.footerRow}>
        <Text style={[styles.footerText, { color: colors.textSecondary }]}>
          Already have an account?{' '}
        </Text>
        <Link href="/(auth)/login" asChild>
          <Pressable>
            <Text style={[styles.linkText, { color: colors.primary }]}>Sign In</Text>
          </Pressable>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: SPACING.xl, marginBottom: SPACING.xl },
  title: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  subtitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.regular, marginTop: 6 },
  errBox: { padding: 12, borderRadius: 10, marginBottom: SPACING.md },
  errText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.medium },
  submitBtn: { marginTop: SPACING.sm },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: SPACING.xl },
  footerText: { fontSize: TYPOGRAPHY.size.sm },
  linkText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
});
