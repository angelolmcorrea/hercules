import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatarPace } from "@hercules/shared";
import { buscarCorridaAtiva, concluirCorrida, removerCorrida } from "../features/corrida/corrida.api.ts";
import { useRastreamento } from "../features/corrida/useRastreamento.ts";
import { fmtKm, fmtTempo } from "../lib/formato.ts";
import { MapaTrajeto } from "../components/MapaTrajeto.tsx";
import { telaSimples } from "../lib/ui.ts";

export function CorridaAtivaPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: ativa, isLoading } = useQuery({ queryKey: ["corrida-ativa"], queryFn: buscarCorridaAtiva });

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!ativa) {
    nav("/corrida", { replace: true });
    return <main className={`${telaSimples} p-5`}>Sem corrida em andamento.</main>;
  }
  return <CorridaAtiva id={ativa.id} iniciadaEm={ativa.iniciadaEm} onSair={() => { void qc.invalidateQueries({ queryKey: ["corrida-ativa"] }); }} />;
}

function CorridaAtiva({ id, iniciadaEm, onSair }: { id: string; iniciadaEm: string; onSair: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { pontos, distanciaM, duracaoSeg, paceSegKm, semSinal, erro, finalizar, limpar } = useRastreamento(id, iniciadaEm);
  const [encerrando, setEncerrando] = useState(false);

  const encerrar = useMutation({
    mutationFn: () => {
      const { duracaoSeg: dur, pontos: pts } = finalizar();
      return concluirCorrida(id, { duracaoSeg: dur, pontos: pts });
    },
    onSuccess: () => {
      limpar();
      qc.setQueryData(["corrida-ativa"], null);
      void qc.invalidateQueries({ queryKey: ["corridas"] });
      void qc.invalidateQueries({ queryKey: ["sessoes"] });
      onSair();
      nav(`/corrida/${id}`, { replace: true });
    },
    onError: () => setEncerrando(false),
  });

  function descartar() {
    if (!window.confirm("Descartar esta corrida? Os dados não serão salvos.")) return;
    finalizar();
    limpar();
    void removerCorrida(id).finally(() => {
      qc.setQueryData(["corrida-ativa"], null);
      onSair();
      nav("/corrida", { replace: true });
    });
  }

  return (
    <main className={`${telaSimples} flex h-tela flex-col`}>
      <div className="grid grid-cols-3 gap-2 px-5 pt-8 pb-3">
        <Stat valor={fmtKm(distanciaM)} rotulo="km" />
        <Stat valor={fmtTempo(duracaoSeg)} rotulo="tempo" />
        <Stat valor={formatarPace(paceSegKm)} rotulo="/km" />
      </div>

      {semSinal && !erro && <p className="px-5 pb-2 text-center text-sm text-amber-300">Buscando sinal de GPS…</p>}
      {erro && <p className="px-5 pb-2 text-center text-sm text-red-300">{erro}</p>}

      <div className="relative flex-1">
        <MapaTrajeto pontos={pontos} seguir />
      </div>

      <div className="flex gap-2 px-4 pb-6 pt-3">
        <button type="button" onClick={descartar} className="rounded-full border border-red-900 bg-neutral-900 px-5 py-4 font-semibold text-red-300">Descartar</button>
        <button type="button" onClick={() => { setEncerrando(true); encerrar.mutate(); }} disabled={encerrando} className="flex-1 rounded-full bg-acento py-4 text-center font-bold tracking-wide text-black hover:bg-acento-escuro disabled:opacity-60">
          {encerrando ? "Salvando..." : "Encerrar corrida"}
        </button>
      </div>
    </main>
  );
}

function Stat({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className="rounded-2xl bg-neutral-900 py-3 text-center">
      <p className="font-display text-3xl tabular-nums leading-none">{valor}</p>
      <p className="mt-1 text-xs text-neutral-500">{rotulo}</p>
    </div>
  );
}
