import { useState, lazy, Suspense } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import type { SerieRegistrada } from "@hercules/shared";
import { buscarSessao, registrarSerie, removerTreinoHistorico } from "../features/sessao/sessao.api.ts";
import { telaSimples } from "../lib/ui.ts";
import { resumirTreino } from "../features/historico/resumo.ts";
import { fmtTempo } from "../lib/formato.ts";
import { ArteTreino } from "../features/share/ArteTreino.tsx";
const CompartilharModal = lazy(() => import("../features/share/CompartilharModal.tsx").then((m) => ({ default: m.CompartilharModal })));

const cel = "w-full rounded-lg border border-neutral-700 bg-neutral-800 px-1 py-2 text-center text-neutral-100 outline-none placeholder-neutral-600 focus:border-acento";

function LinhaSerie({ s }: { s: SerieRegistrada }) {
  const [reps, setReps] = useState(s.reps?.toString() ?? "");
  const [peso, setPeso] = useState(s.peso?.toString() ?? "");
  const [rpe, setRpe] = useState(s.rpe?.toString() ?? "");
  const num = (v: string): number | null => (v === "" ? null : Number(v));
  const salvar = (patch: { peso?: number | null; reps?: number | null; rpe?: number | null }): void => {
    void registrarSerie(s.id, patch).catch(() => {});
  };
  return (
    <tr>
      <td className="py-1.5 text-center text-sm text-neutral-400">{s.aquecimento ? "🔥" : s.numSerie}</td>
      <td className="px-1 py-1.5"><input value={reps} onChange={(e) => setReps(e.target.value)} onBlur={() => salvar({ reps: num(reps) })} inputMode="numeric" placeholder={s.repsAlvo || "–"} className={cel} /></td>
      <td className="px-1 py-1.5"><input value={peso} onChange={(e) => setPeso(e.target.value)} onBlur={() => salvar({ peso: num(peso) })} inputMode="decimal" placeholder="kg" className={cel} /></td>
      <td className="px-1 py-1.5"><input value={rpe} onChange={(e) => setRpe(e.target.value)} onBlur={() => salvar({ rpe: num(rpe) })} inputMode="decimal" placeholder="–" className={cel} /></td>
    </tr>
  );
}

function StatBox({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className="rounded-2xl bg-neutral-900 py-3 text-center">
      <p className="font-display text-2xl tabular-nums leading-none">{valor}</p>
      <p className="mt-1 text-xs text-neutral-500">{rotulo}</p>
    </div>
  );
}

export function SessaoDetalhePage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: sessao, isLoading } = useQuery({ queryKey: ["historico-sessao", id], queryFn: () => buscarSessao(id) });

  const remover = useMutation({
    mutationFn: () => removerTreinoHistorico(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["sessoes"] }); nav("/historico", { replace: true }); },
  });

  const [completo, setCompleto] = useState(false);
  const [compartilhar, setCompartilhar] = useState(false);

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!sessao) return <main className={`${telaSimples} p-5`}>Treino não encontrado.</main>;

  const resumo = resumirTreino(sessao.exercicios);
  const duracaoSeg = sessao.concluidaEm
    ? Math.max(0, Math.round((new Date(sessao.concluidaEm).getTime() - new Date(sessao.iniciadaEm).getTime()) / 1000))
    : null;

  const data = new Date(sessao.iniciadaEm).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });

  return (
    <main className={`${telaSimples} pb-[calc(8rem_+_env(safe-area-inset-bottom))]`}>
      <div className="px-5 pt-10">
        <button type="button" onClick={() => nav("/historico")} className="text-sm text-neutral-400" aria-label="Voltar">‹ Voltar</button>
      </div>
      <header className="px-5 pt-3">
        <h1 className="font-display text-3xl uppercase tracking-wide">{sessao.rotinaNome || "Treino"}</h1>
        <p className="mt-1 text-sm text-acento">{data}</p>
      </header>

      {/* Stats topo */}
      <div className={`grid gap-2 px-5 pt-5 ${duracaoSeg != null ? "grid-cols-3" : "grid-cols-2"}`}>
        {duracaoSeg != null && <StatBox valor={fmtTempo(duracaoSeg)} rotulo="tempo" />}
        <StatBox valor={String(resumo.series)} rotulo="séries" />
        <StatBox valor={Math.round(resumo.volume).toLocaleString("pt-BR")} rotulo="volume (kg)" />
      </div>

      {!completo ? (
        <>
          <div className="flex flex-col gap-3 px-5 pt-6">
            {resumo.exercicios.map((ex, i) => (
              <div key={i} className="border-b border-neutral-800 pb-3 last:border-0">
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-bold">{ex.nome}</span>
                  <span className="text-sm text-neutral-400">{ex.nSeries} série{ex.nSeries === 1 ? "" : "s"}</span>
                </div>
                {ex.melhor && <p className="mt-1 text-sm font-semibold text-acento">Melhor: {ex.melhor.peso} kg × {ex.melhor.reps}</p>}
              </div>
            ))}
            {resumo.exercicios.length === 0 && <p className="text-neutral-400">Sem séries registradas neste treino.</p>}
          </div>
          <div className="px-5 pt-6">
            <button type="button" onClick={() => setCompleto(true)} className="w-full rounded-full border border-acento py-3 font-semibold text-acento">Ver versão completa</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-6 px-5 pt-6">
            {sessao.exercicios.map((ex) => (
              <section key={`${ex.exercicioId}-${ex.rotinaExercicioId ?? ""}`}>
                <h2 className="text-lg font-bold">{ex.exercicio.nome}</h2>
                <table className="mt-2 w-full">
                  <thead>
                    <tr className="text-xs text-neutral-500">
                      <th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso</th><th className="py-1 font-normal">RPE</th>
                    </tr>
                  </thead>
                  <tbody>{ex.series.map((s) => <LinhaSerie key={s.id} s={s} />)}</tbody>
                </table>
              </section>
            ))}
            {sessao.exercicios.length === 0 && <p className="text-neutral-400">Sem séries registradas neste treino.</p>}
          </div>
          <div className="px-5 pt-6">
            <button type="button" onClick={() => setCompleto(false)} className="w-full rounded-full border border-neutral-700 py-3 font-semibold text-neutral-300">Ver resumo</button>
          </div>
        </>
      )}

      <div className="fixed inset-x-4 bottom-[calc(1rem_+_env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md flex-col gap-2">
        <button type="button" onClick={() => setCompartilhar(true)} className="w-full rounded-full bg-acento py-4 font-bold text-black">Compartilhar</button>
        <button type="button" onClick={() => { if (window.confirm("Remover este treino do histórico?")) remover.mutate(); }} disabled={remover.isPending} className="w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300 disabled:opacity-50">Remover treino</button>
      </div>

      {compartilhar && (
        <Suspense fallback={null}>
          <CompartilharModal
            arte={<ArteTreino d={{ rotinaNome: sessao.rotinaNome, dataISO: sessao.concluidaEm ?? sessao.iniciadaEm, duracaoSeg: duracaoSeg ?? 0, series: resumo.series, volumeKg: resumo.volume }} />}
            nome="treino-hercules.png"
            titulo="Meu treino no Hércules"
            onFechar={() => setCompartilhar(false)}
          />
        </Suspense>
      )}
    </main>
  );
}
