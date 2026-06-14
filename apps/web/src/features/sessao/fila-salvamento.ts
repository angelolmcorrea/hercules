// Núcleo da fila de salvamento da sessão. Sem React, sem fetch — importável por
// tsx/node:test. Persistência em localStorage (sobrevive a fechar o app).
import { ApiError } from "../../services/api-error.ts";

export type SeriePatch = {
  peso?: number | null;
  reps?: number | null;
  rpe?: number | null;
  aquecimento?: boolean;
  concluida?: boolean;
};

export interface FilaPersistida {
  series: Record<string, SeriePatch>;
  concluir: string | null;
}

const CHAVE = "hercules.fila";

export function ehRetentavel(erro: unknown): boolean {
  if (erro instanceof ApiError) return erro.status >= 500;
  return true;
}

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
    if (!raw) return { series: {}, concluir: null };
    const p = JSON.parse(raw) as Partial<FilaPersistida>;
    return { series: p.series ?? {}, concluir: p.concluir ?? null };
  } catch {
    return { series: {}, concluir: null };
  }
}

export function salvar(series: Map<string, SeriePatch>, concluir: string | null): void {
  if (typeof localStorage === "undefined") return;
  const obj: FilaPersistida = { series: Object.fromEntries(series), concluir };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(obj));
  } catch {
    /* quota/privado: ignora */
  }
}

export function limpar(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(CHAVE);
}
