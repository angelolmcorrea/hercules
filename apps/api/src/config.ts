import "dotenv/config";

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
  appSenha: process.env.APP_SENHA ?? "",
};
