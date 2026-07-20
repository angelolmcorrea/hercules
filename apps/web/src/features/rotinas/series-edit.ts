// Estado de edição de uma série na ficha (RotinaEditorPage). reps/peso como texto do input.
export type SerieEdit = { id: string; reps: string; peso: string };

// Copia o valor de um campo (reps ou peso) da série `index` para todas as séries
// ABAIXO dela (index+1..fim), naquela ficha. Imutável: retorna novo array; não toca
// nas séries acima nem no outro campo. Índice inválido devolve o array original.
export function aplicarCampoAbaixo(series: SerieEdit[], index: number, campo: "reps" | "peso"): SerieEdit[] {
  if (index < 0 || index >= series.length) return series;
  const valor = series[index]![campo];
  return series.map((s, j) => (j > index ? { ...s, [campo]: valor } : s));
}

// Aplica vários campos da série `index` às séries de baixo, de uma vez (só os campos passados).
export function aplicarCamposAbaixo(series: SerieEdit[], index: number, campos: Array<"reps" | "peso">): SerieEdit[] {
  return campos.reduce((acc, campo) => aplicarCampoAbaixo(acc, index, campo), series);
}
