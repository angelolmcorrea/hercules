import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.correainfo.hercules",
  appName: "Hércules",
  webDir: "dist",
  backgroundColor: "#0a0a0a",
  android: {
    // Exigência do background-geolocation: sem a ponte antiga, as posições param
    // depois de 5 minutos em segundo plano.
    useLegacyBridge: true,
  },
  plugins: {
    // index.html usa viewport-fit=cover; o Capacitor preenche env(safe-area-inset-*).
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover", style: "DARK" },
    // Só o Google: ligado por padrão, o Facebook traz o SDK dele e a permissão de ID de anúncio.
    // O `cap sync` aplica isto no plugin.
    SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false } },
    LocalNotifications: { smallIcon: "ic_stat_hercules", iconColor: "#C2F53B" },
  },
};

export default config;
