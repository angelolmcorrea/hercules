import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import type { CorridaPonto } from "@hercules/shared";
import { distanciaTotalM, haversineM, paceSegPorKm } from "@hercules/shared";
import { iniciarWatch, type Rastreador } from "./gps-nativo.ts";
import { esconderInterrompeGps } from "./segmento.ts";

// Dois beeps ascendentes (A5 → C6) ao cruzar cada marco de 1 km.
function tocarBeepKm(): void {
  try {
    const ctx = new AudioContext();
    const beep = (t: number, freq: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.start(t);
      osc.stop(t + dur);
    };
    beep(ctx.currentTime, 880, 0.15);        // A5
    beep(ctx.currentTime + 0.18, 1046, 0.2); // C6
    setTimeout(() => void ctx.close(), 600);
  } catch { /* sem suporte / autoplay bloqueado: ignora silenciosamente */ }
}

// Limiares de qualidade do sinal (metros / m/s / ms).
const MAX_ACCURACY_M = 30; // descarta fix impreciso
const MIN_DESLOCAMENTO_M = 3; // ignora micro-jitter parado
const MAX_VELOCIDADE_MS = 15; // descarta spike de GPS (~54 km/h)
const GAP_MS = 8000; // intervalo sem ponto que abre novo segmento (gap de tela bloqueada)

type WakeLockLike = { release: () => Promise<void> };
type NavComWakeLock = Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockLike> } };

interface EstadoRastreamento {
  pontos: CorridaPonto[];
  distanciaM: number;
  duracaoSeg: number;
  paceSegKm: number | null;
  semSinal: boolean;
  erro: string | null;
  finalizar: () => { duracaoSeg: number; pontos: CorridaPonto[] };
  limpar: () => void;
}

function chave(id: string): string {
  return `hercules.corrida.${id}`;
}

