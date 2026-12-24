import type { Rotina, TreinoComFichas } from "@hercules/shared";

export const treinoAtivo = (treinos: TreinoComFichas[] | undefined): TreinoComFichas | undefined => treinos?.find((t) => t.ativo);
export const ativoPrimeiro = (treinos: TreinoComFichas[]): TreinoComFichas[] => [...treinos].sort((a, b) => Number(b.ativo) - Number(a.ativo));
export const proximaPosicao = (fichas: Rotina[]): number => fichas.reduce((m, f) => Math.max(m, f.posicao + 1), 0);
export const diasDoTreino = (fichas: Rotina[]): number[] => [...new Set(fichas.flatMap((f) => f.diasSemana))];
export const contarFichas = (n: number): string => (n === 0 ? "Nenhuma ficha" : n === 1 ? "1 ficha" : `${n} fichas`);
