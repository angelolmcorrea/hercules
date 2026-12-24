import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatarPace, paceSegPorKm } from "@hercules/shared";
import { buscarCorridaAtiva, iniciarCorrida, listarCorridas, criarCorridaManual } from "../features/corrida/corrida.api.ts";
import { novoId } from "../lib/id.ts";
import { ehNativo } from "../lib/plataforma.ts";
import { fmtKm, fmtTempo } from "../lib/formato.ts";
import { BottomNav } from "../components/BottomNav.tsx";
import { tela, card, cardClicavel, input, rotulo, btnPrimario, tituloPagina } from "../lib/ui.ts";

function hojeStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CorridaPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: ativa } = useQuery({ queryKey: ["corrida-ativa"], queryFn: buscarCorridaAtiva });
  const { data: corridas } = useQuery({ queryKey: ["corridas"], queryFn: listarCorridas });

  const iniciar = useMutation({
    mutationFn: () => iniciarCorrida(novoId()),
    onSuccess: (c) => { qc.setQueryData(["corrida-ativa"], c); nav("/corrida/ativa"); },
  });

  const [manual, setManual] = useState(false);
  const [km, setKm] = useState("");
  const [min, setMin] = useState("");
  const [seg, setSeg] = useState("");
  const [data, setData] = useState(hojeStr());

  const distanciaM = Math.round((parseFloat(km.replace(",", ".")) || 0) * 1000);
  const duracaoSeg = (parseInt(min, 10) || 0) * 60 + (parseInt(seg, 10) || 0);
  const paceTxt = formatarPace(paceSegPorKm(distanciaM, duracaoSeg));
  const valido = distanciaM > 0 && duracaoSeg > 0 && !!data;

  const salvarManual = useMutation({
    mutationFn: () => criarCorridaManual(novoId(), distanciaM, duracaoSeg, new Date(`${data}T12:00:00`).toISOString()),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ["corridas"] });
      void qc.invalidateQueries({ queryKey: ["sessoes"] }); // calendário do histórico
      setManual(false); setKm(""); setMin(""); setSeg(""); setData(hojeStr());
      nav(`/corrida/${c.id}`);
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
        {!ativa && (
          <button type="button" onClick={() => setManual(true)} className={`${cardClicavel} mt-3 flex w-full items-center justify-between p-4`}>
            <div className="text-left">
              <p className="font-semibold">Corrida na esteira</p>
              <p className="text-sm text-neutral-400">Sem GPS — informe distância e tempo</p>
            </div>
            <span className="text-2xl text-neutral-600">+</span>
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
        {corridas && corridas.length === 0 && <p className="text-neutral-400">Nenhuma corrida ainda — toque em “Iniciar corrida” ou “Corrida na esteira”.</p>}
      </section>

      {!ehNativo() && (
        <div className={`${card} mx-5 mt-4 p-3`}>
          <p className="text-xs text-neutral-500">No iPhone, mantenha o app aberto e a tela ligada durante a corrida com GPS (o GPS em segundo plano é limitação do PWA). Se a tela apagar, o trajeto fica com um intervalo, sem distorcer a distância.</p>
        </div>
      )}

      {manual && (
        <>
          <button type="button" aria-label="Fechar" onClick={() => setManual(false)} className="fixed inset-0 z-30 bg-black/60" />
          <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md rounded-t-3xl bg-neutral-900 p-5 pb-[calc(2rem_+_env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-neutral-700" />
            <p className="font-display text-xl uppercase tracking-wide">Corrida na esteira</p>
            <div className="mt-4 flex flex-col gap-3">
              <label className="block">
                <span className={rotulo}>Distância (km)</span>
                <input value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" placeholder="5,0" className={`${input} mt-1`} />
              </label>
              <div className="flex gap-3">
                <label className="flex-1">
                  <span className={rotulo}>Minutos</span>
                  <input value={min} onChange={(e) => setMin(e.target.value)} inputMode="numeric" placeholder="30" className={`${input} mt-1`} />
                </label>
                <label className="flex-1">
                  <span className={rotulo}>Segundos</span>
                  <input value={seg} onChange={(e) => setSeg(e.target.value)} inputMode="numeric" placeholder="00" className={`${input} mt-1`} />
                </label>
              </div>
              <label className="block">
                <span className={rotulo}>Data</span>
                <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${input} mt-1`} />
              </label>
              <div className="flex items-center justify-between rounded-2xl bg-neutral-800 px-4 py-3">
                <span className="text-neutral-400">Pace</span>
                <span className="font-display text-2xl tabular-nums">{paceTxt} <span className="text-sm text-neutral-500">/km</span></span>
              </div>
              <button type="button" disabled={!valido || salvarManual.isPending} onClick={() => salvarManual.mutate()} className={`${btnPrimario} disabled:opacity-50`}>
                {salvarManual.isPending ? "Salvando..." : "Salvar corrida"}
              </button>
            </div>
          </div>
        </>
      )}

      <BottomNav />
    </main>
  );
}