// Rastreia uma corrida ao vivo: GPS de alta precisão + wake lock. Acumula pontos
// (com filtragem), persiste no localStorage (sobrevive a reload) e calcula stats.
export function useRastreamento(corridaId: string, iniciadaEm: string): EstadoRastreamento {
  const tInicioMs = new Date(iniciadaEm).getTime();
  const pontosRef = useRef<CorridaPonto[]>([]);
  const seqRef = useRef(0);
  const segmentoRef = useRef(0);
  const distanciaRef = useRef(0);
  const kmSonadoRef = useRef(0);
  const voltouDeBackground = useRef(false);
  const wakeRef = useRef<WakeLockLike | null>(null);
  const rastreadorRef = useRef<Rastreador | null>(null);

  const [pontos, setPontos] = useState<CorridaPonto[]>([]);
  const [distanciaM, setDistanciaM] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());
  const [semSinal, setSemSinal] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const duracaoSeg = Math.max(0, Math.floor((agora - tInicioMs) / 1000));
  const paceSegKm = paceSegPorKm(distanciaM, duracaoSeg);

  const persistir = useCallback(() => {
    try {
      localStorage.setItem(chave(corridaId), JSON.stringify({ pontos: pontosRef.current, segmento: segmentoRef.current }));
    } catch { /* quota/privado: ignora */ }
  }, [corridaId]);

  const pedirWakeLock = useCallback(async () => {
    try {
      const wl = (navigator as NavComWakeLock).wakeLock;
      if (wl) wakeRef.current = await wl.request("screen");
    } catch { /* negado/sem suporte: a tela pode apagar; o GPS segue enquanto em foreground */ }
  }, []);

  // cronômetro de tempo decorrido
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!corridaId || !iniciadaEm) return;

    // restaura pontos salvos (reload no meio da corrida)
    try {
      const raw = localStorage.getItem(chave(corridaId));
      if (raw) {
        const salvo = JSON.parse(raw) as { pontos: CorridaPonto[]; segmento: number };
        if (Array.isArray(salvo.pontos) && salvo.pontos.length > 0) {
          pontosRef.current = salvo.pontos;
          seqRef.current = salvo.pontos[salvo.pontos.length - 1]!.seq + 1;
          segmentoRef.current = salvo.segmento ?? salvo.pontos[salvo.pontos.length - 1]!.segmento;
          distanciaRef.current = distanciaTotalM(salvo.pontos);
          kmSonadoRef.current = Math.floor(distanciaRef.current / 1000);
          setPontos([...salvo.pontos]);
          setDistanciaM(distanciaRef.current);
          setSemSinal(false);
        }
      }
    } catch { /* ignora json corrompido */ }

    void pedirWakeLock();

    if (!Capacitor.isNativePlatform() && !navigator.geolocation) {
      setErro("Geolocalização indisponível neste dispositivo.");
      return;
    }

    function onPos(pos: GeolocationPosition): void {
      const { latitude, longitude, accuracy, altitude } = pos.coords;
      const tMs = Date.now() - tInicioMs;

      // segmento: volta de background ou intervalo grande sem ponto = gap
      const ultimo = pontosRef.current[pontosRef.current.length - 1];
      if (voltouDeBackground.current) {
        if (pontosRef.current.length > 0) segmentoRef.current += 1;
        voltouDeBackground.current = false;
      } else if (ultimo && tMs - ultimo.tMs > GAP_MS) {
        segmentoRef.current += 1;
      }

      if (accuracy != null && accuracy > MAX_ACCURACY_M) return; // fix ruim

      const ultimoMesmoSeg = ultimo && ultimo.segmento === segmentoRef.current ? ultimo : null;
      if (ultimoMesmoSeg) {
        const d = haversineM(ultimoMesmoSeg.lat, ultimoMesmoSeg.lng, latitude, longitude);
        const dt = (tMs - ultimoMesmoSeg.tMs) / 1000;
        if (d < MIN_DESLOCAMENTO_M) { setSemSinal(false); return; } // parado
        if (dt > 0 && d / dt > MAX_VELOCIDADE_MS) return; // spike
        distanciaRef.current += d;
        const kmAtual = Math.floor(distanciaRef.current / 1000);
        if (kmAtual > kmSonadoRef.current) {
          kmSonadoRef.current = kmAtual;
          tocarBeepKm();
        }
      }

      const ponto: CorridaPonto = {
        seq: seqRef.current++,
        segmento: segmentoRef.current,
        lat: latitude,
        lng: longitude,
        tMs,
        elevacao: altitude ?? null,
        accuracy: accuracy ?? null,
      };
      pontosRef.current.push(ponto);
      setPontos([...pontosRef.current]);
      setDistanciaM(distanciaRef.current);
      setSemSinal(false);
      persistir();
    }

    function onErr(e: GeolocationPositionError): void {
      if (e.code === e.PERMISSION_DENIED) setErro("Permissão de localização negada.");
    }

    rastreadorRef.current = iniciarWatch(onPos, onErr);

    function onVisibilidade(): void {
      if (document.hidden) {
        // próximo fix abre novo segmento, só onde o GPS de fato parou
        if (esconderInterrompeGps(Capacitor.isNativePlatform())) voltouDeBackground.current = true;
      } else {
        void pedirWakeLock(); // iOS solta o wake lock ao sair; re-adquire
      }
    }
    document.addEventListener("visibilitychange", onVisibilidade);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilidade);
      rastreadorRef.current?.parar();
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    };
  }, [corridaId, iniciadaEm, tInicioMs, pedirWakeLock, persistir]);

  const finalizar = useCallback(() => {
    rastreadorRef.current?.parar();
    rastreadorRef.current = null;
    void wakeRef.current?.release().catch(() => {});
    return { duracaoSeg: Math.max(0, Math.floor((Date.now() - tInicioMs) / 1000)), pontos: [...pontosRef.current] };
  }, [tInicioMs]);

  const limpar = useCallback(() => {
    try { localStorage.removeItem(chave(corridaId)); } catch { /* ignora */ }
  }, [corridaId]);

  return { pontos, distanciaM, duracaoSeg, paceSegKm, semSinal, erro, finalizar, limpar };
}
