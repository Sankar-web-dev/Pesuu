import { z } from 'zod';

export const loginSchema = z.object({
  email_or_username: z.string().min(3, 'Enter your email or username'),
  password: z.string().min(1, 'Enter your password'),
});

export const registerSchema = z
  .object({
    full_name: z.string().min(2, 'Full name must be at least 2 characters').max(120),
    username: z
      .string()
      .min(3, 'Username must be at least 3 characters')
      .max(50)
      .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers, and underscores allowed'),
    email: z.string().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirm_password: z.string().min(8, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Passwords do not match',
    path: ['confirm_password'],
  });

export const profileSetupSchema = z.object({
  avatar_url: z.string().min(1),
  proficiency_level: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  native_language: z.string().max(64).optional(),
  communication_goals: z.array(z.string()).min(1, 'Select at least one communication goal'),
  preferred_topics: z.array(z.string()).min(1, 'Select at least one preferred topic'),
  timezone: z.string().min(1),
});

export const createConversationSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().max(500).optional(),
  topic: z.string().min(2, 'Select a topic'),
  preferred_level: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  scheduled_at: z.date().refine((d) => d.getTime() > Date.now() + 30_000, {
    message: 'Scheduled time must be in the future',
  }),
  duration_minutes: z.number().min(1).max(10),
});

export const reportUserSchema = z.object({
  reason: z.enum([
    'Inappropriate language',
    'Harassment',
    'Abusive behaviour',
    'Spam',
    'Inappropriate conversation',
    'Other',
  ]),
  description: z.string().max(1000).optional(),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
export type ProfileSetupFormValues = z.infer<typeof profileSetupSchema>;
export type CreateConversationFormValues = z.infer<typeof createConversationSchema>;
export type ReportUserFormValues = z.infer<typeof reportUserSchema>;
