// Alvo de repetições é sempre um único número (decisão 2026-06-14: nada de faixa
// "N-N" tipo "8-12"). Normaliza qualquer entrada: faixa/legado vira o MAIOR número
// presente; sem dígito (ou vazio/null) vira null.
export function normalizarReps(v: string | null | undefined): string | null {
  if (v == null) return null;
  const nums = String(v).match(/\d+/g);
  if (!nums) return null;
  return String(Math.max(...nums.map(Number)));
}
