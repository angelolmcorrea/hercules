// Corrida com GPS (fatia 5) — tipos e lógica pura (haversine/distância/pace).
// Sem dependência de React/Node: reaproveitável no backend, no front e na fase 2 nativa.

export type StatusCorrida = "em_andamento" | "concluida";

export interface CorridaPonto {
  seq: number;
  segmento: number; // gaps (tela bloqueada) abrem novo segmento
  lat: number;
  lng: number;
  tMs: number; // ms desde o início da corrida
  elevacao?: number | null;
  accuracy?: number | null;
}

export interface Corrida {
  id: string;
  status: StatusCorrida;
  iniciadaEm: string;
  concluidaEm: string | null;
  duracaoSeg: number;
  distanciaM: number;
  paceSegKm: number | null;
  notas: string | null;
}

export interface CorridaDetalhe extends Corrida {
  pontos: CorridaPonto[];
}

export interface IniciarCorridaInput {
  id: string;
}

export interface ConcluirCorridaInput {
  duracaoSeg: number;
  pontos: CorridaPonto[];
  notas?: string | null;
}

// Corrida manual (esteira/indoor): sem GPS, distância e tempo informados. `data` (ISO).
export interface CriarCorridaManualInput {
  id: string;
  distanciaM: number;
  duracaoSeg: number;
  data: string;
}

export interface PontoGeo {
  lat: number;
  lng: number;
  segmento?: number;
}

const RAIO_TERRA_M = 6_371_000;

// Distância em metros entre dois pontos (fórmula de haversine).
export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Distância total do trajeto. NÃO soma o salto entre pontos de segmentos
// diferentes (gap de tela bloqueada) — evita inflar a distância com linha reta falsa.
export function distanciaTotalM(pontos: ReadonlyArray<PontoGeo>): number {
  let total = 0;
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1]!;
    const b = pontos[i]!;
    if ((a.segmento ?? 0) !== (b.segmento ?? 0)) continue;
    total += haversineM(a.lat, a.lng, b.lat, b.lng);
  }
  return total;
}

// Pace médio em segundos por km. null quando não há distância/tempo suficiente.
export function paceSegPorKm(distanciaM: number, duracaoSeg: number): number | null {
  if (distanciaM < 1 || duracaoSeg <= 0) return null;
  return Math.round(duracaoSeg / (distanciaM / 1000));
}

// Formata pace (seg/km) como "m:ss". "--" quando indefinido.
export function formatarPace(segPorKm: number | null): string {
  if (segPorKm == null) return "--";
  const m = Math.floor(segPorKm / 60);
  const s = Math.round(segPorKm % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

// Pace instantâneo (s/km) entre dois pontos consecutivos.
// null se gap de segmento, distância < 1m ou sem variação de tempo.
export function paceEntrePontos(a: CorridaPonto, b: CorridaPonto): number | null {
  if (a.segmento !== b.segmento) return null;
  const distM = haversineM(a.lat, a.lng, b.lat, b.lng);
  const dtS = (b.tMs - a.tMs) / 1000;
  if (distM < 1 || dtS <= 0) return null;
  return (dtS / distM) * 1000;
}

// Cor hex para um pace (s/km). Verde escuro → verde → amarelo → laranja → vermelho.
export function corDoPace(segPorKm: number): string {
  if (segPorKm < 270) return "#15803d"; // < 4:30
  if (segPorKm < 330) return "#22c55e"; // 4:30–5:30
  if (segPorKm < 390) return "#eab308"; // 5:30–6:30
  if (segPorKm < 480) return "#f97316"; // 6:30–8:00
  return "#ef4444";                      // ≥ 8:00
}
