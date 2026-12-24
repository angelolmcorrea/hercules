import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin, CallbackError } from "@capacitor-community/background-geolocation";
import { comoGeolocationPosition } from "./gps-posicao.ts";

// O pacote @capacitor-community/background-geolocation não expõe um objeto
// JS pronto (só os tipos em definitions.d.ts) — o próprio README manda
// registrar o plugin nativo via registerPlugin, como qualquer outro plugin
// Capacitor sem wrapper.
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

export type CallbackPosicao = (pos: GeolocationPosition) => void;
export type CallbackErro = (e: GeolocationPositionError) => void;
export interface Rastreador { parar: () => void; }

// Monta um GeolocationPositionError completo — as constantes de instância
// (PERMISSION_DENIED/POSITION_UNAVAILABLE/TIMEOUT) fazem parte da interface
// DOM real e código que faz `e.code === e.PERMISSION_DENIED` (caso de
// useRastreamento.ts) depende delas existirem, não só de `code`/`message`.
function comoGeolocationPositionError(code: number, message: string): GeolocationPositionError {
  return {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

// O plugin (ver ios/Plugin/Swift/Plugin.swift em
// @capacitor-community/background-geolocation) só sinaliza um código estável
// pra negação de permissão: reject("Permission denied.", "NOT_AUTHORIZED").
// Qualquer outra falha do CLLocationManager chega como
// reject(error.localizedDescription, nil) — sem code. Sem forma de
// distinguir esses casos, POSITION_UNAVAILABLE é o mais próximo dos três
// códigos W3C ("a posição não pôde ser determinada").
function erroDoWatcher(error: CallbackError): GeolocationPositionError {
  const code = error.code === "NOT_AUTHORIZED" ? 1 : 2;
  return comoGeolocationPositionError(code, error.message);
}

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

  const watcherReady = BackgroundGeolocation.addWatcher(
    {
      backgroundMessage: "Rastreando sua corrida",
      backgroundTitle: "Hércules",
      requestPermissions: true,
      distanceFilter: 3,
    },
    (location, error) => {
      if (error) {
        onErr(erroDoWatcher(error));
        return;
      }
      if (!location) return;
      onPos(comoGeolocationPosition(location.latitude, location.longitude, location.accuracy ?? null, location.altitude ?? null));
    },
  );

  // Se a própria promise de addWatcher rejeitar (não o callback sendo
  // chamado com erro), o watcher nunca chegou a existir — sem isso vira uma
  // unhandled rejection e o chamador não fica sabendo que o GPS não iniciou.
  watcherReady.catch((e: unknown) => {
    onErr(comoGeolocationPositionError(2, e instanceof Error ? e.message : "Falha ao iniciar o GPS nativo"));
  });

  return {
    // Encadeia na própria promise em vez de depender de uma variável setada
    // pelo .then() — se parar() for chamado antes de addWatcher resolver
    // (plausível: diálogo de permissão do iOS + cleanup de efeito do React
    // disparando rápido), a remoção não pode ficar perdida.
    parar: () => {
      void watcherReady
        .then((id) => BackgroundGeolocation.removeWatcher({ id }))
        .catch(() => {});
    },
  };
}
