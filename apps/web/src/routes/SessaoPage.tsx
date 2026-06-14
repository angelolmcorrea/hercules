import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import type { SerieRegistrada } from "@hercules/shared";
import { buscarSessao, registrarSerie, concluirSessao, descartarSessao } from "../features/sessao/sessao.api.ts";
import { telaSimples, btnPrimario } from "../lib/ui.ts";

const inputSerie =
  "w-full rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-2 text-center text-neutral-100 outline-none placeholder-neutral-500 focus:border-emerald-500";

function SerieLinha({ s }: { s: SerieRegistrada }) {
  const qc = useQueryClient();
  const [peso, setPeso] = useState(s.peso?.toString() ?? "");
  const [reps, setReps] = useState(s.reps?.toString() ?? "");
  const [rpe, setRpe] = useState(s.rpe?.toString() ?? "");
  const [feita, setFeita] = useState(s.concluida);
  const [aq, setAq] = useState(s.aquecimento);

  const salvar = useMutation({
    mutationFn: (concluida: boolean) =>
      registrarSerie(s.id, {
        peso: peso === "" ? null : Number(peso),
        reps: reps === "" ? null : Number(reps),
        rpe: rpe === "" ? null : Number(rpe),
        aquecimento: aq,
        concluida,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["sessao"] }),
  });

  return (
    <li className={`rounded-xl p-3 ${feita ? "bg-emerald-950 ring-1 ring-emerald-800" : "bg-neutral-800"}`}>
      <div className="mb-2 flex items-center justify-between text-xs text-neutral-400">
        <span>Série {s.numSerie}{s.repsAlvo ? ` · alvo ${s.repsAlvo}` : ""}</span>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={aq} onChange={(e) => setAq(e.target.checked)} className="accent-emerald-500" /> aquecimento
        </label>
      </div>
      <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
        <input value={peso} onChange={(e) => setPeso(e.target.value)} inputMode="decimal" placeholder="kg" className={inputSerie} />
        <input value={reps} onChange={(e) => setReps(e.target.value)} inputMode="numeric" placeholder="reps" className={inputSerie} />
        <input value={rpe} onChange={(e) => setRpe(e.target.value)} inputMode="decimal" placeholder="RPE" className={inputSerie} />
        <button
          type="button"
          onClick={() => { const nv = !feita; setFeita(nv); salvar.mutate(nv); }}
          className={`flex h-10 w-10 items-center justify-center rounded-full text-xl ${feita ? "bg-emerald-600 text-white" : "bg-neutral-700 text-neutral-300"}`}
          aria-label={feita ? "Desmarcar série" : "Marcar série concluída"}
        >
          {feita ? "✓" : "○"}
        </button>
      </div>
    </li>
  );
}

export function SessaoPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: sessao, isLoading } = useQuery({ queryKey: ["sessao", id], queryFn: () => buscarSessao(id) });

  const concluir = useMutation({
    mutationFn: () => concluirSessao(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["sessoes"] }); nav("/", { replace: true }); },
  });
  const descartar = useMutation({
    mutationFn: () => descartarSessao(id),
    onSuccess: () => nav("/rotinas", { replace: true }),
  });

  if (isLoading) return <main className={`${telaSimples} p-5`}>Carregando...</main>;
  if (!sessao) return <main className={`${telaSimples} p-5`}>Sessão não encontrada.</main>;

  return (
    <main className={`${telaSimples} pb-28`}>
      <header className="px-5 pt-8">
        <p className="text-sm text-emerald-400">Treino em andamento</p>
        <h1 className="text-2xl font-bold">{sessao.rotinaNome}</h1>
      </header>
      <div className="px-5 pt-5">
        {sessao.exercicios.map((ex) => (
          <section key={ex.rotinaExercicioId ?? ex.exercicioId} className="mb-6">
            <div className="mb-3 flex items-center gap-3">
              {ex.exercicio.thumbUrl && <img src={ex.exercicio.thumbUrl} alt="" className="h-12 w-12 rounded-xl bg-white object-contain" />}
              <div className="min-w-0">
                <h2 className="font-semibold">{ex.exercicio.nome}</h2>
                {ex.ultimaVez.length > 0 && (
                  <p className="text-xs text-emerald-400">Última vez: {ex.ultimaVez.join(" · ")} kg</p>
                )}
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {ex.series.map((s) => <SerieLinha key={s.id} s={s} />)}
            </ul>
          </section>
        ))}
      </div>
      <div className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md gap-2">
        <button type="button" onClick={() => descartar.mutate()} className="rounded-full border border-red-900 bg-neutral-900 px-5 py-4 font-semibold text-red-300">Descartar</button>
        <button type="button" onClick={() => concluir.mutate()} disabled={concluir.isPending} className={`${btnPrimario} flex-1`}>
          {concluir.isPending ? "Concluindo..." : "Concluir treino"}
        </button>
      </div>
    </main>
  );
}
