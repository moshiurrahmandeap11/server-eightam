import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const authValidation = {
  register: z.object({
    body: z.object({
      email: z.string().email("Invalid email address"),
      password: passwordSchema,
      displayName: z.string().min(2, "Display name must be at least 2 characters").max(80),
      preferredLocale: z.enum(["EN", "RU"]).optional().default("EN"),
    }),
  }),

  verifyEmail: z.object({
    body: z.object({ token: z.string().min(10) }).optional(),
    query: z.object({ token: z.string().min(10) }).optional(),
  }),

  resendVerification: z.object({
    body: z.object({
      email: z.string().email("Invalid email address"),
    }),
  }),

  login: z.object({
    body: z.object({
      email: z.string().email("Invalid email address"),
      password: z.string().min(1, "Password is required"),
    }),
  }),

  forgotPassword: z.object({
    body: z.object({
      email: z.string().email("Invalid email address"),
    }),
  }),

  verifyResetToken: z.object({
    body: z.object({ token: z.string().min(10) }).optional(),
    query: z.object({ token: z.string().min(10) }).optional(),
  }),

  resetPassword: z.object({
    body: z.object({
      token: z.string().min(10, "Reset token is required"),
      newPassword: passwordSchema,
    }),
  }),

  changePassword: z.object({
    body: z.object({
      currentPassword: z.string().min(1, "Current password is required"),
      newPassword: passwordSchema,
    }),
  }),

  updateMe: z.object({
    body: z.object({
      displayName: z.string().min(2).max(80).optional(),
      preferredLocale: z.enum(["EN", "RU"]).optional(),
      portraitUrl: z.string().url().nullable().optional(),
      bioEn: z.string().max(1000).nullable().optional(),
      bioRu: z.string().max(1000).nullable().optional(),
      roleTitle: z.string().max(100).nullable().optional(),
      department: z.string().max(100).nullable().optional(),
      languages: z.string().max(200).nullable().optional(),
      areasOfInterest: z.string().max(300).nullable().optional(),
      socialLinks: z.record(z.string(), z.string().url()).nullable().optional(),
      notificationPreferences: z
        .object({
          emailReplies: z.boolean().optional(),
          emailEditorial: z.boolean().optional(),
          inAppReactions: z.boolean().optional(),
          inAppBookmarks: z.boolean().optional(),
        })
        .nullable()
        .optional(),
    }),
  }),

  revokeSession: z.object({
    body: z.object({
      sessionId: z.string().uuid("Valid sessionId is required"),
    }),
  }),
};
