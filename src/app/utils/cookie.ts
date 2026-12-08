import { CookieOptions, Request, Response } from "express";
import { env } from "../config/env";

const isProd = env.NODE_ENV === "production";

const resolveCookieDomain = (): string | undefined => {
  if (!env.COOKIE_DOMAIN || env.COOKIE_DOMAIN === "localhost") {
    return undefined;
  }
  return env.COOKIE_DOMAIN;
};

const baseCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: isProd ? "none" : "lax",
  domain: resolveCookieDomain(),
  path: "/",
};

export const CookieUtils = {
  setCookie: (res: Response, name: string, value: string, maxAgeMs: number) => {
    res.cookie(name, value, {
      ...baseCookieOptions,
      maxAge: maxAgeMs,
    });
  },

  getCookie: (req: Request, name: string): string | undefined => {
    return req.cookies?.[name];
  },

  clearCookie: (res: Response, name: string) => {
    res.clearCookie(name, {
      ...baseCookieOptions,
      maxAge: 0,
    });
  },
};
