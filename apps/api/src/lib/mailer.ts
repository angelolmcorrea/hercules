import nodemailer, { type Transporter } from "nodemailer";
import { config, isProd } from "../config.js";

export interface Email { assunto: string; texto: string }
let transporte: Transporter | null = null;

// Só fora de produção e sem SMTP: é de onde o smoke lê o código.
export const emailsDeTeste: (Email & { para: string })[] = [];

export function emailConfigurado(): boolean {
  return config.smtpHost !== "" || !isProd;
}

export async function enviarEmail(para: string, e: Email): Promise<void> {
  if (!config.smtpHost) {
    if (isProd) throw new Error("SMTP não configurado");
    emailsDeTeste.push({ para, ...e });
    console.log(`[mailer] não enviado (sem SMTP)\n${e.assunto}\n${e.texto}`);
    return;
  }
  transporte ??= nodemailer.createTransport({
    host: config.smtpHost, port: config.smtpPort, secure: config.smtpPort === 465, requireTLS: config.smtpPort !== 465,
    auth: { user: config.smtpUser, pass: config.smtpPass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  await transporte.sendMail({ from: config.smtpFrom, to: para, subject: e.assunto, text: e.texto });
}
