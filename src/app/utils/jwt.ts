import jwt, { JwtPayload, SignOptions } from "jsonwebtoken";

export interface IVerifyTokenResult {
  success: boolean;
  data?: JwtPayload;
  error?: string;
}

export const jwtUtils = {
  signToken: (payload: object, secret: string, expiresIn: string | number): string => {
    const options: SignOptions = { expiresIn: expiresIn as SignOptions["expiresIn"] };
    return jwt.sign(payload, secret, options);
  },

  verifyToken: (token: string, secret: string): IVerifyTokenResult => {
    try {
      const decoded = jwt.verify(token, secret) as JwtPayload;
      return { success: true, data: decoded };
    } catch (err: any) {
      return { success: false, error: err?.message || "Invalid token" };
    }
  },
};
