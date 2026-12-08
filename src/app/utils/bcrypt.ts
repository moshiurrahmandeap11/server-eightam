import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

export const bcryptUtils = {
  hashPassword: async (plainText: string): Promise<string> => {
    return bcrypt.hash(plainText, SALT_ROUNDS);
  },

  comparePassword: async (plainText: string, hash: string): Promise<boolean> => {
    return bcrypt.compare(plainText, hash);
  },
};
