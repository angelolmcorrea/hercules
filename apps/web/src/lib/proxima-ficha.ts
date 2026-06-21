const ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function rotulosDias(dias: number[]): string {
  return [...dias].sort((a, b) => a - b).map((d) => ABREV[d]).filter(Boolean).join(" · ");
}

// Próximas fichas na home: TODAS as marcadas pra hoje (ordem de posição);
// na falta, a seguinte na rotação à do último treino (circular). Fallback: a primeira.
export function proximasFichas<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number,
): T[] {
  const ordenadas = [...rotinas].sort((a, b) => a.posicao - b.posicao);
  if (ordenadas.length === 0) return [];

  const deHoje = ordenadas.filter((r) => r.diasSemana.includes(hoje));
  if (deHoje.length > 0) return deHoje;

  const ultima = sessoesConcluidas[0];
  if (ultima?.rotinaId) {
    const i = ordenadas.findIndex((r) => r.id === ultima.rotinaId);
    if (i >= 0) return [ordenadas[(i + 1) % ordenadas.length]!];
  }
  return [ordenadas[0]!];
}
