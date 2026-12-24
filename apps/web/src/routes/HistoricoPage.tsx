import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import type { Corrida, SessaoConcluida } from "@hercules/shared";
import { formatarPace } from "@hercules/shared";
import { listarSessoesConcluidas, criarTreinoHistorico, buscarSessao } from "../features/sessao/sessao.api.ts";
import { resumirTreino } from "../features/historico/resumo.ts";
import { ArteDia } from "../features/share/ArteDia.tsx";
import { listarCorridas } from "../features/corrida/corrida.api.ts";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
import { listarTreinos } from "../features/treinos/treinos.api.ts";
import { ativoPrimeiro } from "../features/treinos/treinos.ts";
import { bloqueada } from "../features/plano/acesso.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { Cadeado } from "../components/Cadeado.tsx";
import { novoId } from "../lib/id.ts";
import { fmtKm, fmtTempo } from "../lib/formato.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { CalendarioMes, chaveData } from "../components/CalendarioMes.tsx";
import { tela, cardClicavel, tituloPagina, btnPrimario } from "../lib/ui.ts";

function formatarDia(chave: string): string {
  const [y, m, d] = chave.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function HistoricoPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: sessoes, isLoading } = useQuery({ queryKey: ["sessoes"], queryFn: listarSessoesConcluidas });
  const { data: corridas } = useQuery({ queryKey: ["corridas"], queryFn: listarCorridas });
  const { data: treinos } = useQuery({ queryKey: ["treinos"], queryFn: listarTreinos });
  const acesso = useAcesso();
  const comFichas = ativoPrimeiro(treinos ?? []).filter((t) => t.fichas.length > 0);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const [dia, setDia] = useState<{ treinos: { nome: string; series: number; volumeKg: number }[]; corridas: { distanciaM: number; duracaoSeg: number; paceSegKm: number }[] } | null>(null);
  const [carregandoDia, setCarregandoDia] = useState(false);

  const porDia = new Map<string, SessaoConcluida[]>();
  for (const s of sessoes ?? []) {
    const chave = chaveData(new Date(s.concluidaEm));
    const lista = porDia.get(chave) ?? [];
    lista.push(s);
    porDia.set(chave, lista);
  }
  const porDiaCorrida = new Map<string, Corrida[]>();
  for (const c of corridas ?? []) {
    if (!c.concluidaEm) continue;
    const chave = chaveData(new Date(c.concluidaEm));
    const lista = porDiaCorrida.get(chave) ?? [];
    lista.push(c);
    porDiaCorrida.set(chave, lista);
  }
  const diasComTreino = new Set(porDia.keys());
  const diasComCorrida = new Set(porDiaCorrida.keys());
  const treinosDoDia = diaAberto ? (porDia.get(diaAberto) ?? []) : [];
  const corridasDoDia = diaAberto ? (porDiaCorrida.get(diaAberto) ?? []) : [];

  const criar = useMutation({
    mutationFn: (rotinaId: string) =>
      criarTreinoHistorico(novoId(), rotinaId, new Date(`${diaAberto}T12:00:00`).toISOString()),
    onSuccess: (s) => {
      void qc.invalidateQueries({ queryKey: ["sessoes"] });
      setDiaAberto(null);
      setEscolhendo(false);
      nav(`/historico/${s.id}`);
    },
  });

  async function abrirCompartilharDia(): Promise<void> {
    setCarregandoDia(true);
    try {
      const treinos = await Promise.all(treinosDoDia.map(async (s) => {
        const det = await buscarSessao(s.id);
        const r = resumirTreino(det.exercicios);
        return { nome: s.rotinaNome || "Treino", series: r.series, volumeKg: r.volume };
      }));
      const corridasDia = corridasDoDia.map((c) => ({ distanciaM: c.distanciaM, duracaoSeg: c.duracaoSeg, paceSegKm: c.paceSegKm ?? 0 }));
      setDia({ treinos, corridas: corridasDia });
    } finally {
      setCarregandoDia(false);
    }
  }

  function fechar(): void { setDiaAberto(null); setEscolhendo(false); }

  return (
    <main className={tela}>
      <header className="px-5 pt-10"><h1 className={tituloPagina}>Histórico</h1></header>

      <section className="px-5 pt-6">
        {isLoading ? (
          <p className="text-neutral-400">Carregando...</p>
        ) : (
          <CalendarioMes diasComTreino={diasComTreino} diasComCorrida={diasComCorrida} onSelecionarDia={(chave) => { setDiaAberto(chave); setEscolhendo(false); }} />
        )}
        <p className="mt-3 text-center text-xs text-neutral-500">Verde = treino · ponto âmbar = corrida. Toque num dia pra ver ou adicionar.</p>
      </section>

      {diaAberto && (
        <>
          <button type="button" aria-label="Fechar" onClick={fechar} className="fixed inset-0 z-30 bg-black/60" />
          <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md rounded-t-3xl bg-neutral-900 p-5 pb-[calc(2rem_+_env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-neutral-700" />
            <p className="font-display text-xl uppercase tracking-wide">{formatarDia(diaAberto)}</p>

            {(treinosDoDia.length > 0 || corridasDoDia.length > 0) && (
              <ul className="mt-4 flex flex-col gap-2">
                {treinosDoDia.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => nav(`/historico/${s.id}`)} className={`${cardClicavel} flex w-full items-center justify-between p-4 text-left`}>
                      <span className="font-semibold text-acento">{s.rotinaNome || "Treino"}</span>
                      <span className="text-sm text-neutral-400">ver ›</span>
                    </button>
                  </li>
                ))}
                {corridasDoDia.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => nav(`/corrida/${c.id}`)} className={`${cardClicavel} flex w-full items-center justify-between p-4 text-left`}>
                      <span className="font-semibold text-amber-400">Corrida — {fmtKm(c.distanciaM)} km</span>
                      <span className="text-sm text-neutral-400">{fmtTempo(c.duracaoSeg)} · {formatarPace(c.paceSegKm)}/km ›</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {(treinosDoDia.length > 0 || corridasDoDia.length > 0) && (
              <button type="button" disabled={carregandoDia} onClick={() => void abrirCompartilharDia()} className="mt-3 w-full rounded-full border border-acento py-3 font-bold text-acento disabled:opacity-50">{carregandoDia ? "Gerando..." : "Compartilhar o dia"}</button>
            )}

            {escolhendo ? (
              <div className="mt-4">
                <p className="mb-2 text-sm text-neutral-400">Adicionar com qual ficha?</p>
                <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto">
                  {comFichas.map((t) => (
                    <li key={t.id}>
                      <p className="pb-2 pt-1 text-xs font-semibold text-neutral-500">{t.nome}{t.ativo && " · ativo"}</p>
                      <ul className="flex flex-col gap-2">
                        {t.fichas.map((r) => (
                          <li key={r.id}>
                      <button type="button" disabled={criar.isPending} onClick={() => (bloqueada(acesso, r) ? nav("/assinatura") : criar.mutate(r.id))} className={`${cardClicavel} flex w-full items-center justify-between p-4 text-left font-semibold disabled:opacity-50`}>{r.nome}{bloqueada(acesso, r) && <Cadeado />}</button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                  {treinos && comFichas.length === 0 && <p className="text-neutral-500">Nenhuma ficha criada ainda.</p>}
                </ul>
              </div>
            ) : (
              <button type="button" onClick={() => setEscolhendo(true)} className={`${btnPrimario} mt-4`}>+ Adicionar treino</button>
            )}
          </div>
        </>
      )}

      {dia && diaAberto && (
        <Suspense fallback={null}>
          <CompartilharModal
            arte={<ArteDia d={{ dataISO: new Date(`${diaAberto}T12:00:00`).toISOString(), treinos: dia.treinos, corridas: dia.corridas }} />}
            nome="dia-hercules.png"
            titulo="Meu dia no Hércules"
            onFechar={() => setDia(null)}
          />
        </Suspense>
      )}

      <BottomNav />
    </main>
  );
}
