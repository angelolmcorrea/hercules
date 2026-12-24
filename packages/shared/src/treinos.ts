import type { Rotina } from "./index.js";

// Um treino reúne as fichas de uma semana. No máximo um ativo por conta.
export interface Treino {
  id: string;
  nome: string;
  posicao: number;
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface TreinoComFichas extends Treino {
  fichas: Rotina[];
}

export interface TreinoInput {
  id: string; // gerado no cliente
  nome?: string; // sem nome, o servidor usa o automático
}

// "Treino 01", "Treino 02"...: o maior número já usado nesse formato, mais um.
export function proximoNomeTreino(nomes: string[]): string {
  const maior = nomes.reduce((m, n) => Math.max(m, Number(/^Treino (\d{1,4})$/.exec(n.trim())?.[1] ?? 0)), 0);
  return `Treino ${String(maior + 1).padStart(2, "0")}`;
}
