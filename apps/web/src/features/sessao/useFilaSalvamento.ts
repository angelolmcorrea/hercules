import { useCallback, useEffect, useRef, useState } from "react";
import {
  AVISO_PLANO,
  backoffMs,
  carregar,
  ehRecusaPlano,
  ehRetentavel,
  mesclar,
  patchIgual,
  salvar,
  type CriarPend,
  type SeriePatch,
} from "./fila-salvamento.ts";
import { ApiError } from "../../services/api-error.ts";
import type { NovaSerieInput, ResumoTreino, SessaoExecucao } from "@hercules/shared";
import { marcarSincronizada } from "./sessao-local.ts";

export type StatusFila = "ok" | "salvando" | "pendente";

interface Deps {
  sincronizarSessao: (id: string, input: CriarPend["input"]) => Promise<SessaoExecucao>;
  adicionarSerie: (input: NovaSerieInput) => Promise<SessaoExecucao>;
  removerSerie: (serieId: string) => Promise<SessaoExecucao>;
  reordenarSessao: (ordem: string[]) => Promise<SessaoExecucao>;
  registrarSerie: (serieId: string, patch: SeriePatch) => Promise<void>;
  concluirSessao: (sessaoId: string) => Promise<ResumoTreino>;
  onConcluido: (resumo: ResumoTreino) => void;
  onErroFatal: (msg: string) => void;
}

interface Fila {
  enfileirarSerie: (serieId: string, patch: SeriePatch) => void;
  enfileirarNovaSerie: (input: NovaSerieInput) => void;
  enfileirarRemocao: (serieId: string) => void;
  enfileirarOrdem: (ordem: string[]) => void;
  enfileirarConcluir: (sessaoId: string) => void;
  status: StatusFila;
}

