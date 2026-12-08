import { z } from "zod";

export const uploadValidation = {
  uploadImage: z.object({
    body: z.object({
      altTextEn: z.string().max(255).optional(),
      altTextRu: z.string().max(255).optional(),
      captionEn: z.string().max(500).optional(),
      captionRu: z.string().max(500).optional(),
      creatorName: z.string().max(120).optional(),
      sourceLicence: z.string().max(200).optional(),
      folder: z.string().max(100).optional(),
    }),
  }),

  updateMedia: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      altTextEn: z.string().max(255).nullable().optional(),
      altTextRu: z.string().max(255).nullable().optional(),
      captionEn: z.string().max(500).nullable().optional(),
      captionRu: z.string().max(500).nullable().optional(),
      creatorName: z.string().max(120).nullable().optional(),
      sourceLicence: z.string().max(200).nullable().optional(),
    }),
  }),
};
