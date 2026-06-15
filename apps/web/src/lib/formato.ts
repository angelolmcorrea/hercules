// Formatação de distância e tempo para as telas de corrida.

export function fmtKm(metros: number): string {
  return (metros / 1000).toFixed(2);
}

export function fmtTempo(seg: number): string {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const mm = m.toString().padStart(2, "0");
  const ss = s.toString().padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
