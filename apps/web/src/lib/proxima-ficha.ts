const ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function rotulosDias(dias: number[]): string {
  return [...dias].sort((a, b) => a - b).map((d) => ABREV[d]).filter(Boolean).join(" · ");
}

// Próxima ficha na home: a marcada pra hoje (primeira por posição) ou, na falta,
// a seguinte na ordem à do último treino (circular). Fallback: a primeira ficha.
export function proximaFicha<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number,
): T | null {
  const ordenadas = [...rotinas].sort((a, b) => a.posicao - b.posicao);
  if (ordenadas.length === 0) return null;

  const deHoje = ordenadas.filter((r) => r.diasSemana.includes(hoje));
  if (deHoje.length > 0) return deHoje[0]!;

  const ultima = sessoesConcluidas[0];
  if (ultima?.rotinaId) {
    const i = ordenadas.findIndex((r) => r.id === ultima.rotinaId);
    if (i >= 0) return ordenadas[(i + 1) % ordenadas.length]!;
  }
  return ordenadas[0]!;
}
