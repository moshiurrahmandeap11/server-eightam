import { RoleName } from "../../generated/prisma";

export interface IRequestUser {
  userId: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  needPasswordChange: boolean;
  mfaVerified: boolean;
  roles: RoleName[];
  permissions: string[];
  scopedCategoryIds: string[];
}
