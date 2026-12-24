import type { FilaPersistida } from "../sessao/fila-salvamento.ts";
import { limparCacheApi } from "./auth-offline.ts";

const EXATAS = ["hercules.fila", "hercules.sessao-local", "hercules.descanso"];
const DONO = "hercules.dono";

export function chavesDaConta(todas: string[]): string[] {
  return todas.filter((c) => EXATAS.includes(c) || c.startsWith("hercules.corrida."));
}
export function mudouDeDono(anterior: string | null, atual: string): boolean {
  return anterior !== null && anterior !== atual;
}
// A chave de uma corrida só existe enquanto ela não foi salva no servidor.
export function temPendencia(f: FilaPersistida, chaves: string[]): boolean {
  return chaves.some((c) => c.startsWith("hercules.corrida.")) || !!(f.criar || f.ordem || f.concluir || f.remocoes.length || Object.keys(f.novasSeries).length || Object.keys(f.series).length);
}

export async function limparDadosLocais(): Promise<void> {
  for (const c of chavesDaConta(Object.keys(localStorage))) localStorage.removeItem(c);
  localStorage.removeItem(DONO);
  await limparCacheApi();
}

// Roda antes de desenhar o app: cobre também a sessão que venceu e foi trocada por outra pessoa.
// Devolve true quando apagou os dados de outra conta.
export async function garantirDono(id: string): Promise<boolean> {
  const mudou = mudouDeDono(localStorage.getItem(DONO), id);
  if (mudou) await limparDadosLocais();
  localStorage.setItem(DONO, id);
  return mudou;
}
