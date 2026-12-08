import nodemailer from "nodemailer";
import ejs from "ejs";
import path from "path";
import { env } from "../config/env";

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  auth: {
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
  },
});

interface ISendEmailOptions {
  to: string;
  subject: string;
  templateName: string;
  templateData: Record<string, unknown>;
}

export const sendEmail = async ({
  to,
  subject,
  templateName,
  templateData,
}: ISendEmailOptions) => {
  const templatePath = path.join(process.cwd(), "src", "app", "templates", `${templateName}.ejs`);
  const html = await ejs.renderFile(templatePath, templateData);

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    html,
  });
};
