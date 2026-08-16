import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import { comoGeolocationPosition } from "./gps-posicao.ts";

// O pacote @capacitor-community/background-geolocation não expõe um objeto
// JS pronto (só os tipos em definitions.d.ts) — o próprio README manda
// registrar o plugin nativo via registerPlugin, como qualquer outro plugin
// Capacitor sem wrapper.
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

export type CallbackPosicao = (pos: GeolocationPosition) => void;
export type CallbackErro = (e: GeolocationPositionError) => void;
export interface Rastreador { parar: () => void; }

// Fonte única de GPS pra useRastreamento.ts: no navegador usa a Geolocation API
// padrão (pausa com tela bloqueada); no app nativo usa background-geolocation,
// que continua entregando fixes com a tela bloqueada via UIBackgroundModes.
export function iniciarWatch(onPos: CallbackPosicao, onErr: CallbackErro): Rastreador {
  if (!Capacitor.isNativePlatform()) {
    const id = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 15000,
    });
    return { parar: () => navigator.geolocation.clearWatch(id) };
  }

  let watcherId: string | null = null;
  void BackgroundGeolocation.addWatcher(
    {
      backgroundMessage: "Rastreando sua corrida",
      backgroundTitle: "Hércules",
      requestPermissions: true,
      distanceFilter: 3,
    },
    (location, error) => {
      if (error) {
        onErr({ code: 1, message: error.message } as GeolocationPositionError);
        return;
      }
      if (!location) return;
      onPos(comoGeolocationPosition(location.latitude, location.longitude, location.accuracy ?? null, location.altitude ?? null));
    },
  ).then((id) => { watcherId = id; });

  return {
    parar: () => { if (watcherId) void BackgroundGeolocation.removeWatcher({ id: watcherId }); },
  };
}
