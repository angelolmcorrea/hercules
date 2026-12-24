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
    LocalNotifications: { smallIcon: "ic_stat_hercules", iconColor: "#C2F53B" },
  },
};

export default config;