export function useFilaSalvamento(deps: Deps): Fila {
  const pendentes = useRef<Map<string, SeriePatch>>(new Map());
  const concluirPend = useRef<string | null>(null);
  const criarPend = useRef<CriarPend | null>(null);
  const novasSeriesPend = useRef<Map<string, NovaSerieInput>>(new Map());
  const remocoesPend = useRef<string[]>([]);
  const ordemPend = useRef<string[] | null>(null);
  const tentativa = useRef(0);
  const enviando = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const [status, setStatus] = useState<StatusFila>("ok");

  const persistir = useCallback(() => salvar(criarPend.current, novasSeriesPend.current, remocoesPend.current, ordemPend.current, pendentes.current, concluirPend.current), []);

  const recomputarStatus = useCallback(() => {
    if (enviando.current) return setStatus("salvando");
    const temPendencia = criarPend.current !== null || novasSeriesPend.current.size > 0 || remocoesPend.current.length > 0 || ordemPend.current !== null || pendentes.current.size > 0 || concluirPend.current !== null;
    setStatus(temPendencia ? "pendente" : "ok");
  }, []);

  const flushRef = useRef<() => Promise<void>>(async () => {});

  const agendarRetry = useCallback(() => {
    if (timer.current) return;
    const ms = backoffMs(tentativa.current);
    tentativa.current += 1;
    timer.current = setTimeout(() => {
      timer.current = null;
      void flushRef.current();
    }, ms);
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    if (enviando.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      recomputarStatus();
      return;
    }
    enviando.current = true;
    setStatus("salvando");
    const { sincronizarSessao, adicionarSerie, removerSerie, registrarSerie, concluirSessao, onConcluido, onErroFatal } = depsRef.current;

    // (0) Criação da sessão offline tem que confirmar ANTES de qualquer PATCH de série.
    if (criarPend.current) {
      try {
        await sincronizarSessao(criarPend.current.id, criarPend.current.input);
        marcarSincronizada();
        criarPend.current = null;
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) {
          enviando.current = false;
          recomputarStatus();
          agendarRetry();
          return;
        }
        criarPend.current = null;
        persistir();
        onErroFatal(`Não foi possível criar a sessão (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false;
        recomputarStatus();
        return;
      }
    }

    // (0.5) Séries adicionadas têm que existir no servidor ANTES dos PATCHes delas.
    for (const serieId of [...novasSeriesPend.current.keys()]) {
      const input = novasSeriesPend.current.get(serieId)!;
      try {
        await adicionarSerie(input);
        novasSeriesPend.current.delete(serieId);
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        novasSeriesPend.current.delete(serieId);
        if (ehRecusaPlano(err)) pendentes.current.delete(serieId); // a série não existe no servidor
        persistir();
        if (ehRecusaPlano(err)) { onErroFatal(AVISO_PLANO); continue; }
        onErroFatal(`Não foi possível adicionar a série (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false; recomputarStatus(); return;
      }
    }

    // (0.6) Remoções de séries do servidor (antes dos PATCHes).
    for (const serieId of [...remocoesPend.current]) {
      try {
        await removerSerie(serieId);
        remocoesPend.current = remocoesPend.current.filter((x) => x !== serieId);
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        remocoesPend.current = remocoesPend.current.filter((x) => x !== serieId);
        persistir();
        if (ehRecusaPlano(err)) { onErroFatal(AVISO_PLANO); continue; }
        onErroFatal(`Não foi possível remover a série (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false; recomputarStatus(); return;
      }
    }

    // (0.7) Reordenação (depois que os blocos existem; antes dos PATCHes/concluir).
    if (ordemPend.current) {
      try {
        await depsRef.current.reordenarSessao(ordemPend.current);
        ordemPend.current = null;
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        ordemPend.current = null;
        persistir();
        if (ehRecusaPlano(err)) onErroFatal(AVISO_PLANO);
        else {
          onErroFatal(`Não foi possível reordenar (erro ${err instanceof ApiError ? err.status : "de rede"})`);
          enviando.current = false; recomputarStatus(); return;
        }
      }
    }

    try {
      for (const serieId of [...pendentes.current.keys()]) {
        const body = pendentes.current.get(serieId)!;
        try {
          await registrarSerie(serieId, body);
          if (patchIgual(pendentes.current.get(serieId), body)) {
            pendentes.current.delete(serieId);
            persistir();
          }
          tentativa.current = 0;
        } catch (err) {
          if (ehRetentavel(err)) {
            enviando.current = false;
            recomputarStatus();
            agendarRetry();
            return;
          }
          pendentes.current.delete(serieId);
          persistir();
          onErroFatal(`Não foi possível salvar (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        }
      }

      if (pendentes.current.size === 0 && concluirPend.current !== null) {
        const sessaoId = concluirPend.current;
        try {
          const resumo = await concluirSessao(sessaoId);
          concluirPend.current = null;
          persistir();
          tentativa.current = 0;
          enviando.current = false;
          recomputarStatus();
          onConcluido(resumo);
          return;
        } catch (err) {
          if (ehRetentavel(err)) {
            enviando.current = false;
            recomputarStatus();
            agendarRetry();
            return;
          }
          concluirPend.current = null;
          persistir();
          onErroFatal(`Não foi possível concluir (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        }
      }
    } finally {
      enviando.current = false;
    }
    recomputarStatus();
    if (!timer.current && (pendentes.current.size > 0 || concluirPend.current !== null)) {
      void flush();
    }
  }, [agendarRetry, persistir, recomputarStatus]);

  flushRef.current = flush;

  const enfileirarSerie = useCallback((serieId: string, patch: SeriePatch) => {
    pendentes.current = mesclar(pendentes.current, serieId, patch);
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);

  const enfileirarNovaSerie = useCallback((input: NovaSerieInput) => {
    novasSeriesPend.current.set(input.serieId, input);
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);

  const enfileirarConcluir = useCallback((sessaoId: string) => {
    concluirPend.current = sessaoId;
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);

  const enfileirarRemocao = useCallback((serieId: string) => {
    pendentes.current.delete(serieId);
    if (novasSeriesPend.current.has(serieId)) {
      novasSeriesPend.current.delete(serieId);
    } else if (!remocoesPend.current.includes(serieId)) {
      remocoesPend.current = [...remocoesPend.current, serieId];
    }
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);

  const enfileirarOrdem = useCallback((ordem: string[]) => {
    ordemPend.current = ordem;
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);

  useEffect(() => {
    const p = carregar();
    criarPend.current = p.criar;
    novasSeriesPend.current = new Map(Object.entries(p.novasSeries));
    remocoesPend.current = p.remocoes;
    ordemPend.current = p.ordem;
    pendentes.current = new Map(Object.entries(p.series));
    concluirPend.current = p.concluir;
    recomputarStatus();
    void flush();

    const aoVoltar = () => {
      tentativa.current = 0;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      void flush();
    };
    window.addEventListener("online", aoVoltar);
    return () => {
      window.removeEventListener("online", aoVoltar);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush, recomputarStatus]);

  return { enfileirarSerie, enfileirarNovaSerie, enfileirarRemocao, enfileirarOrdem, enfileirarConcluir, status };
}
