import { z } from "zod";
import { Locale } from "../../../generated/prisma";

const translationInput = z.object({
  locale: z.nativeEnum(Locale),
  headline: z.string().min(3).max(220),
  standfirst: z.string().min(5).max(500),
  bodyHtml: z.string().min(10),
  sourcesNotes: z.string().max(2000).nullable().optional(),
  intervieweeNotes: z.string().max(2000).nullable().optional(),
  seoTitle: z.string().max(160).nullable().optional(),
  seoDescription: z.string().max(320).nullable().optional(),
});

export const articleValidation = {
  create: z.object({
    body: z.object({
      categoryId: z.string().uuid(),
      subcategoryId: z.string().uuid().nullable().optional(),
      heroMediaId: z.string().uuid().nullable().optional(),
      isSensitive: z.boolean().optional(),
      isPhotoStory: z.boolean().optional(),
      originalityConfirmed: z.boolean().optional(),
      commentsEnabled: z.boolean().optional(),
      preModerateComments: z.boolean().optional(),
      embedUrl: z.string().url().nullable().optional(),
      suggestedPublishAt: z.string().datetime().nullable().optional(),
      coAuthorIds: z.array(z.string().uuid()).optional(),
      tagIds: z.array(z.string().uuid()).optional(),
      translations: z.array(translationInput).min(1).max(2),
      autoTranslate: z.boolean().optional().default(true),
    }),
  }),

  translate: z.object({
    body: z.object({
      fromLocale: z.nativeEnum(Locale),
      toLocale: z.nativeEnum(Locale),
      headline: z.string().min(1).max(220),
      standfirst: z.string().min(1).max(500),
      bodyHtml: z.string().min(1),
      sourcesNotes: z.string().max(2000).nullable().optional(),
    }),
  }),

  update: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      categoryId: z.string().uuid().optional(),
      subcategoryId: z.string().uuid().nullable().optional(),
      heroMediaId: z.string().uuid().nullable().optional(),
      isSensitive: z.boolean().optional(),
      isPhotoStory: z.boolean().optional(),
      originalityConfirmed: z.boolean().optional(),
      commentsEnabled: z.boolean().optional(),
      preModerateComments: z.boolean().optional(),
      embedUrl: z.string().url().nullable().optional(),
      suggestedPublishAt: z.string().datetime().nullable().optional(),
      coAuthorIds: z.array(z.string().uuid()).optional(),
      tagIds: z.array(z.string().uuid()).optional(),
      translations: z.array(translationInput).min(1).max(2).optional(),
    }),
  }),

  assign: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      assignedEditorId: z.string().uuid().nullable(),
    }),
  }),

  internalNote: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      note: z.string().min(1).max(2000),
    }),
  }),

  review: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      decision: z.enum(["IN_REVIEW", "REVISION_REQUESTED", "REJECTED"]),
      feedbackNote: z.string().max(2000).optional(),
    }),
  }),

  schedule: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      scheduledAt: z.string().datetime(),
      scheduledUnpublishAt: z.string().datetime().nullable().optional(),
    }),
  }),

  correction: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      locale: z.nativeEnum(Locale),
      headline: z.string().min(3).max(220).optional(),
      standfirst: z.string().min(5).max(500).optional(),
      bodyHtml: z.string().min(10).optional(),
      newSlug: z.string().min(3).max(150).regex(/^[a-z0-9-]+$/).optional(),
      changeNote: z.string().min(2).max(500),
      isMaterialCorrection: z.boolean().default(true),
      publicCorrectionNote: z.string().max(1000).optional(),
    }),
  }),
};
