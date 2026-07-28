// Conta quantas séries da sessão ainda não foram marcadas como concluídas — usado no
// modal de confirmação de "Concluir treino" (mostra "Faltam N séries" só quando N > 0).
// `feitas` é o estado local de SessaoPage (fallback: o que veio do servidor em `concluida`),
// mesma regra já usada em `descansarApos`.
import type { ExercicioSessao } from "@hercules/shared";

export function contarSeriesPendentes(exercicios: ExercicioSessao[], feitas: Record<string, boolean>): number {
  return exercicios.flatMap((e) => e.series).filter((s) => !(feitas[s.id] ?? s.concluida)).length;
}
