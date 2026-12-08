import { z } from "zod";
import { HomepageModuleType } from "../../../generated/prisma";

export const homepageValidation = {
  setModule: z.object({
    body: z.object({
      moduleType: z.nativeEnum(HomepageModuleType),
      categoryId: z.string().uuid().nullable().optional(),
      articleIds: z.array(z.string().uuid()).min(0).max(20),
    }),
  }),

  toggleBreaking: z.object({
    body: z.object({
      isActive: z.boolean(),
      articleId: z.string().uuid().optional(),
    }),
  }),
};
