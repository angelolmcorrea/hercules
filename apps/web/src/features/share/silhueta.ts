export interface PontoLL { lat: number; lng: number }

// Projeta lat/lng pra coordenadas SVG dentro de [pad, dim-pad], preservando proporção
// (corrige longitude por cos(lat) — graus de lng "encolhem" longe do equador). Norte
// em cima (lat maior => y menor). Menos de 2 pontos => "".
export function projetarPontos(pontos: PontoLL[], w: number, h: number, pad: number): string {
  if (pontos.length < 2) return "";
  const lats = pontos.map((p) => p.lat);
  const lngs = pontos.map((p) => p.lng);
  const latMin = Math.min(...lats), latMax = Math.max(...lats);
  const lngMin = Math.min(...lngs), lngMax = Math.max(...lngs);
  const kx = Math.cos(((latMin + latMax) / 2) * Math.PI / 180);
  const gw = Math.max((lngMax - lngMin) * kx, 1e-9);
  const gh = Math.max(latMax - latMin, 1e-9);
  const escala = Math.min((w - 2 * pad) / gw, (h - 2 * pad) / gh);
  const offX = (w - gw * escala) / 2;
  const offY = (h - gh * escala) / 2;
  return pontos
    .map((p) => {
      const x = offX + (p.lng - lngMin) * kx * escala;
      const y = offY + (latMax - p.lat) * escala;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
