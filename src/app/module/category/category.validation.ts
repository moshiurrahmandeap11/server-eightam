import { z } from "zod";

export const categoryValidation = {
  create: z.object({
    body: z.object({
      slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
      nameEn: z.string().min(2).max(100),
      nameRu: z.string().min(2).max(100),
      descriptionEn: z.string().max(500).optional(),
      descriptionRu: z.string().max(500).optional(),
      parentId: z.string().uuid().nullable().optional(),
      displayOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
    }),
  }),

  update: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/).optional(),
      nameEn: z.string().min(2).max(100).optional(),
      nameRu: z.string().min(2).max(100).optional(),
      descriptionEn: z.string().max(500).nullable().optional(),
      descriptionRu: z.string().max(500).nullable().optional(),
      parentId: z.string().uuid().nullable().optional(),
      displayOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
    }),
  }),

  reorder: z.object({
    body: z.object({
      items: z.array(
        z.object({
          id: z.string().uuid(),
          displayOrder: z.number().int().min(0),
        })
      ),
    }),
  }),
};
