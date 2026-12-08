import { z } from "zod";
import { RoleName, UserStatus } from "../../../generated/prisma";

export const userValidation = {
  assignRole: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      roleName: z.nativeEnum(RoleName),
      scopedCategoryId: z.string().uuid().nullable().optional(),
    }),
  }),

  removeRole: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      roleName: z.nativeEnum(RoleName),
      scopedCategoryId: z.string().uuid().nullable().optional(),
    }),
  }),

  updateStatus: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      status: z.nativeEnum(UserStatus),
      reason: z.string().max(300).optional(),
    }),
  }),

  verifyContributor: z.object({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      isVerifiedContributor: z.boolean(),
    }),
  }),
};
