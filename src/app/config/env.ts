import dotenv from "dotenv";

dotenv.config();

const required = (key: string): string => {
  const val = process.env[key];
  if (val === undefined || val === "") {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val;
};

export const env = {
  PORT: Number(required("PORT")),
  NODE_ENV: required("NODE_ENV") as "development" | "production" | "test",
  BACKEND_URL: required("BACKEND_URL"),
  DEFAULT_TIMEZONE: process.env.DEFAULT_TIMEZONE || "UTC",
  DATABASE_URL: required("DATABASE_URL"),

  ACCESS_TOKEN_SECRET: required("ACCESS_TOKEN_SECRET"),
  REFRESH_TOKEN_SECRET: required("REFRESH_TOKEN_SECRET"),
  ACCESS_TOKEN_EXPIRES_IN: required("ACCESS_TOKEN_EXPIRES_IN"),
  REFRESH_TOKEN_EXPIRES_IN: required("REFRESH_TOKEN_EXPIRES_IN"),

  FRONTEND_URL: required("FRONTEND_URL"),
  ALLOWED_ORIGINS: required("ALLOWED_ORIGINS"),
  COOKIE_DOMAIN: required("COOKIE_DOMAIN"),

  CLOUDINARY_CLOUD_NAME: required("CLOUDINARY_CLOUD_NAME"),
  CLOUDINARY_API_KEY: required("CLOUDINARY_API_KEY"),
  CLOUDINARY_API_SECRET: required("CLOUDINARY_API_SECRET"),

  SMTP_HOST: required("SMTP_HOST"),
  SMTP_PORT: Number(required("SMTP_PORT")),
  SMTP_SECURE: process.env.SMTP_SECURE === "true",
  SMTP_USER: required("SMTP_USER"),
  SMTP_PASS: required("SMTP_PASS"),
  SMTP_FROM: required("SMTP_FROM"),
  RESEND_API_KEY: process.env.RESEND_API_KEY || "",

  ADMIN_EMAIL: process.env.ADMIN_EMAIL || "",
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "",
  ADMIN_DISPLAY_NAME: process.env.ADMIN_DISPLAY_NAME || "Admin",
};
