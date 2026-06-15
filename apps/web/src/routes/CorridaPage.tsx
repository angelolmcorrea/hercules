import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatarPace } from "@hercules/shared";
import { buscarCorridaAtiva, iniciarCorrida, listarCorridas } from "../features/corrida/corrida.api.ts";
import { novoId } from "../lib/id.ts";
import { fmtKm, fmtTempo } from "../lib/formato.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, card, cardClicavel, tituloPagina } from "../lib/ui.ts";

export function CorridaPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: ativa } = useQuery({ queryKey: ["corrida-ativa"], queryFn: buscarCorridaAtiva });
  const { data: corridas } = useQuery({ queryKey: ["corridas"], queryFn: listarCorridas });

  const iniciar = useMutation({
    mutationFn: () => iniciarCorrida(novoId()),
    onSuccess: (c) => {
      qc.setQueryData(["corrida-ativa"], c);
      nav("/corrida/ativa");
    },
  });

  return (
    <main className={tela}>
      <header className="px-5 pt-10"><h1 className={tituloPagina}>Corrida</h1></header>

      <section className="px-5 pt-5">
        {ativa ? (
          <button type="button" onClick={() => nav("/corrida/ativa")} className="block w-full rounded-3xl bg-acento p-5 text-left text-black shadow-lg shadow-black/50">
            <p className="text-2xl font-bold">Continuar corrida</p>
            <p className="mt-1 text-sm text-black/70">Em andamento — toque para voltar ao mapa</p>
          </button>
        ) : (
          <button type="button" onClick={() => iniciar.mutate()} disabled={iniciar.isPending} className="block w-full rounded-3xl bg-acento p-5 text-left text-black shadow-lg shadow-black/50 disabled:opacity-50">
            <p className="text-2xl font-bold">{iniciar.isPending ? "Preparando..." : "Iniciar corrida"}</p>
            <p className="mt-1 text-sm text-black/70">GPS ao vivo: distância, tempo, pace e trajeto.</p>
          </button>
        )}
      </section>

      <section className="px-5 pt-6">
        <h2 className="mb-3 text-sm font-semibold text-neutral-400">SUAS CORRIDAS</h2>
        <ul className="flex flex-col gap-2">
          {corridas?.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => nav(`/corrida/${c.id}`)} className={`${cardClicavel} flex w-full items-center justify-between p-4 text-left`}>
                <div>
                  <p className="font-display text-2xl tabular-nums">{fmtKm(c.distanciaM)} <span className="text-base text-neutral-400">km</span></p>
                  <p className="text-sm text-neutral-500">{c.concluidaEm ? new Date(c.concluidaEm).toLocaleDateString("pt-BR") : "—"}</p>
                </div>
                <div className="text-right text-sm text-neutral-400">
                  <p>{fmtTempo(c.duracaoSeg)}</p>
                  <p>{formatarPace(c.paceSegKm)} /km</p>
                </div>
              </button>
            </li>
          ))}
        </ul>
        {corridas && corridas.length === 0 && <p className="text-neutral-400">Nenhuma corrida ainda — toque em “Iniciar corrida”.</p>}
      </section>

      <div className={`${card} mx-5 mt-4 p-3`}>
        <p className="text-xs text-neutral-500">No iPhone, mantenha o app aberto e a tela ligada durante a corrida (o GPS em segundo plano é limitação do PWA). Se a tela apagar, o trajeto fica com um intervalo, sem distorcer a distância.</p>
      </div>

      <BottomNav />
    </main>
  );
}
