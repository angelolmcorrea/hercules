// Regras do plano grátis. Puras: o servidor decide com elas e o app aplica as mesmas offline.

export type OrigemPlano = "cortesia" | "assinatura" | "cobranca-desligada" | "gratis";
export type EstadoAssinatura = "ativa" | "cancelada" | "tolerancia" | "pendente" | "suspensa" | "pausada" | "encerrada";
export type PlanoPlay = "mensal" | "anual";

export interface Plano {
  completo: boolean;
  origem: OrigemPlano;
  validade: string | null; // ISO; só de assinatura
  renova: boolean;
  estado: EstadoAssinatura | null; // da assinatura mais recente, mesmo sem acesso
  periodo: PlanoPlay | null;
  fichaLivreId: string | null;
  faltaEscolher: boolean; // mais de uma ficha própria e nenhuma escolhida
}

export const PRODUTO_PLAY = "hercules_completo";
export const MOTIVO_PLANO = "plano";
export const EXERCICIOS_LIVRES = 2;
export const FICHAS_PROPRIAS_LIVRES = 1;
// Sem falar com o Google (ou, no app, com o servidor), a assinatura vale até 3 dias além da validade.
export const TOLERANCIA_MS = 3 * 24 * 60 * 60 * 1000;

export interface AssinaturaLida { estado: EstadoAssinatura; validade: Date | null }

export function assinaturaVale(a: AssinaturaLida, agora: Date): boolean {
  if (!a.validade) return false;
  const limite = a.validade.getTime();
  if (a.estado === "cancelada") return agora.getTime() < limite;
  if (a.estado === "ativa" || a.estado === "tolerancia") return agora.getTime() < limite + TOLERANCIA_MS;
  return false;
}

export interface Acesso { completo: boolean; proprias: number; fichaLivreId: string | null }
export interface FichaDoPlano { id: string; pronta: boolean }

// Com uma ficha própria só, ela é a liberada; com mais, vale a escolhida.
export function fichaBloqueada(a: Acesso, f: FichaDoPlano): boolean {
  return !a.completo && !f.pronta && a.proprias > FICHAS_PROPRIAS_LIVRES && a.fichaLivreId !== f.id;
}
// `indice`: lugar do exercício na ordem da ficha, a partir de 0.
export function exercicioBloqueado(a: Acesso, f: FichaDoPlano, indice: number): boolean {
  return !a.completo && f.pronta && indice >= EXERCICIOS_LIVRES;
}
export function podeEditarFicha(a: Acesso, f: FichaDoPlano): boolean {
  return a.completo || (!f.pronta && !fichaBloqueada(a, f));
}
export function podeCriarFicha(a: Acesso): boolean {
  return a.completo || a.proprias < FICHAS_PROPRIAS_LIVRES;
}

// Plano guardado no aparelho, lido sem servidor.
export function planoGuardado(p: Plano, agora: Date): Plano {
  if (p.origem !== "assinatura" || !p.validade) return p;
  if (agora.getTime() < new Date(p.validade).getTime() + TOLERANCIA_MS) return p;
  return { ...p, completo: false, origem: "gratis", renova: false, estado: "encerrada" };
}
