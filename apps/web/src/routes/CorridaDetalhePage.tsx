import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { ArteCorrida } from "../features/share/ArteCorrida.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));
import { formatarPace } from "@hercules/shared";
import { buscarCorrida, removerCorrida } from "../features/corrida/corrida.api.ts";
import { fmtKm, fmtTempo } from "../lib/formato.ts";
import { MapaTrajeto } from "../components/MapaTrajeto.tsx";
import { telaSimples } from "../lib/ui.ts";

export function CorridaDetalhePage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: corrida, isLoading } = useQuery({ queryKey: ["corrida", id], queryFn: () => buscarCorrida(id) });
  const [compartilhar, setCompartilhar] = useState(false);

  const remover = useMutation({
    mutationFn: () => removerCorrida(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["corridas"] });
      void qc.invalidateQueries({ queryKey: ["sessoes"] });
      nav("/corrida", { replace: true });
    },
  });

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!corrida) return <main className={`${telaSimples} p-5`}>Corrida não encontrada.</main>;

  const data = corrida.concluidaEm
    ? new Date(corrida.concluidaEm).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })
    : "";

  return (
    <main className={`${telaSimples} pb-[calc(8rem_+_env(safe-area-inset-bottom))]`}>
      <div className="px-5 pt-10">
        <button type="button" onClick={() => nav(-1)} className="text-sm text-neutral-400" aria-label="Voltar">‹ Voltar</button>
      </div>
      <header className="px-5 pt-3">
        <h1 className="font-display text-3xl uppercase tracking-wide">Corrida</h1>
        {data && <p className="mt-1 text-sm text-acento">{data}</p>}
      </header>

      <div className="grid grid-cols-3 gap-2 px-5 pt-4">
        <Stat valor={fmtKm(corrida.distanciaM)} rotulo="km" />
        <Stat valor={fmtTempo(corrida.duracaoSeg)} rotulo="tempo" />
        <Stat valor={formatarPace(corrida.paceSegKm)} rotulo="/km" />
      </div>

      <div className="mx-5 mt-4 h-72 overflow-hidden rounded-2xl">
        {corrida.pontos.length > 0
          ? <MapaTrajeto pontos={corrida.pontos} />
          : <div className="flex h-full items-center justify-center bg-neutral-900 text-sm text-neutral-500">Sem trajeto registrado.</div>}
      </div>

      <div className="fixed inset-x-4 bottom-[calc(1rem_+_env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md flex-col gap-2">
        <button type="button" onClick={() => setCompartilhar(true)} className="w-full rounded-full bg-acento py-4 font-bold text-black">Compartilhar</button>
        <button type="button" onClick={() => { if (window.confirm("Remover esta corrida do histórico?")) remover.mutate(); }} disabled={remover.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300 disabled:opacity-50">Remover corrida</button>
      </div>

      {compartilhar && (
        <Suspense fallback={null}>
          <CompartilharModal
            arte={<ArteCorrida d={{ dataISO: corrida.concluidaEm ?? new Date().toISOString(), distanciaM: corrida.distanciaM, duracaoSeg: corrida.duracaoSeg, paceSegKm: corrida.paceSegKm ?? 0, pontos: corrida.pontos }} />}
            nome="corrida-hercules.png"
            titulo="Minha corrida no Hércules"
            onFechar={() => setCompartilhar(false)}
          />
        </Suspense>
      )}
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
