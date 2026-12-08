import crypto from "crypto";

export const tokenUtils = {
  generateRawToken: (bytes = 32): string => {
    return crypto.randomBytes(bytes).toString("hex");
  },

  hashToken: (rawToken: string): string => {
    return crypto.createHash("sha256").update(rawToken).digest("hex");
  },
};
