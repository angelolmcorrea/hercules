// Núcleo da fila de salvamento da sessão. Sem React, sem fetch — importável por
// tsx/node:test. Persistência em localStorage (sobrevive a fechar o app).
import { MOTIVO_PLANO, type SincronizarSessaoInput, type NovaSerieInput } from "@hercules/shared";
import { ApiError } from "../../services/api-error.ts";

export type SeriePatch = {
  peso?: number | null;
  reps?: number | null;
  rpe?: number | null;
  aquecimento?: boolean;
  concluida?: boolean;
};

export interface CriarPend {
  id: string;
  input: SincronizarSessaoInput;
}

export interface FilaPersistida {
  criar: CriarPend | null;
  novasSeries: Record<string, NovaSerieInput>;
  remocoes: string[];
  ordem: string[] | null;
  series: Record<string, SeriePatch>;
  concluir: string | null;
}

const CHAVE = "hercules.fila";

export function ehRetentavel(erro: unknown): boolean {
  if (erro instanceof ApiError) return erro.status >= 500;
  return true;
}

// Fora do plano: descarta só aquele item e segue, para não segurar o resto do treino.
export function ehRecusaPlano(erro: unknown): boolean {
  return erro instanceof ApiError && erro.status === 403 && erro.motivo === MOTIVO_PLANO;
}
export const AVISO_PLANO = "Uma mudança na ficha não foi salva: ela faz parte da assinatura. O resto do treino está salvo.";

export function mesclar(
  series: Map<string, SeriePatch>,
  serieId: string,
  patch: SeriePatch,
): Map<string, SeriePatch> {
  const novo = new Map(series);
  novo.set(serieId, { ...novo.get(serieId), ...patch });
  return novo;
}

export function backoffMs(tentativa: number): number {
  return Math.min(30_000, 1_000 * 2 ** tentativa);
}

export function patchIgual(a: SeriePatch | undefined, b: SeriePatch): boolean {
  return (
    !!a &&
    a.peso === b.peso &&
    a.reps === b.reps &&
    a.rpe === b.rpe &&
    a.aquecimento === b.aquecimento &&
    a.concluida === b.concluida
  );
}

export function carregar(): FilaPersistida {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE) : null;
    if (!raw) return { criar: null, novasSeries: {}, remocoes: [], ordem: null, series: {}, concluir: null };
    const p = JSON.parse(raw) as Partial<FilaPersistida>;
    return { criar: p.criar ?? null, novasSeries: p.novasSeries ?? {}, remocoes: p.remocoes ?? [], ordem: p.ordem ?? null, series: p.series ?? {}, concluir: p.concluir ?? null };
  } catch {
    return { criar: null, novasSeries: {}, remocoes: [], ordem: null, series: {}, concluir: null };
  }
}

export function salvar(criar: CriarPend | null, novasSeries: Map<string, NovaSerieInput>, remocoes: string[], ordem: string[] | null, series: Map<string, SeriePatch>, concluir: string | null): void {
  if (typeof localStorage === "undefined") return;
  const obj: FilaPersistida = { criar, novasSeries: Object.fromEntries(novasSeries), remocoes, ordem, series: Object.fromEntries(series), concluir };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(obj));
  } catch {
    /* quota/privado: ignora */
  }
}

export function limpar(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(CHAVE);
}

export function enfileirarCriacao(id: string, input: SincronizarSessaoInput): void {
  const atual = carregar();
  salvar({ id, input }, new Map(Object.entries(atual.novasSeries)), atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);
}

export function limparCriacao(): void {
  const atual = carregar();
  salvar(null, new Map(Object.entries(atual.novasSeries)), atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);
}

export function enfileirarNovaSerie(input: NovaSerieInput): void {
  const atual = carregar();
  const novas = new Map(Object.entries(atual.novasSeries));
  novas.set(input.serieId, input);
  salvar(atual.criar, novas, atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);
}

export function enfileirarRemocao(serieId: string): void {
  const atual = carregar();
  const series = new Map(Object.entries(atual.series));
  series.delete(serieId);
  if (atual.novasSeries[serieId]) {
    const novas = new Map(Object.entries(atual.novasSeries));
    novas.delete(serieId);
    salvar(atual.criar, novas, atual.remocoes, atual.ordem, series, atual.concluir);
    return;
  }
  const remocoes = atual.remocoes.includes(serieId) ? atual.remocoes : [...atual.remocoes, serieId];
  salvar(atual.criar, new Map(Object.entries(atual.novasSeries)), remocoes, atual.ordem, series, atual.concluir);
}

export function enfileirarOrdem(ordem: string[]): void {
  const atual = carregar();
  salvar(atual.criar, new Map(Object.entries(atual.novasSeries)), atual.remocoes, ordem, new Map(Object.entries(atual.series)), atual.concluir);
}
