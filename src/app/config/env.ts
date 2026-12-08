import dotenv from "dotenv";

dotenv.config();

const required = (key: string, fallback?: string): string => {
  const val = process.env[key] ?? fallback;
  if (val === undefined || val === "") {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val;
};

export const env = {
  PORT: Number(process.env.PORT || 5362),
  NODE_ENV: (process.env.NODE_ENV || "development") as "development" | "production" | "test",
  DATABASE_URL: required("DATABASE_URL"),

  ACCESS_TOKEN_SECRET: required("ACCESS_TOKEN_SECRET"),
  REFRESH_TOKEN_SECRET: required("REFRESH_TOKEN_SECRET"),
  ACCESS_TOKEN_EXPIRES_IN: process.env.ACCESS_TOKEN_EXPIRES_IN || "15m",
  REFRESH_TOKEN_EXPIRES_IN: process.env.REFRESH_TOKEN_EXPIRES_IN || "7d",

  FRONTEND_URL: required("FRONTEND_URL", "http://localhost:6235"),
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || "http://localhost:6235",
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || "localhost",

  CLOUDINARY_CLOUD_NAME: required("CLOUDINARY_CLOUD_NAME"),
  CLOUDINARY_API_KEY: required("CLOUDINARY_API_KEY"),
  CLOUDINARY_API_SECRET: required("CLOUDINARY_API_SECRET"),

  SMTP_HOST: process.env.SMTP_HOST || "smtp.gmail.com",
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_SECURE: process.env.SMTP_SECURE === "true",
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  SMTP_FROM: process.env.SMTP_FROM || "8 AM <noreply@eightam.com>",
  RESEND_API_KEY: process.env.RESEND_API_KEY || "",
};
