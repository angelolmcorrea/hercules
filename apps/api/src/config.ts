import "dotenv/config";
import { CONTATO_EMAIL } from "@hercules/shared";

export const isProd = process.env.NODE_ENV === "production";

export const config = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: process.env.DATABASE_URL ?? "",
  // Lista separada por vírgula — o app nativo (Capacitor) roda em origem cruzada
  // (capacitor://localhost) e precisa estar na lista além do domínio do PWA.
  corsOrigin: (process.env.CORS_ORIGIN ?? "http://localhost:5173").split(",").map((s) => s.trim()),
  webDistDir: process.env.WEB_DIST_DIR ?? "",
  mediaExerciciosDir: process.env.MEDIA_EXERCICIOS_DIR ?? "",
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT ?? "mailto:exemplo@exemplo.com",
  cadastroAberto: process.env.CADASTRO_ABERTO === "true",
  // Assina códigos e nonces. Obrigatório em produção; as rotas novas recusam sem ele.
  contaSegredo: process.env.CONTA_SEGREDO ?? (isProd ? "" : "segredo-de-desenvolvimento"),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT ?? 465),
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPass: process.env.SMTP_PASS ?? "",
  smtpFrom: process.env.SMTP_FROM ?? `Hércules <${CONTATO_EMAIL}>`,
  // Desligada, ninguém tem limite: não haveria como assinar.
  cobrancaAtiva: process.env.COBRANCA_ATIVA === "true",
  playPacote: process.env.PLAY_PACOTE ?? "com.correainfo.hercules",
  playCredencial: process.env.PLAY_CREDENCIAL ?? "", // caminho do arquivo da conta de serviço
  emailsPorDia: Number(process.env.EMAILS_POR_DIA ?? 200),
};
