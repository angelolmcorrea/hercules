import { exercicioBloqueado, fichaBloqueada, planoGuardado, podeEditarFicha, type Acesso, type Plano, type Rotina, type RotinaDetalhe, type TreinoComFichas } from "@hercules/shared";

// Sem plano guardado (versão antiga do app, ou primeira abertura), quem limita é o servidor.
export const PLANO_ABERTO: Plano = { completo: true, origem: "cobranca-desligada", validade: null, renova: false, estado: null, periodo: null, fichaLivreId: null, faltaEscolher: false };

// Os avisos do servidor podem ser de quando a assinatura valia: aqui o cadeado é refeito
// com o plano de agora. Sem a lista de treinos, vale o que veio na própria ficha.
export function montarAcesso(guardado: Plano | null, treinos: TreinoComFichas[] | undefined, agora: Date): Acesso & { plano: Plano } {
  const base = planoGuardado(guardado ?? PLANO_ABERTO, agora);
  const proprias = (treinos ?? []).reduce((n, t) => n + t.fichas.filter((f) => !f.pronta).length, 0);
  const existe = (treinos ?? []).some((t) => t.fichas.some((f) => f.id === base.fichaLivreId));
  const fichaLivreId = treinos && !existe ? null : base.fichaLivreId;
  const plano = treinos ? { ...base, fichaLivreId, faltaEscolher: !base.completo && proprias > 1 && fichaLivreId === null } : base;
  return { completo: base.completo, proprias, fichaLivreId, plano };
}

export function bloqueada(a: Acesso, f: Pick<Rotina, "id" | "pronta" | "bloqueada">): boolean {
  if (a.completo) return false;
  return a.proprias === 0 ? f.bloqueada === true : fichaBloqueada(a, { id: f.id, pronta: f.pronta === true });
}
export function editavel(a: Acesso, f: Pick<Rotina, "id" | "pronta" | "bloqueada">): boolean {
  return !bloqueada(a, f) && podeEditarFicha(a, { id: f.id, pronta: f.pronta === true });
}
export function comCadeados(a: Acesso, r: RotinaDetalhe): RotinaDetalhe {
  return { ...r, exercicios: r.exercicios.map((e, i) => ({ ...e, bloqueado: exercicioBloqueado(a, { id: r.id, pronta: r.pronta === true }, i) })) };
}
// O que entra no treino começado sem internet. Null = ficha fora do plano.
export function paraTreinar(a: Acesso, r: RotinaDetalhe): RotinaDetalhe | null {
  if (bloqueada(a, r)) return null;
  return { ...r, exercicios: comCadeados(a, r).exercicios.filter((e) => !e.bloqueado) };
}
// Durante o treino: mudar séries e ordem, e acrescentar exercício. Quem começou com a
// ficha inteira (assinatura venceu no meio) termina do mesmo jeito, sem mexer na ficha.
export function limitesDoTreino(a: Acesso, f: Rotina | undefined, exerciciosNaSessao: number, livres: number): { series: boolean; exercicio: boolean } {
  if (a.completo || !f) return { series: true, exercicio: true };
  if (editavel(a, f)) return { series: true, exercicio: true };
  return { series: f.pronta !== true || exerciciosNaSessao > livres, exercicio: false };
}
